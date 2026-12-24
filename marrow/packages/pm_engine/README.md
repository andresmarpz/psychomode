# pm_engine

The script engine (`native/`) from Blood. `lib.blood` says how to use it; `c/pm_glue.c` is what Blood can't do: load
a library, keep globals and run the engine on a thread of its own. Every function needs `pm_engine.Native`, which only
a root can provide: `main`, a test, an `@c_fn` or an `@export`.

Tests need `PM_ENGINE_DLL` (a built `psychomode.dll`) and `PM_SCRIPTS`, a folder with `api.d.ts` (`src/dev`'s
`psychomode.d.ts` appended), the bundled scripts, `dev/tests/scripts` as `test/` and `dev/tests/*.ts` as `live/`.

A mod knows only `pm_host.Engine` (`../pm_host`), for which this package is the layer `Engine.Rust`.

## No callbacks into Blood

The engine asks the game things while it runs, and in Marrow only the hook that is called can reach the game. So the
engine does not call into the mod: it runs on its own thread, the two threads take turns, and `pump` and `stop` hand
each question back to the caller as a `Step`. The mod may call the engine again before it replies, as the Java host
does from inside a callback.

The thread is never ended: the engine is bound to it, the library is never unloaded, and it sleeps between commands.
A program quits with it asleep or with a request open (exit code 0, Windows). A new copy of a reloaded mod would start
a second thread and engine; the old copy has to stay loaded, as its thread runs that code.

## What a call costs

Release builds, Windows, i5-9600K (6 cores), three alternating runs while other work kept the processor 65 to 100 %
busy. "Direct" is the earlier build, where the engine called an `@c_fn`. A thread looks for its turn for 50 us before
it sleeps. Ranges of the three runs, in microseconds:

| mean / p99 | direct | turns, 50 us spin | turns, no spin |
|---|---|---|---|
| call, number in and out, 200 to a tick | 0.9-1.2 / 1.1-3.5 | 1.3-1.5 / 1.5-6 | 3.7-4.5 / 31-34 |
| call in one unbroken run of 200000 | 2.4-4.2 / 13-37 | 4.2-6 / 51-57 | 25-34 / 160-340 |

| one `pump` that finds the engine asleep, median | direct | turns, 50 us spin | turns, no spin |
|---|---|---|---|
| nothing to call | 38-39 | 63-144 | 79-144 |
| one call | 45-48 | 88-139 | 116-214 |

The p99 of such a `pump` was 0.2 to 16 ms in all three, the busy computer's scheduling. A 200 us spin was no better
than 50 us. Pinned to two processors, a call took 3.6 (p99 60) between ticks and 49 (p99 309) unbroken, against 0.9
and 3.4 direct. In the whole test suite, 24 cases at once, a 20 ms pump once managed only 19 calls. Idling for 3 s
took no measurable processor time.

So a thousand calls in a tick cost about 1.5 ms of its 50, some 0.4 ms more than direct calls, on a computer with a
processor to spare. With none to spare the turns cost far more.

A script that never awaits makes about 20000 calls in its first `pump` before the budget holds it. That is the engine:
the direct build did the same.
## Can a Marrow mod carry and call it?

Not on Marrow as it is: `marrow fuse` writes `fused_pack` without `allow_ffi`, `bmod_entry` provides only `marrow.*`
services, and a hook can't provide an `extern service` for itself. Marrow will not take native code in mods, gated or
not (their issue 212, closed).

**The patch in `marrow/patches` is for development only.** It lets test games on this computer run this engine.
Nothing that is released may need it, and it is removed, with this package, when `pm_script` takes over.

With it, a mod's `marrow.blood` lists `extern_services: ["pm_engine.Native", ...]`, its `package.blood` depends on
`pm_engine` with `allow_ffi: true`, `pm_wire` and `pm_engine` sit in the mods folder as `Library` entries, and
`marrow fuse --compile` needs `--allow-host-caps`. `marrow build` needs no flag.

**Tried** (Windows, Blood 0.0.22, `ee1e7279` and `ef340ee4` with the patch): the real `marrow fuse --compile` packed such a mod,
and Marrow's runtime library, driven from Java as its `NativeE2eTest` does, loaded the pack and dispatched
`ClientTick`. The hook loaded `psychomode.dll`, ran a TypeScript script that called back and returned 42, with no
trap. No Minecraft ran.

`init` binds the engine to the thread that called it, so all hooks that use it must run on that one.
## Carrying the library

For the test games only. It is 20.8 MB. One `Assets.read_asset` gives at most 16 MiB and takes no offset, so it can't be one asset; publishing
to the registry also refuses `.dll` files and `allow_ffi`. Smallest: install the file beside the mod, in the game
folder, and pass its path to `load`. Or split it into two assets and let the mod's C write it out (not tried).

## Not tried

The game, Linux and macOS, and a hot reload.
