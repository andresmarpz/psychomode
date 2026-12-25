# Patches on Marrow

Applied by `node dev/game.mjs marrow build` to the commit in `../UPSTREAM`, in the order of their names.

**Development only.** `0001-fused-mods-provide-extern-services.patch` lets a fused mod call native code, so that test
games can run the Rust engine (`../packages/pm_engine`) until the official Psychoscript in Blood takes over. Marrow refused
the feature (their issue 212): it is never released, never sent to them, and removed when that runs our scripts. Nothing
that we release may need it.

Since `14a7a40b` Marrow refuses `ffi` in mods, on purpose, so the patch also lets it through for a mod that lists
`extern_services` and the packages it names, in a fuse with `--allow-host-caps` only. That is for test games only. A
release needs the official Psychoscript and no patch: a `pack.clot` built here is never one to give to others.

## Test games

Not patches, but kept here to be seen with them. They are in `../testkit`, which only the pack for test games has.

| Stand-in | What it replaces | Remove when |
|---|---|---|
| `pm_unix_seconds`, in the engine's C file and not in `testkit`: the date | a clock of the calendar, which Marrow gives no mod; asked for as `Core.unix_time_ms` | the pin has it, at the latest when the native engine goes |

`psychomodeDev.command` is no stand-in: it is a tool of the tests, as `src/dev` is for Fabric.
| `dev key` in `testkit/psychomode/dev_calls.blood`: a key held in the player's place; the live test `takeover` presses no real key | a way for a test to press a key as the player does, which Marrow gives no mod (`action_raw_down` leaves out what mods hold) | Marrow or the test harness can press keys |
