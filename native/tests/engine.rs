//! The engine against a stand-in for the game: `add` and `fail` are synchronous, `later` ends when the test says so.

use std::cell::RefCell;
use std::time::{Duration, Instant};

use psychomode::{Callbacks, Engine, Pump};
use psychoscript::HostValue;

#[derive(Default)]
struct Game {
    result: Vec<u8>,
    logs: Vec<(u64, u32, String)>,
    exits: Vec<(u64, bool, String)>,
    open: Vec<u64>,
    cancelled: Vec<u64>,
}

thread_local!(static GAME: RefCell<Game> = RefCell::default());

fn number_at(bytes: &[u8], at: usize) -> f64 {
    f64::from_le_bytes(bytes[at + 1..at + 9].try_into().unwrap())
}

extern "C" fn call(_script: u64, function: u32, call: u64, args: *const u8, len: usize) -> i64 {
    let args = unsafe { std::slice::from_raw_parts(args, len) };
    GAME.with_borrow_mut(|g| {
        g.result.clear();
        match function {
            0 => {
                let sum = number_at(args, 4) + number_at(args, 13);
                g.result.push(4);
                g.result.extend_from_slice(&sum.to_le_bytes());
            }
            1 => {
                g.result.push(10);
                for s in ["NoBlock", "no such block"] {
                    g.result.extend_from_slice(&(s.len() as u32).to_le_bytes());
                    g.result.extend_from_slice(s.as_bytes());
                }
            }
            _ => {
                g.open.push(call);
                return -1;
            }
        }
        g.result.len() as i64
    })
}
extern "C" fn result() -> *const u8 {
    GAME.with_borrow(|g| g.result.as_ptr())
}
extern "C" fn cancel(call: u64) {
    GAME.with_borrow_mut(|g| g.cancelled.push(call));
}
extern "C" fn log(script: u64, level: u32, text: *const u8, len: usize) {
    let text = String::from_utf8_lossy(unsafe { std::slice::from_raw_parts(text, len) }).into_owned();
    GAME.with_borrow_mut(|g| g.logs.push((script, level, text)));
}
extern "C" fn exit(script: u64, ok: u32, value: *const u8, len: usize) {
    let value = String::from_utf8_lossy(unsafe { std::slice::from_raw_parts(value, len) }).into_owned();
    GAME.with_borrow_mut(|g| g.exits.push((script, ok != 0, value)));
}

extern "C" fn text(_script: u64, object: u64) -> i64 {
    GAME.with_borrow_mut(|g| {
        g.result = format!("object {object}").into_bytes();
        g.result.len() as i64
    })
}

fn engine_in(dir: &str) -> Engine {
    GAME.set(Game::default());
    let callbacks = Callbacks { call, result, cancel, log, exit, text };
    Engine::new(callbacks, "s math2.add\ns fail\na later", dir)
}
fn engine() -> Engine {
    engine_in(std::env::temp_dir().to_str().unwrap())
}
fn pump(e: &Engine, ticks: usize) {
    for _ in 0..ticks {
        e.pump(Pump::Tick, 4000);
    }
}
fn logs() -> Vec<String> {
    GAME.with_borrow(|g| g.logs.iter().map(|l| l.2.clone()).collect())
}
fn exits() -> Vec<(u64, bool, String)> {
    GAME.with_borrow(|g| g.exits.clone())
}

#[test]
fn a_script_waits_ticks_and_calls_the_game() {
    let e = engine();
    e.start("a.ts", "const n: number = math2.add(2, 3); console.log('n', n); const at = ticks(); await tick(3); console.log(ticks() - at)", &[]);
    pump(&e, 2);
    assert_eq!(logs(), ["n 5"]);
    pump(&e, 2);
    assert_eq!(logs(), ["n 5", "3"]);
    assert!(exits()[0].1);
}

#[test]
fn a_game_error_is_caught_and_an_uncaught_one_ends_the_script_with_its_line() {
    let e = engine();
    e.start("a.ts", "try { fail() } catch (x) { console.log(x.name, x.message, x instanceof Error) }\nawait tick()\nfail()", &[]);
    pump(&e, 3);
    assert_eq!(logs(), ["NoBlock no such block true"]);
    let (_, ok, value) = &exits()[0];
    assert!(!ok && value.contains("no such block") && value.contains(":3:"), "{value}");
}

#[test]
fn an_async_call_resumes_the_script_and_stopping_cancels_it() {
    let e = engine();
    let one = e.start("a.ts", "console.log(await later()); await later()", &[]);
    pump(&e, 1);
    let call = GAME.with_borrow(|g| g.open[0]);
    e.resolve(call, Ok(HostValue::String("done".into())));
    pump(&e, 1);
    assert_eq!(logs(), ["done"]);
    e.stop(one);
    assert_eq!(GAME.with_borrow(|g| g.cancelled.clone()), GAME.with_borrow(|g| g.open[1..].to_vec()));
    assert_eq!(e.pump(Pump::Tick, 1000), 0);
    assert!(exits().is_empty());
}

#[test]
fn events_reach_handlers_in_order_and_none_is_lost() {
    let e = engine();
    e.start("a.ts", "on('chat', async (m) => { await tick(2); console.log(m) }); await forever()", &[]);
    assert!(!e.wants("chat"));
    pump(&e, 1);
    assert!(e.wants("chat") && !e.wants("hurt"));
    for n in 0..3 {
        e.event(0, "chat", HostValue::Number(n as f64));
    }
    pump(&e, 10);
    assert_eq!(logs(), ["0", "1", "2"]);
}

#[test]
fn an_event_for_one_script_tells_whether_it_listens() {
    let e = engine();
    let one = e.start("a.ts", "on('go', (m) => console.log('a', m)); await forever()", &[]);
    let two = e.start("b.ts", "on('go', (m) => console.log('b', m)); await forever()", &[]);
    pump(&e, 1);
    assert_eq!(e.event(two, "go", HostValue::Number(1.0)), 1);
    assert_eq!(e.event(one, "stop", HostValue::Number(2.0)), 0);
    assert_eq!(e.event(99, "go", HostValue::Number(3.0)), 0);
    assert_eq!(e.event(0, "go", HostValue::Number(4.0)), 2);
    pump(&e, 2);
    let mut all = logs();
    all.sort();
    assert_eq!(all, ["a 4", "b 1", "b 4"]);
}

#[test]
fn a_script_in_a_folder_imports_from_where_it_is() {
    let dir = std::env::temp_dir().join(format!("psychomode-folders-{}", std::process::id()));
    std::fs::create_dir_all(dir.join("farm")).unwrap();
    std::fs::write(dir.join("lib.ts"), "export const top = 'top'").unwrap();
    std::fs::write(dir.join("farm/near.ts"), "import { top } from '../lib.ts'\nexport const near = 'near ' + top").unwrap();
    let e = engine_in(dir.to_str().unwrap());
    e.start("farm/a.ts", "import { top } from '../lib.ts'\nimport { near } from './near.ts'\nconsole.log(top, near)", &[]);
    pump(&e, 2);
    e.start("b.ts", "import { top } from './lib.ts'\nimport { near } from './farm/near.ts'\nconsole.log(top, near)", &[]);
    pump(&e, 2);
    assert_eq!(logs(), ["top near top", "top near top"]);
    e.start("farm/c.ts", "import '../../outside.ts'", &[]);
    pump(&e, 2);
    assert!(!exits()[2].1, "{:?}", exits());
    std::fs::remove_dir_all(dir).ok();
}

#[test]
fn a_paused_script_stands_still() {
    let e = engine();
    let id = e.start("a.ts", "while (true) { await tick(); console.log('x') }", &[]);
    pump(&e, 3);
    e.pause(id, true);
    let before = logs().len();
    pump(&e, 5);
    assert_eq!(logs().len(), before);
    e.pause(id, false);
    pump(&e, 2);
    assert_eq!(logs().len(), before + 2);
}

#[test]
fn an_endless_loop_never_holds_the_game() {
    let e = engine();
    let id = e.start("a.ts", "let n = 0; while (true) n++", &[]);
    pump(&e, 2);
    let start = Instant::now();
    pump(&e, 10);
    let took = start.elapsed();
    e.stop(id);
    assert!(took < Duration::from_millis(80), "{took:?}");
}

#[test]
fn a_long_computation_goes_on_beside_the_game() {
    let e = engine();
    e.start("a.ts", "let n = 0; for (let i = 0; i < 3e7; i++) n += i % 7; console.log(math2.add(n, 0) > 0)", &[]);
    let mut longest = Duration::ZERO;
    for _ in 0..4000 {
        let start = Instant::now();
        e.pump(Pump::Frame, 1000);
        longest = longest.max(start.elapsed());
        if !exits().is_empty() {
            break;
        }
        std::thread::sleep(Duration::from_millis(2));
    }
    assert_eq!(logs(), ["true"]);
    assert!(longest < Duration::from_millis(15), "{longest:?}");
}

#[test]
fn until_counts_ticks_and_waits_for_ever_without_a_limit() {
    let e = engine();
    e.start("a.ts", "const at = ticks(); console.log(await until(async () => { await tick(5); return false }, 12), ticks() - at)", &[]);
    e.start("b.ts", "console.log('began'); await until(() => ticks() > 400); console.log('ended', ticks() > 400)", &[]);
    pump(&e, 30);
    assert_eq!(logs(), ["began", "null 17"]);
    pump(&e, 400);
    assert_eq!(logs(), ["began", "null 17", "ended true"]);
}

/// As in the game: 60 frames and 20 ticks a second, each with its budget. A listener must not slow the loop down.
#[test]
fn many_calls_in_one_go_are_quick_beside_a_listener() {
    let e = engine();
    e.start("a.ts", "on('chat', () => {}); let n = 0; for (let i = 0; i < 20000; i++) n = math2.add(n, 1); console.log(n)", &[]);
    let mut pumps = 0;
    while exits().is_empty() && logs().is_empty() && pumps < 2000 {
        e.pump(if pumps % 4 == 0 { Pump::Tick } else { Pump::Frame }, if pumps % 4 == 0 { 4000 } else { 1000 });
        std::thread::sleep(Duration::from_millis(1));
        pumps += 1;
    }
    assert_eq!(logs(), ["20000"]);
    assert!(pumps < 600, "{pumps} pumps");
}

#[test]
fn scripts_import_each_other_and_compile_errors_are_reported() {
    let dir = std::env::temp_dir().join(format!("psychomode-test-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("lib.ts"), "export const twice = (n: number) => n * 2\nexport const wait = async () => { await tick(2); return 'ok' }").unwrap();
    let e = engine_in(dir.to_str().unwrap());
    e.start("main.ts", "import { twice, wait } from './lib.ts'\nconsole.log(twice(21), await wait())", &[]);
    pump(&e, 5);
    assert_eq!(logs(), ["42 ok"], "{:?}", exits());
    e.start("bad.ts", "const = 3", &[]);
    pump(&e, 1);
    assert!(!exits().last().unwrap().1);
    std::fs::remove_dir_all(dir).ok();
}

#[test]
fn helpers_work() {
    let e = engine();
    e.start("a.ts", "let n = 0; const stop = every(2, () => { n++ }); console.log(await until(() => n >= 3 && n, 50)); stop(); console.log(await until(() => false, 3), args.who)", {
        // { who: "me" }
        &[7, 1, 0, 0, 0, 3, 0, 0, 0, b'w', b'h', b'o', 5, 2, 0, 0, 0, b'm', b'e']
    });
    pump(&e, 30);
    assert_eq!(logs(), ["3", "null me"]);
}

/// `cargo test --release -- --ignored --nocapture speed`
#[test]
#[ignore]
fn speed() {
    let e = engine();
    e.start("a.ts", "const t = Date.now(); let n = 0; for (let i = 0; i < 200000; i++) n = math2.add(n, 1); console.log('ns per game call', (Date.now() - t) * 5)", &[]);
    let start = Instant::now();
    while exits().is_empty() {
        e.pump(Pump::Tick, 50_000);
    }
    println!("{:?} in {:?}", logs(), start.elapsed());
    e.start("b.ts", "let n = 0; while (true) { for (let i = 0; i < 100; i++) n = math2.add(n, 1); await tick() }", &[]);
    pump(&e, 10);
    let start = Instant::now();
    pump(&e, 2000);
    println!("burst: {:?} per game call", start.elapsed() / 200_000);
    for _ in 0..50 {
        e.start("a.ts", "while (true) await tick()", &[]);
    }
    pump(&e, 10);
    let start = Instant::now();
    pump(&e, 1000);
    println!("50 waiting scripts: {:?} per tick", start.elapsed() / 1000);
}

/// A list in a list, and so on, as an argument, a result and in the log: whatever comes of it, the game goes on.
#[test]
fn endless_nesting_does_not_end_the_game() {
    let e = engine();
    let deep = "let a: any = []; for (let i = 0; i < 200000; i++) a = [a];";
    for (i, end) in ["try { math2.add(a, 1) } catch {}", "a", "console.log(a)", "throw a", "throw { message: a }"].iter().enumerate() {
        e.start("deep.ts", &format!("{deep} {end}"), &[]);
        for _ in 0..2000 {
            pump(&e, 1);
            if exits().len() > i {
                break;
            }
            std::thread::sleep(Duration::from_millis(1));
        }
        assert_eq!(exits().len(), i + 1, "{end}");
    }
    e.start("after.ts", "console.log(math2.add(1, 2))", &[]);
    pump(&e, 3);
    assert_eq!(logs().last().unwrap(), "3");
}

/// Whatever a script finds in the engine is no type error. (`require` is only of old JavaScript.)
#[test]
fn the_checker_knows_every_global_of_the_engine() {
    let dir = std::env::temp_dir().join(format!("psychomode-globals-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let api = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/main/resources/psychomode/api.d.ts");
    std::fs::copy(api, dir.join("api.d.ts")).unwrap();
    let globals: Vec<&str> = psychoscript::global_names().iter().copied().filter(|&g| g != "require").collect();
    let found = psychomode::check(dir.to_str().unwrap(), "a.ts", &globals.join("\n"), "").unwrap();
    std::fs::remove_dir_all(&dir).unwrap();
    assert_eq!(found, "");
    // And what is declared for them works.
    let e = engine();
    e.start("a.ts", "console.log(crypto.randomUUID().length, atob(btoa('a')), structuredClone([1])[0], new URL('http://a/b').pathname)", &[]);
    pump(&e, 4);
    assert_eq!(logs(), ["36 a 1 /b"], "{:?}", exits());
}
