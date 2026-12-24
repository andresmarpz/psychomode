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
| `mods/` | Can a Marrow mod link it |
| `unawaited/` | The cases of `probeu` on their Rust crate and their TypeScript package |
