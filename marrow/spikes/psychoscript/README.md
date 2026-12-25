# Spike: the official Psychoscript in Blood

Small programs that asked anomalyco/psychoscript (`blood/`, commit 430022e) what it can do as the mod's engine, with
Blood 0.0.22 on Windows. They are records of the spike, not part of any build. What an engine has to do is in
`../../packages/pm_host/README.md`.

`blood/` is laid over a copy of their `blood/` folder (their `psychoscript` package and `pkg/`), with `workspace.blood`
in place of theirs.

| Folder | Question |
|---|---|
| `blood/probe` | Does their core run our kind of program: host calls, modules, limits |
| `blood/probec` | The same from compiled form |
| `blood/repro_a` | A limit ends a run instead of pausing it |
| `blood/repro_b` | The heap grows with every answered call |
| `blood/probeu` | Calls that are not awaited |
| `blood/speed` | Time of a planner-like loop and of starting a script |
| `blood/golden` | How many of our golden programs (`marrow/golden/script`) say the same there |
| `modules-by-hand/` | `golden/script/modules.ts` in the lowered form, run with `blood/golden` (`docs/PSYCHOSCRIPT-MODULES.md`) |
| `mods/` | Can a Marrow mod link it |
| `unawaited/` | The cases of `probeu` on their Rust crate and their TypeScript package |

## Our golden programs on their engine (commit 336a8a5)

Run in the folder of the programs: `golden <file>..`. The programs call `tick()`, which the runner does not have, so
each got `const tick = async (n = 1) => { for (let i = 0; i < n * 4; i++) await null }` at the start of its first line
(`lib_promise.ts` also a counting `ticks()`).

19 of 25 say what our engine says. The other six:

| Program | Difference |
|---|---|
| `modules` | No module loader: `import './lib/base.ts'` is refused, and `export` is a syntax error (their README) |
| `lib_array`, `lib_object` | `console.log` says `undefined`, `Infinity` and `NaN` there and `null` here |
| `uncaught_object`, `uncaught_text` | Other words for a thrown value that is not an `Error` |
| `lib_prelude` | Tests helpers of our own prelude (`until`, `every`, `sleep`), so it was not compared |

Their README also excludes private members (`#x`), `Proxy` and `Reflect`.
