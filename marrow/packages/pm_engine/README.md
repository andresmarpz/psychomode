# pm_engine

The script engine (`native/`) from Blood. `lib.blood` says how to use it; `c/pm_glue.c` is what Blood can't do: load
a library, keep globals and run the engine on a thread of its own. Every function needs `pm_engine.Native`, which only
a root can provide: `main`, a test, an `@c_fn` or an `@export`.

Tests need `PM_ENGINE_DLL` (a built `psychomode.dll`) and `PM_SCRIPTS`, a folder with `api.d.ts` (`src/dev`'s
`psychomode.d.ts` appended), the bundled scripts, `dev/tests/scripts` as `test/` and `dev/tests/*.ts` as `live/`.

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

Not on Marrow as it is (`76347e50`). On a fork, yes.

**Tried** (by hand, Windows, Blood 0.0.22): a workspace shaped like the one `marrow fuse --compile` writes, with a mod
package and a `fused_pack` built `--cdylib --rt-prefix bmod`. A C program loaded the result, and the mod loaded
`psychomode.dll` from a path, ran a script and got 42, with all of the following. Builds without `allow_ffi`, and
with the mod providing the services itself, were refused.

- The mod declares `ffi: Ffi { symbols: [...] }` and depends on `pm_engine` with `allow_ffi: true`.
- `fused_pack` depends on the mod **and on `pm_engine`** with `allow_ffi: true`.
- `bmod_entry`, an `@export`, does `provide { pm_engine.Native, <the mod's own extern service> }`, and everything
  between it and the mod's function has them in `needs`.

This was tried with the earlier build, which called back into the mod.

`c_sources` of a dependency are compiled into the `.bmod`. No `caps` are needed.

**What stops it unchanged** (from the sources):

- `gen_fused_pack_package` (`cli/cmd_fuse_inspect.blood`) writes `Dep { caps: [] }` with no `allow_ffi`.
- A hook is called as `<mod>.on_<hook>()` with only `marrow.*` services provided
  (`packages/core/manifest/codegen.blood`).
  A function can't `provide` an `extern service` for itself, and can't call an `@c_fn` or `@export` to get a root.

**What the fork would change**, naming nothing of Psychomode, and only with `--allow-host-caps` as it is native code:

1. The manifest lists the mod's extern services.
2. The generator writes `allow_ffi: true` and the direct deps into `fused_pack/package.blood`.
3. `bmod_entry` provides the listed services and passes them down the dispatch to the hooks.

## Carrying the library

It is 20.8 MB. One `Assets.read_asset` gives at most 16 MiB and takes no offset, so it can't be one asset; publishing
to the registry also refuses `.dll` files and `allow_ffi`. Smallest: install the file beside the mod, in the game
folder, and pass its path to `load`. Or split it into two assets and let the mod's C write it out (not tried).

## Not tried

`marrow fuse` itself, the game, Linux and macOS, and a hot reload.
