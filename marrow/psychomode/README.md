## Adding a call

Every function of `api.d.ts` is already named (`names.blood`) and fails with `NotThere` until its part answers it.
Edit only `api_<first word>.blood`, for example `world.time`; `args` are the script's arguments:

1. In `<part>_call`: `"world.time" => .Some(done(num(marrow.Core.tick().to_f64()))),` (values and errors: `calls.blood`).
2. A call the script awaits: `.Some(wait(mut c, data, c.tick + n))`; end it in `<part>_job`, undo it in `<part>_drop`.
3. An event: `emit(mut c, "name", value)` in `<part>_tick` (a new `_tick` is listed in `watch`, `calls.blood`).
4. A test in `api_tests.blood`, which drives the call through `pm_host.Engine.Scripted` and the simulated game:
   `let state = calling("world.time", 0u64, Vec.new<pm_host.Value>())`, `let h = Host.new("")`, then
   `provide { marrow.SimHost(sim) } { drive_scripted(state, mut h) }`, and `shown(...given[0u64], 0u64)` is the answer.

Run `node dev/game.mjs marrow mod`, then in a game (`marrow up`) `node dev/game.mjs marrow run <file.ts>`.
A service that `Game` lacks also goes into the `needs` of the hooks (`engine.blood`) and `caps` (`marrow.blood`).
