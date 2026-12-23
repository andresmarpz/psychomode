# Handoff: type-checked scripts and the Rust agent proxy

## Goal, in the user's words

- Yes to type-checking scripts, but it must work for random users with no programming tools (no Bun, tsc, Node).
- "Write it in Rust. Ensure tsc.exe is fast, is it the tsrs project? check github, it's typescript in rust basically"
- Last word, when I asked whether to update the branch, check the new scripts and commit: "yes merge everything".

## Where it is

- Directory: `C:\Users\andres\.local\share\opencode\worktree\f9842c\typecheck`, branch `typecheck`.
- Last commit `8af6cac`, pushed to `origin/typecheck`. Nothing uncommitted. Two commits on top of `7913e49`:
  - `c6545fc`: the whole feature.
  - `8af6cac` (WIP): a check is given up after 10 seconds, plus a test for it.
- **The merge into main is not done.** No merge or rebase is half finished. `git merge-tree` of `typecheck` with main at
  `066d786` reported no conflicts (`build.gradle` and `docs/ROADMAP.md` are changed on both sides). The merged result
  has never been built.

What is in it:

- `native/src/check.rs`: the checker, tsrs 7.1.0 linked into `psychomode.dll`. `ps_check`/`ps_drop` in `lib.rs`, ABI 2 -> 3.
- `Scripts.check`, `Tools.wrong`: an agent's `run` with code and `save` give back type errors instead of doing it. A saved
  script always runs; its errors are warnings in its log.
- `native/mcp`: `psychomode-mcp.exe`, a separate small crate, replaces `psychomode-mcp.mjs`. `Bundled.program` installs it.
- `Args.options(i, names...)`: an unknown option name is a TypeError in the game.
- `docs` tool: `script` input gives a saved script's code. `api.d.ts`: all error names, engine globals, type fixes.
- `THIRD-PARTY.md` has the new crates and their notices.

## Done and verified

"Old base" is my work on `b64bee5` (main's `7a9b9e3` is that commit rebased). It was not committed then; its content
went into `c6545fc`, which adds only main's 11 other commits up to `7913e49`.

| What | How | At |
|---|---|---|
| Checker: positions, imports, folder limits, args types, bundled scripts and dev/tests have no errors | `native/tests/check.rs`, release | `c6545fc` + the limit, before the last edit of that test |
| All autopilot scripts on `7913e49` have no type errors | same test | same |
| 10 s limit: `[`, `{ a: ` and `a => ` nested 20,000 deep are given up, the process lives | same test | same |
| Engine tests, and every engine global is known to the checker | `native/tests/engine.rs`, debug | old base |
| Proxy: tools without the game, calls in parallel, refused token | `native/mcp/tests/proxy.rs` | first version on `9eebe80`; crate not changed since |
| Java tests and the jar (8.2 MB, was 3.8) | `gradlew build` | old base |
| Agent flow through the real exe, 13 cases | my client against the live test game | old base |
| Exe is replaced while an agent holds it open; that agent goes on working | live test game | on `9eebe80` |
| Live suite: proxy, bundled, calls, edges, internals, making, plugin pass | `dev/game.mjs test` | old base |
| Speed: about 20 ms median per check, memory levels at about 24 MB in 300 checks | ignored test `how_fast_it_is`, release | on `9eebe80` |

## Done but not verified

- `8af6cac` as it is: `tests/check.rs` was shortened after its last run (3 nestings instead of 5) and not run again.
- On `7913e49` or later: engine tests, `tests/wire.rs`, proxy tests, Gradle build, Java tests, live suite,
  `dev/tests/autopilot.ts`. I stopped the run that was doing these; it had got no further than compiling.
- A real agent program (Claude Code or the like) with the setup from Copy Agent Setup. Only my own client was used.
- The jar in the user's real `.minecraft`. Antivirus or SmartScreen reactions to the unsigned exe.
- That configurations with the old `.mjs` still work: the file is left in place on purpose, but I did not run it.

## Broken or unfinished

- `things.ts`, "sleeps through the night": `[false, {"time":14076,"dark":true,...}]`, every time. Fails the same on
  untouched `9eebe80` in a copy of the same world. Not from this branch. Guess: `rest()` does not get the bed, or the
  test world does not skip the night. Cause not looked into.
- `ways.ts`, "climbs with blocks and comes back": stays at `y 111` with 8 blocks. On untouched `9eebe80` it failed once
  and passed once. Not from this branch. Cause not looked into.
- In a brand-new test world the first full run had 4 of 6 files fail, mostly "Died: the character died". The second run
  in the same world was fine. I did not look into it; `check.ts` on main has since got a stronger arena setup.
- After the 10 s limit the abandoned check thread keeps a core busy until it ends by itself; one nested case ran for
  minutes. tsrs looks for cancellation only between statements. Only absurd scripts get there.
- `dev/game.mjs test` ignores the answer of `save`, so a test library with a type error is silently not saved.

## Risks in a real world

- **I only tested in single player.** Nothing here was tried on a server or a Realm.
- The checker and proxy send nothing to the server and move nothing. This branch adds no automation.
- **Strict options are the one change that can stop a script halfway.** A player's script with a misspelt or unknown
  option used to run with it ignored; now that call throws, and the character stands where it was. If I left out a name
  the code reads, a correct script fails. I took the lists from the code, and the bundled scripts pass the types.
- Seen while reading, not tested: `UiApi.world()` names the `memory` file after `getCurrentServer().ip`. On a Realm that
  may be empty or change each time, so what the autopilot knows of chests could be lost or mixed between Realms.
- Not to use on the Realm yet, in my view: `materials`, `organise`, `jobs`, `areas` (they move the group's items, and I
  have only type-checked them), and anything with `// @internals`. I can't judge what else looks like cheating there:
  I did not study speeds or packets. Ask the friends first.
- Player start: the check runs beside the game on its own thread. Effect on frame rate not measured.

## How to run and test it

PowerShell. Neither `node` nor `java` is on PATH:

```
$env:JAVA_HOME='C:\Program Files\Eclipse Adoptium\jdk-25.0.5.10002-hotspot'
$env:PATH="$env:PATH;C:\Program Files\nodejs"
cd C:\Users\andres\.local\share\opencode\worktree\f9842c\typecheck
cd native; cargo test --release --locked; cd mcp; cargo test --release --locked; cd ..\..
.\gradlew.bat build --console=plain          # builds the DLL and the exe too
node dev/game.mjs up; node dev/game.mjs test; node dev/game.mjs down
node C:\Users\andres\AppData\Local\Temp\opencode\live.mjs <repo>          # agent flow through the exe; game must be up
node C:\Users\andres\AppData\Local\Temp\opencode\third-party.mjs <repo> --write   # after any change of crates
```

Traps:

- A cold native build took 8 to 14 minutes on the busy machine, a rebuild of our crate 2 to 3. Run it in the background.
- `Args.options(1)` without names still compiles and refuses every option. Each new option must be added at its call
  site and in `api.d.ts`. Use `anyOptions` for free-form ones.
- `cmd /c "gradlew.bat"` is not found in this shell; write `.\gradlew.bat`.
- In Gradle, `from(a, b) { }` takes the block as a third source and ends in a "circular dependency"; use `from([a, b]) { }`.
- `live.mjs` and `third-party.mjs` are only in the temp folder. Copy them into `dev/` if they should stay.

## Decisions and why

- tsrs linked in, not a `tsc.exe`: same errors as Microsoft's `tsc` 7.1.2 on our test script, faster, and no second unsigned exe.
- Versions pinned `=7.1.0`. tsrs pulled the ICU crates down to 2.3.0 and `unicode-id-start` to 1.1.2; engine tests passed.
- If the checker fails or takes too long, the script runs as before. It must never be the reason nothing works.
- Players are warned, agents are refused: a player who presses run wants it to run.
- Only errors of the script itself are told, not those of libraries it imports.
- TS1108 (`return` at the top) is ignored, as the engine allows it.
- The proxy is its own crate, so building it does not compile the engine. It reads `agent.json` on every call.
- The exe in use is renamed to `.old` and deleted at a later start: Windows locks it but lets it be renamed.
- The exe is installed last, so a failure there can't hold back the bundled scripts.

## Lessons

- I left finished, tested work uncommitted for a long time and reported while main moved on three times. Rule: commit to
  your own branch as soon as tests pass, and merge in small steps.
- I re-tested everything after each change of main and never caught up. Rule: agree on a pause of main, merge, test once.
- I read the live failures only after a full run in a new world and then built the old commit to compare, 10 minutes of
  compiling. Rule: record the results of the untouched commit before changing anything.
- I waited in the foreground for builds and hit the 10 minute limit three times. Rule: native builds go to the background.
- A test of nested code had no time limit and hung for minutes. That was a real gap in the design: I had thought of
  crashes, not of slowness. Rule: anything that handles foreign input gets a time limit from the start.
- I printed `*.out` files from the folder my own shell was writing to, and it fed itself up to 40,000 lines. Rule: read
  one named output file.
- I renamed a Gradle variable on a guess and lost a round; reading the diff showed the real cause. Rule: look first.
- I told the user Node was not on this machine's PATH, which could be taken as not installed. Rule: look in Program Files.

## Next steps, in order of value

1. Merge `typecheck` into main, then run everything under "How to run" once on the result, with `autopilot.ts`.
2. Check on that result that every `options(` in `src/main/java/dev/psychomode/api` has names.
3. Try Copy Agent Setup with a real agent program, and the jar in a real `.minecraft`.
4. Look at `UiApi.world()` on a Realm before the autopilot is used there.
5. Find the causes of the two failing live checks.
6. Let `dev/game.mjs test` stop when a `save` is refused.
