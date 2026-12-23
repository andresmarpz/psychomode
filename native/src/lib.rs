//! The Psychomode script engine: PsychoScript programs driven from Minecraft's client thread.
//!
//! Every script is a future. The game polls the scripts that were woken once a tick and once a frame, so a script
//! that awaits costs nothing until what it waits for happens. Host functions always run on the client thread; a
//! stretch of plain computation longer than a millisecond moves to a worker by itself, so it never holds a frame.
//!
//! The C ABI (`ps_*`) is called from Java on the client thread only, but for `ps_check`. Values cross as `wire` bytes.

mod check;
mod engine;
#[doc(hidden)]
pub mod wire;

pub use check::check;
pub use engine::{Callbacks, Engine, Pump};

use std::cell::RefCell;
use std::panic::{AssertUnwindSafe, catch_unwind};

thread_local! {
    static ENGINE: RefCell<Option<Engine>> = const { RefCell::new(None) };
}

fn with<R: Default>(f: impl FnOnce(&Engine) -> R) -> R {
    let engine = ENGINE.with(|e| e.borrow().clone());
    catch_unwind(AssertUnwindSafe(|| engine.map(|e| f(&e)).unwrap_or_default())).unwrap_or_default()
}

/// # Safety
/// `ptr` must be readable for `len` bytes, or `len` 0.
unsafe fn bytes<'a>(ptr: *const u8, len: usize) -> &'a [u8] {
    if len == 0 { &[] } else { unsafe { std::slice::from_raw_parts(ptr, len) } }
}

/// # Safety
/// As [`bytes`].
unsafe fn text<'a>(ptr: *const u8, len: usize) -> &'a str {
    std::str::from_utf8(unsafe { bytes(ptr, len) }).unwrap_or_default()
}

/// The version of this ABI, which the jar checks before anything else.
#[unsafe(no_mangle)]
pub extern "C" fn ps_abi() -> u32 {
    4
}

/// Starts the engine on this thread. `functions` has a line `s path` or `a path` for each host function, whose id is
/// its line; `dir` is the scripts folder. Returns 0, or 1 when it fails.
///
/// # Safety
/// The strings must be readable, and the callbacks callable for the life of the process.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn ps_init(
    callbacks: *const Callbacks,
    functions: *const u8,
    functions_len: usize,
    dir: *const u8,
    dir_len: usize,
) -> u32 {
    let made = catch_unwind(|| {
        let (callbacks, functions, dir) =
            unsafe { (*callbacks, text(functions, functions_len), text(dir, dir_len)) };
        Engine::new(callbacks, functions, dir)
    });
    match made {
        Ok(engine) => {
            ENGINE.with(|e| *e.borrow_mut() = Some(engine));
            0
        }
        Err(_) => 1,
    }
}

/// Starts a script and returns its id. Compile errors arrive as its exit, like any other failure.
///
/// # Safety
/// The strings must be readable.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn ps_start(
    name: *const u8,
    name_len: usize,
    code: *const u8,
    code_len: usize,
    args: *const u8,
    args_len: usize,
) -> u64 {
    let (name, code, args) =
        unsafe { (text(name, name_len), text(code, code_len), bytes(args, args_len)) };
    with(|e| e.start(name, code, args))
}

#[unsafe(no_mangle)]
pub extern "C" fn ps_stop(script: u64) {
    with(|e| e.stop(script));
}

#[unsafe(no_mangle)]
pub extern "C" fn ps_pause(script: u64, paused: u32) {
    with(|e| e.pause(script, paused != 0));
}

/// Runs what is due: `kind` 0 for a game tick, 1 for a frame. Returns how many scripts are alive.
#[unsafe(no_mangle)]
pub extern "C" fn ps_pump(kind: u32, budget_us: u64) -> u32 {
    with(|e| e.pump(if kind == 0 { Pump::Tick } else { Pump::Frame }, budget_us))
}

/// Ends an asynchronous call with a value or an error.
///
/// # Safety
/// `ptr` must be readable for `len` bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn ps_resolve(call: u64, ptr: *const u8, len: usize) {
    let value = wire::read(unsafe { bytes(ptr, len) });
    with(|e| e.resolve(call, value));
}

/// Whether any script waits for events of this type.
///
/// # Safety
/// `ptr` must be readable for `len` bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn ps_wants(ptr: *const u8, len: usize) -> u32 {
    let name = unsafe { text(ptr, len) };
    with(|e| e.wants(name)) as u32
}

/// An event for one script, or for all when `script` is 0. Returns how many listen for it.
///
/// # Safety
/// The strings must be readable.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn ps_event(script: u64, name: *const u8, name_len: usize, value: *const u8, len: usize) -> u32 {
    let (name, value) = unsafe { (text(name, name_len), wire::read(bytes(value, len))) };
    value.map_or(0, |value| with(|e| e.event(script, name, value)))
}

/// The type errors of a script, as [`check()`] tells them. The text is for [`ps_drop`] afterwards; null when the script
/// could not be checked. On any thread, for some hundredths of a second.
///
/// # Safety
/// The strings must be readable, and `out_len` writable.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn ps_check(
    dir: *const u8,
    dir_len: usize,
    name: *const u8,
    name_len: usize,
    code: *const u8,
    code_len: usize,
    args: *const u8,
    args_len: usize,
    out_len: *mut usize,
) -> *mut u8 {
    let (dir, name, code, args) =
        unsafe { (text(dir, dir_len), text(name, name_len), text(code, code_len), text(args, args_len)) };
    let Some(errors) = check(dir, name, code, args) else { return std::ptr::null_mut() };
    let errors = errors.into_bytes().into_boxed_slice();
    unsafe { *out_len = errors.len() };
    Box::into_raw(errors).cast()
}

/// Frees what [`ps_check`] gave.
///
/// # Safety
/// `ptr` and `len` must be from one call of it, and not be used again.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn ps_drop(ptr: *mut u8, len: usize) {
    drop(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)) });
}