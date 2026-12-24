# pm_engine

The script engine (`native/`) from Blood. `lib.blood` says how to use it; `c/pm_glue.c` is what Blood can't do: load
a library, keep globals and take callbacks. Every function needs `pm_engine.Native`, which only a root can provide:
`main`, a test, an `@c_fn` or an `@export`.

Tests need `PM_ENGINE_DLL` (a built `psychomode.dll`) and `PM_SCRIPTS`, a folder with `api.d.ts` (`src/dev`'s
`psychomode.d.ts` appended), the bundled scripts, `dev/tests/scripts` as `test/` and `dev/tests/*.ts` as `live/`.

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

`c_sources` of a dependency are compiled into the `.bmod`. No `caps` are needed.

**What stops it unchanged** (from the sources):

- `gen_fused_pack_package` (`cli/cmd_fuse_inspect.blood`) writes `Dep { caps: [] }` with no `allow_ffi`.
- A hook is called as `<mod>.on_<hook>()` with only `marrow.*` services provided
  (`packages/core/manifest/codegen.blood`).
  A function can't `provide` an `extern service` for itself, and can't call an `@c_fn` or `@export` to get a root.
- The same holds the other way: the engine calls the mod's `@c_fn`, and there the mod has no way to a Marrow service,
  as the context and `BmodCInvoker` are private to the generated shim. **Not tried**, and the larger problem.

**What the fork would change**, naming nothing of Psychomode, and only with `--allow-host-caps` as it is native code:

1. The manifest lists the mod's extern services and its callbacks (functions the mod wants C to call).
2. The generator writes `allow_ffi: true` and the direct deps into `fused_pack/package.blood`.
3. `bmod_entry` provides the listed services and passes them down the dispatch to the hooks.
4. For each callback the generator writes an `@c_fn` that provides the mod's Marrow services and extern services, as
   for a hook, and calls the mod's function. The mod gets its address with `@c_symbol`.

## Carrying the library

It is 20.8 MB. One `Assets.read_asset` gives at most 16 MiB and takes no offset, so it can't be one asset; publishing
to the registry also refuses `.dll` files and `allow_ffi`. Smallest: install the file beside the mod, in the game
folder, and pass its path to `load`. Or split it into two assets and let the mod's C write it out (not tried).

## Not tried

`marrow fuse` itself, the game, Linux and macOS, and a hot reload: the old `.bmod` must stay loaded, as the engine
holds its callbacks until `init` runs again, and the new one's statics start empty.
