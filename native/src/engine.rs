use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::future::Future;
use std::pin::Pin;
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::task::{Context, Poll, Wake, Waker};
use std::thread::{self, ThreadId};
use std::time::{Duration, Instant};

use psychoscript::{
    CompiledModule, Data, Diagnostic, HostFunction, HostResult, HostValue, Interrupted, Limits,
    Outcome, ProgramOptions, Runtime, Translate, TranslateFunctions, TranslatePromises,
};
use psychoscript_std::modules::{FsLoader, LoadedModule, ModuleLoader, Modules};

use crate::wire;

/// What the game gives the engine to call, always on the client thread.
#[repr(C)]
#[derive(Clone, Copy)]
pub struct Callbacks {
    /// `(script, function, call, args, len)`: runs a host function. A synchronous one (`call` 0) and an
    /// asynchronous one that is done at once write their value to [`Callbacks::result`] and return its length; an
    /// asynchronous one still running returns -1 and ends with `ps_resolve(call)`.
    pub call: extern "C" fn(u64, u32, u64, *const u8, usize) -> i64,
    /// Where the last result is; asked after each call, as the buffer may have grown.
    pub result: extern "C" fn() -> *const u8,
    /// `(call)`: nobody waits for this call any more.
    pub cancel: extern "C" fn(u64),
    /// `(script, level, text, len)`: a line a script logged; level 0 log, 1 warn, 2 error.
    pub log: extern "C" fn(u64, u32, *const u8, usize),
    /// `(script, ok, value, len)`: a script ended.
    pub exit: extern "C" fn(u64, u32, *const u8, usize),
    /// `(script, object)`: writes the text of one of the game's objects to [`Callbacks::result`] and returns its length.
    pub text: extern "C" fn(u64, u64) -> i64,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Pump {
    Tick,
    Frame,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

// ---------- waking ----------

#[derive(Clone, Copy, PartialEq)]
enum Ring {
    Home,
    /// By the script's worker thread: it computes there, and wants something from the game or is done.
    Worker,
}

/// Rung when a script can go on. The engine sleeps on it only for a script that is computing on its worker.
struct Bell {
    home: ThreadId,
    rung: Mutex<Option<Ring>>,
    ring: Condvar,
}

impl Bell {
    fn take(&self) -> Option<Ring> {
        lock(&self.rung).take()
    }
    fn wait(&self, longest: Duration) -> Option<Ring> {
        // A loop full of game calls answers within microseconds, sooner than a sleeping thread wakes up.
        let start = Instant::now();
        while start.elapsed() < longest.min(Duration::from_micros(40)) {
            if let Some(ring) = self.take() {
                return Some(ring);
            }
            std::hint::spin_loop();
        }
        let rung = lock(&self.rung);
        let (mut rung, _) = self
            .ring
            .wait_timeout_while(rung, longest, |r| r.is_none())
            .unwrap_or_else(PoisonError::into_inner);
        rung.take()
    }
}

impl Wake for Bell {
    fn wake(self: Arc<Self>) {
        let mut rung = lock(&self.rung);
        if thread::current().id() != self.home {
            *rung = Some(Ring::Worker);
        } else if rung.is_none() {
            *rung = Some(Ring::Home);
        }
        drop(rung);
        self.ring.notify_one();
    }
}

/// One value on its way to a waiting script.
#[derive(Default)]
struct Slot(Mutex<(Option<HostResult>, Option<Waker>)>);

impl Slot {
    fn fill(&self, value: HostResult) {
        let waker = {
            let mut s = lock(&self.0);
            s.0 = Some(value);
            s.1.take()
        };
        if let Some(w) = waker {
            w.wake();
        }
    }
}

/// Waits for a slot.
struct Wait {
    slot: Arc<Slot>,
    /// The game's call behind it, to cancel when the script stops waiting.
    call: Option<(u64, Arc<Calls>)>,
}

impl Future for Wait {
    type Output = HostResult;
    fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<HostResult> {
        let mut s = lock(&self.slot.0);
        if let Some(v) = s.0.take() {
            drop(s);
            self.call = None;
            return Poll::Ready(v);
        }
        s.1 = Some(cx.waker().clone());
        Poll::Pending
    }
}

impl Drop for Wait {
    fn drop(&mut self) {
        if let Some((id, calls)) = self.call.take()
            && lock(&calls.open).remove(&id).is_some()
        {
            lock(&calls.cancelled).push(id);
        }
    }
}

#[derive(Default)]
struct Calls {
    next: AtomicU64,
    open: Mutex<HashMap<u64, Arc<Slot>>>,
    cancelled: Mutex<Vec<u64>>,
}

// ---------- a script ----------

/// The most events of one type kept for a script that is busy; older ones go first.
const EVENT_QUEUE: usize = 512;

#[derive(Default)]
struct Events {
    queue: Vec<HostValue>,
    waiter: Option<Arc<Slot>>,
}

impl Events {
    fn flush(&mut self) {
        if !self.queue.is_empty()
            && let Some(w) = self.waiter.take()
        {
            w.fill(Ok(HostValue::array(std::mem::take(&mut self.queue))));
        }
    }
}

#[derive(Default)]
struct Shared {
    ticks: AtomicU64,
    paused: AtomicBool,
    tick_waiters: Mutex<Vec<(u64, Arc<Slot>)>>,
    frame_waiters: Mutex<Vec<Arc<Slot>>>,
    events: Mutex<HashMap<String, Events>>,
}

type Running = Pin<Box<dyn Future<Output = Result<Outcome, Interrupted>>>>;

struct Script {
    /// Out of its place while it is being polled.
    future: Option<Running>,
    bell: Arc<Bell>,
    shared: Arc<Shared>,
}

// ---------- the engine ----------

/// The JavaScript every script starts with; the second builds on the first.
const PRELUDE: [(&str, &str); 2] = [("psychomode", include_str!("prelude.js")), ("java", include_str!("java.js"))];

/// PsychoScript moves a script that computes this long to a worker thread.
const MOVES_AFTER: Duration = Duration::from_millis(1);

/// Computing this long without awaiting anything means the script is stuck.
const STUCK_MS: u64 = 20_000;

#[derive(Clone)]
pub struct Engine(Rc<Inner>);

struct Inner {
    callbacks: Callbacks,
    runtime: Runtime,
    modules: Modules,
    folder: Folder,
    calls: Arc<Calls>,
    scripts: RefCell<HashMap<u64, Script>>,
    /// What the scripts share with their host functions, which are made by run id.
    shared: Arc<Mutex<HashMap<u64, Arc<Shared>>>>,
    next: Cell<u64>,
}

/// Runs the game's side of a call: `Ok(None)` when it goes on asynchronously.
fn call_game(cb: &Callbacks, script: u64, function: u32, call: u64, args: &[HostValue]) -> Option<HostResult> {
    thread_local!(static ARGS: Cell<Vec<u8>> = const { Cell::new(Vec::new()) });
    let mut buffer = ARGS.take();
    buffer.clear();
    buffer.extend_from_slice(&(args.len() as u32).to_le_bytes());
    args.iter().for_each(|a| wire::put(&mut buffer, a));
    let n = (cb.call)(script, function, call, buffer.as_ptr(), buffer.len());
    ARGS.set(buffer);
    let n = usize::try_from(n).ok()?;
    // SAFETY: the game wrote `n` bytes there and changes them only in its next call, on this same thread.
    Some(wire::read(unsafe { std::slice::from_raw_parts((cb.result)(), n) }))
}

/// A tree of host functions from their dotted paths.
#[derive(Default)]
struct Tree {
    leaves: Vec<(String, HostFunction)>,
    branches: Vec<(String, Tree)>,
}

impl Tree {
    fn insert(&mut self, path: &str, f: HostFunction) {
        match path.split_once('.') {
            None => self.leaves.push((path.into(), f)),
            Some((head, rest)) => {
                let at = match self.branches.iter().position(|(n, _)| n == head) {
                    Some(at) => at,
                    None => {
                        self.branches.push((head.into(), Tree::default()));
                        self.branches.len() - 1
                    }
                };
                self.branches[at].1.insert(rest, f);
            }
        }
    }
    fn into_values(self) -> Vec<(String, HostValue)> {
        let mut out: Vec<(String, HostValue)> =
            self.leaves.into_iter().map(|(n, f)| (n, HostValue::Function(f))).collect();
        out.extend(
            self.branches.into_iter().map(|(n, t)| (n, HostValue::object(t.into_values()))),
        );
        out
    }
}

/// A value with the text of the game's objects in their place.
fn named(cb: &Callbacks, script: u64, v: HostValue) -> HostValue {
    match v {
        HostValue::Array(items) => HostValue::Array(items.into_iter().map(|i| i.map(|v| named(cb, script, v))).collect()),
        HostValue::Object(fields) => match fields.first() {
            Some((k, HostValue::Number(id))) if k.as_str() == Some("$java") => {
                let n = (cb.text)(script, *id as u64).max(0) as usize;
                // SAFETY: as in `call_game`.
                let text = unsafe { std::slice::from_raw_parts((cb.result)(), n) };
                HostValue::String(String::from_utf8_lossy(text).into_owned().into())
            }
            _ => HostValue::Object(fields.into_iter().map(|(k, v)| (k, named(cb, script, v))).collect()),
        },
        v => v,
    }
}

/// How `console.log` shows a value: text as it is, the rest as JSON.
fn show(cb: &Callbacks, script: u64, args: Vec<HostValue>) -> String {
    let one = |v: HostValue| match named(cb, script, v) {
        HostValue::String(s) => s.to_string_lossy().into_owned(),
        HostValue::Undefined => "undefined".into(),
        HostValue::Error(e) | HostValue::Located(e) => {
            format!("{}: {}", e.name.to_string_lossy(), e.message.to_string_lossy())
        }
        v => v.to_json().map_or_else(|| "undefined".into(), |j| j.to_string()),
    };
    args.into_iter().map(one).collect::<Vec<_>>().join(" ")
}

fn log_line(cb: &Callbacks, script: u64, level: u32, text: &str) {
    (cb.log)(script, level, text.as_ptr(), text.len());
}

/// The engine's own functions: time, events, the console.
fn builtins(cb: Callbacks, id: u64, shared: Arc<Shared>) -> Vec<(String, HostValue)> {
    let s = shared.clone();
    let tick = HostFunction::new_async(move |args, _| {
        let n = args.first().and_then(HostValue::as_f64).unwrap_or(1.0).max(1.0) as u64;
        let slot = Arc::new(Slot::default());
        lock(&s.tick_waiters).push((s.ticks.load(Ordering::Relaxed) + n, slot.clone()));
        Wait { slot, call: None }
    });
    let s = shared.clone();
    let frame = HostFunction::new_async(move |_, _| {
        let slot = Arc::new(Slot::default());
        lock(&s.frame_waiters).push(slot.clone());
        Wait { slot, call: None }
    });
    let forever = HostFunction::new_async(|_, _| Wait { slot: Arc::default(), call: None });
    let s = shared.clone();
    let ticks = HostFunction::new(move |_, _| HostValue::Number(s.ticks.load(Ordering::Relaxed) as f64));
    let s = shared.clone();
    let listen = HostFunction::new(move |args, _| {
        if let Some(name) = args.first().and_then(HostValue::as_str) {
            lock(&s.events).entry(name.to_owned()).or_default();
        }
        HostValue::Undefined
    });
    let next_events = HostFunction::new_async(move |args, _| {
        let name = args.first().and_then(HostValue::as_str).unwrap_or_default().to_owned();
        let slot = Arc::new(Slot::default());
        let mut events = lock(&shared.events);
        let e = events.entry(name).or_default();
        e.waiter = Some(slot.clone());
        e.flush();
        drop(events);
        Wait { slot, call: None }
    });
    let logger = |level: u32| {
        HostValue::Function(HostFunction::new(move |args, _| {
            log_line(&cb, id, level, &show(&cb, id, args));
            HostValue::Undefined
        }))
    };
    let console = HostValue::object(
        [("log", 0), ("info", 0), ("debug", 0), ("warn", 1), ("error", 2)].map(|(n, l)| (n, logger(l))),
    );
    let items = HostFunction::direct(|ctx, args| ctx.host_items(args.get(0), args.get(1), args.get(2)));
    let mut all: Vec<(String, HostValue)> =
        [("tick", tick), ("frame", frame), ("forever", forever), ("ticks", ticks), ("__listen", listen), ("__next", next_events), ("__items", items)]
            .map(|(n, f)| (n.to_owned(), HostValue::Function(f.named(n))))
            .into();
    all.push(("console".into(), console));
    all
}

/// The scripts folder. The module graph does not say in which file the imports of a started script are, so that one from a
/// subfolder would look for them at the top.
#[derive(Clone)]
struct Folder {
    files: FsLoader,
    /// The script that is being started.
    entry: Arc<Mutex<String>>,
}

impl ModuleLoader for Folder {
    fn load(&self, referrer: Option<&str>, specifier: &str) -> Result<Option<LoadedModule>, String> {
        let entry = lock(&self.entry).clone();
        self.files.load(referrer.or(Some(&entry)), specifier)
    }

    fn scope_id(&self) -> Option<String> {
        self.files.scope_id()
    }

    fn on_compiled(&self, id: &str, module: &CompiledModule, has_tla: bool) {
        self.files.on_compiled(id, module, has_tla);
    }
}

impl Engine {
    pub fn new(callbacks: Callbacks, functions: &str, dir: &str) -> Engine {
        let calls = Arc::new(Calls::default());
        let shared: Arc<Mutex<HashMap<u64, Arc<Shared>>>> = Arc::default();
        let functions: Arc<Vec<(bool, String)>> = Arc::new(
            functions
                .lines()
                .filter_map(|l| l.split_once(' '))
                .map(|(kind, path)| (kind == "a", path.to_owned()))
                .collect(),
        );
        let folder = Folder { files: FsLoader::in_root(dir), entry: Arc::default() };
        let modules = Modules::new(folder.clone());
        let boot: [CompiledModule; 2] = PRELUDE.map(|(name, code)| {
            Runtime::make().compile_module(code, name).unwrap_or_else(|e| panic!("{name}.js: {}", e.message_lossy()))
        });
        let globals = {
            let (calls, shared) = (calls.clone(), shared.clone());
            move |run: &psychoscript::Run| {
                let id: u64 = run.id().parse().unwrap_or(0);
                let own = lock(&shared).get(&id).cloned().unwrap_or_default();
                let mut tree = Tree::default();
                for (index, (is_async, path)) in functions.iter().enumerate() {
                    let (function, name) = (index as u32, path.rsplit('.').next().unwrap_or(path).to_owned());
                    let f = if *is_async {
                        let calls = calls.clone();
                        HostFunction::new_async(move |args, _| {
                            let call = calls.next.fetch_add(1, Ordering::Relaxed) + 1;
                            let slot = Arc::new(Slot::default());
                            lock(&calls.open).insert(call, slot.clone());
                            let wait = Wait { slot: slot.clone(), call: Some((call, calls.clone())) };
                            if let Some(done) = call_game(&callbacks, id, function, call, &args) {
                                lock(&calls.open).remove(&call);
                                slot.fill(done);
                            }
                            wait
                        })
                    } else {
                        HostFunction::new(move |args: Vec<HostValue>, _: &_| -> HostResult {
                            call_game(&callbacks, id, function, 0, &args).unwrap_or(Ok(HostValue::Undefined))
                        })
                    };
                    tree.insert(path, f.named(name));
                }
                let mut all = tree.into_values();
                all.extend(builtins(callbacks, id, own));
                all
            }
        };
        let runtime = Runtime::make()
            .globals(globals)
            .extension(modules.clone())
            .boot_modules(boot)
            .translate(Translate { functions: TranslateFunctions::Source, promises: TranslatePromises::Await })
            .limits(Limits {
                slice_ms: Some(STUCK_MS),
                max_heap_bytes: Some(512 << 20),
                max_source_bytes: Some(4 << 20),
                ..Limits::default()
            });
        Engine(Rc::new(Inner {
            callbacks,
            runtime,
            modules,
            folder,
            calls,
            scripts: RefCell::default(),
            shared,
            next: Cell::new(1),
        }))
    }

    pub fn start(&self, name: &str, code: &str, args: &[u8]) -> u64 {
        let e = &self.0;
        let id = e.next.get();
        e.next.set(id + 1);
        let shared = Arc::new(Shared::default());
        lock(&e.shared).insert(id, shared.clone());
        let args = match wire::read(args) {
            Ok(v) => v.to_json().map_or(Data::Null, Data::from),
            Err(_) => Data::Null,
        };
        // A changed file must be read again.
        e.modules.clear_cache();
        *lock(&e.folder.entry) = name.to_owned();
        let typescript = !name.ends_with(".js");
        let compiled = e.modules.compile_entry(&e.runtime, code, name, typescript);
        let future: Running = match compiled {
            Ok(compiled) => {
                let options = ProgramOptions::new()
                    .typescript(typescript)
                    .run_id(id.to_string())
                    .bindings([("args", args)]);
                Box::pin(e.runtime.program(&compiled, &options).run_async())
            }
            Err(d) => Box::pin(async move { Ok(failed(d)) }),
        };
        let bell = Arc::new(Bell { home: thread::current().id(), rung: Mutex::new(Some(Ring::Home)), ring: Condvar::new() });
        e.scripts.borrow_mut().insert(id, Script { future: Some(future), bell, shared });
        id
    }

    pub fn stop(&self, id: u64) {
        let gone = self.0.scripts.borrow_mut().remove(&id);
        if let Some(script) = gone {
            lock(&self.0.shared).remove(&id);
            drop(script);
            self.flush_cancelled();
        }
    }

    pub fn pause(&self, id: u64, paused: bool) {
        if let Some(s) = self.0.scripts.borrow().get(&id) {
            s.shared.paused.store(paused, Ordering::Relaxed);
        }
    }

    pub fn resolve(&self, call: u64, value: HostResult) {
        let slot = lock(&self.0.calls.open).remove(&call);
        if let Some(slot) = slot {
            slot.fill(value);
        }
    }

    pub fn wants(&self, name: &str) -> bool {
        self.0.scripts.borrow().values().any(|s| lock(&s.shared.events).contains_key(name))
    }

    /// An event for one script, or for all when `script` is 0. Returns how many listen for it.
    pub fn event(&self, script: u64, name: &str, value: HostValue) -> u32 {
        let mut listen = 0;
        for (id, s) in self.0.scripts.borrow().iter() {
            if script != 0 && script != *id {
                continue;
            }
            if let Some(e) = lock(&s.shared.events).get_mut(name) {
                listen += 1;
                if e.queue.len() == EVENT_QUEUE {
                    e.queue.remove(0);
                }
                e.queue.push(value.clone());
                e.flush();
            }
        }
        listen
    }

    pub fn pump(&self, kind: Pump, budget_us: u64) -> u32 {
        let e = &self.0;
        let mut ids: Vec<u64> = e.scripts.borrow().keys().copied().collect();
        ids.sort_unstable();
        let deadline = Instant::now() + Duration::from_micros(budget_us);
        for id in ids {
            self.pump_script(id, kind, deadline);
        }
        self.flush_cancelled();
        e.scripts.borrow().len() as u32
    }

    fn pump_script(&self, id: u64, kind: Pump, deadline: Instant) {
        let e = &self.0;
        let taken = {
            let mut scripts = e.scripts.borrow_mut();
            let Some(s) = scripts.get_mut(&id) else { return };
            if s.shared.paused.load(Ordering::Relaxed) {
                return;
            }
            s.future.take().map(|f| (f, s.bell.clone(), s.shared.clone()))
        };
        let Some((mut future, bell, shared)) = taken else { return };
        match kind {
            Pump::Tick => {
                let now = shared.ticks.fetch_add(1, Ordering::Relaxed) + 1;
                let due: Vec<_> = lock(&shared.tick_waiters).extract_if(.., |(at, _)| *at <= now).collect();
                due.into_iter().for_each(|(_, slot)| slot.fill(Ok(HostValue::Number(now as f64))));
            }
            Pump::Frame => {
                let due = std::mem::take(&mut *lock(&shared.frame_waiters));
                due.into_iter().for_each(|slot| slot.fill(Ok(HostValue::Undefined)));
            }
        }
        let waker = Waker::from(bell.clone());
        let mut cx = Context::from_waker(&waker);
        let mut done = None;
        let mut rung = bell.take();
        while let Some(ring) = rung {
            let started = Instant::now();
            if let Poll::Ready(outcome) = future.as_mut().poll(&mut cx) {
                done = Some(outcome);
                break;
            }
            // Stopped or paused from inside a host call.
            let gone = e.scripts.borrow().get(&id).is_none_or(|s| s.shared.paused.load(Ordering::Relaxed));
            let now = Instant::now();
            let left = deadline.saturating_duration_since(now);
            if gone || left.is_zero() {
                break;
            }
            // On its worker, or just moved there, it may soon want something again.
            let computes = ring == Ring::Worker || now - started >= MOVES_AFTER;
            rung = match bell.take() {
                None if computes => bell.wait(left.min(Duration::from_micros(500))),
                next => next,
            };
        }
        match done {
            None => match e.scripts.borrow_mut().get_mut(&id) {
                Some(s) => s.future = Some(future),
                None => drop(future),
            },
            Some(outcome) => {
                drop(future);
                let was_running = e.scripts.borrow_mut().remove(&id).is_some();
                lock(&e.shared).remove(&id);
                if was_running {
                    self.report(id, outcome);
                }
            }
        }
    }

    fn report(&self, id: u64, outcome: Result<Outcome, Interrupted>) {
        let mut out = Vec::new();
        let ok = match outcome.map(|o| o.result) {
            Ok(Ok(value)) => {
                wire::put_data(&mut out, &value);
                true
            }
            Ok(Err(d)) => {
                let (line, column) = d.location.unwrap_or((0, 0));
                wire::put(
                    &mut out,
                    &HostValue::object([
                        ("kind", HostValue::String(d.kind.name().into())),
                        ("message", HostValue::String(d.message.clone())),
                        ("line", HostValue::Number(line.into())),
                        ("column", HostValue::Number(column.into())),
                        (
                            "suggestions",
                            HostValue::array(d.suggestions.iter().cloned().map(HostValue::String)),
                        ),
                    ]),
                );
                false
            }
            Err(Interrupted) => {
                wire::put(&mut out, &HostValue::object([("message", HostValue::String("interrupted".into()))]));
                false
            }
        };
        (self.0.callbacks.exit)(id, ok as u32, out.as_ptr(), out.len());
    }

    fn flush_cancelled(&self) {
        let cancelled = std::mem::take(&mut *lock(&self.0.calls.cancelled));
        cancelled.into_iter().for_each(|call| (self.0.callbacks.cancel)(call));
    }
}

fn failed(d: Diagnostic) -> Outcome {
    Outcome { result: Err(d), warnings: Vec::new(), logs: Vec::new(), truncated: false, metadata: Data::Null }
}
