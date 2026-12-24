# Working on Psychomode

A Fabric client mod for Minecraft 26.4.1: Java 25 for the game, a Rust engine (`native/`) that runs TypeScript scripts,
and the scripts themselves (`src/main/resources/psychomode/scripts`). `README.md` says what it does, `docs/STATUS.md`
what works, what fails and why, `docs/ROADMAP.md` what comes next, `docs/handoff/` what each unmerged branch holds.

Each rule here comes from something that went wrong. Add one when something new does; delete one that no longer holds.

## Never

Somebody may be playing Minecraft on this computer while you work, also with others on a server.

- **Never touch their game**: `javaw.exe` / `Minecraft.exe`, and `%APPDATA%\.minecraft`, which you may only read. Install
  a jar there only when they ask for it.
- **Never stop processes by name**, and never `gradlew --stop`: that hits their game and other threads. Stop a process by
  its id, after its command line showed that it is yours.
- **Never start a game except with `dev/game.mjs`**. It hides the window, leaves the mouse alone, and sets OpenGL and no
  sound. A visible test game took the mouse from whoever was playing. Never pass `-Dpsychomode.show=true`.
- **Never print or commit tokens**: `agent.json`, `opencode.json`.
- **Never play on a real character** unless its player asks for it in that moment. If they do: break and place only in
  their own base, stay out of the bases of others, never attack players, pets, golems or villagers, no x-ray for ores or
  others' things. When they take the controls, only they give them back.

## Threads

- **One thread, one worktree, one branch, one goal.** Two threads in one checkout changed each other's branch and files
  within minutes. Scratch files go in `%TEMP%\opencode\<branch>\`; tests worth keeping go in `dev/tests`.
- **Only the coordinating thread writes to `main`.** The others push their own branch after every commit and say when it
  is ready. Rebase on `main` at the start and before handing over, not each time it moves.
- **One slice at a time**: one feature, its test, one commit, then the next. 700 lines over Java, Rust, tools and five
  scripts, none of it run, is how `agents-loop` ended up unusable.
- Before a hand-over run the live tests that touch what you changed, at 1x. The full suite is for the coordinating thread:
  once for all that landed together. Five threads with a suite of 25 minutes each kept every test game busy for hours.
- Say which shared files (`act/`, `nav/`, `lib.ts`, `base.ts`, `guard.ts`) you change, so nobody else edits them meanwhile.
- `git add` files by name. Commit what works at once. Say a push is out only after it is.
- A thread tells the coordinating one when a slice is ready: branch, commit, suites passed on that commit, what is not
  verified, shared files changed. Then it ends.
- **Threads are disposable.** The next task goes to a new thread with a brief that holds all it needs. One that got a new
  goal every hour carried the old ones along; what it knows belongs in commits, tests and docs, not in its memory.
- When you stop, write `docs/handoff/<branch>.md`: what is verified and how, what is not, what is broken, what is next.
  No paths of this computer in it. When the branch lands, move what still holds into `docs/STATUS.md` and delete it.

## Commits and branches

- [Conventional Commits](https://www.conventionalcommits.org): `type(scope): subject`, the subject imperative, lower
  case, no full stop, at most 72 characters, saying what changes for the player or the next developer.
- Types: `feat`, `fix`, `perf`, `refactor`, `test`, `docs`, `build`, `chore`. Scopes: `act`, `nav`, `api`, `engine`,
  `check`, `agent`, `internals`, `plugin`, `ui`, `scripts` (bundled scripts), `builder`, `autopilot`, `hall`, `dev`
  (test game and live tests), `render`, `readme`, `roadmap`; none when it is everywhere.
- A body, wrapped at 120, when the why is not obvious, when a commit changes shared code or the native ABI, or for what
  was not verified. Unfinished work keeps its type and starts its body with `WIP:` and what is missing; it never goes to
  `main`.
- Branches: one short lower-case word or two with a hyphen, for the goal (`safety`, `agents-loop`). `main` stays linear:
  rebase, no merge commits.
- Never commit `run/`, `build/`, `target/`, `node_modules/`, `agent.json`, `opencode.json`, logs, worlds or schematics
  of other people. `THIRD-PARTY.md` lists the licence of every crate and library in the jar: update it with them.

## Layout

| | |
|---|---|
| `src/main/java/dev/psychomode` | The mod: `act/` (body, hands, sight, menus), `nav/` (planner, walking), `api/` (what scripts call), `engine/` (the native engine), `jvm/` (internals), `script/`, `agent/` (MCP over HTTP), `ui/`, `mixin/`, `plugin/` (for other mods) |
| `src/main/resources/psychomode` | `api.d.ts`, the bundled scripts and `scripts/index.txt`, which lists them, `agent-tools.json` |
| `src/dev` | Only in test games: hidden window, the test world, a test plugin. Never in the jar |
| `native/` | Rust engine and checker (`ps_*` C ABI); `native/mcp` the agent proxy, its own crate |
| `src/test/java`, `native/tests`, `native/mcp/tests` | Unit tests; `TearHost` and `native/tests/wire.rs` serve Tear |
| `src/test/scripts` | Node tests of the scripts that know nothing of the game, and `game.ts`, a stand-in game for whole jobs |
| `dev/tests` | Live tests, `<name>.ts`, each ending in `ALL OK`; their helpers in `dev/tests/scripts` |
| `dev/tear` | Tear properties of the planner and `Turns` |
| `tools/render` | A command-line renderer for .litematic files, never in the jar. In Blood by the user's choice: "new native parts are Rust" is about the mod |

## Code

- Java: tabs; `final` classes, static holders with a private constructor; plain names of what a thing is (`Body`,
  `Walk`, `Hands`), no `Manager` or `Util`. A `/** */` line on classes and on what is not obvious.
- Rust: four spaces; `//!` on library modules; tests named as sentences (`any_value_comes_back_as_it_was`). Crates that
  the engine's results depend on are pinned with `=`. Code is not run through `cargo fmt`, which would rewrap all of
  `native/`: don't reformat whole files in any language.
- Docs and comments wrap at 120 characters.
- TypeScript: two spaces, single quotes, no semicolons, imports with `.ts`. Scripts begin with `// @name`,
  `// @description` and `// @param <name> <type> <default> <text>`; shared code goes in `lib.ts` or `base.ts`, not copied.
- Comments say why, in short plain sentences. Tests go beside their kind above; what the API does is documented only in
  `api.d.ts`, the rest in `docs/`.

## Stuck?

- **At the second identical failure, stop editing and measure.** Log what the game sees each tick, in a small script, while
  the character still stands there. Three blind fixes of the lectern aim failed; a 40-line probe showed the cause at once.
- **No progress for 60 seconds means stuck.** Count what the job is for (blocks placed), not status text, which keeps
  changing. Threads watched a dead build for 10 minutes, twice.
- **Does it fail on the untouched commit too?** Know that before you hunt for it in your change. Known failures are in
  `docs/STATUS.md`.
- A test that passes alone and fails in the suite needs the steps before it to fail.
- Read the game's own sources before you design around it: villagers walk to a lectern by themselves, and a rail router
  was written and tested before anyone looked.
- What a job has to build, build once by the job's own means. `/setblock` hid a stall that can't be built in survival.
- Measure a job before and after a change with its benchmark in `dev/bench`, change one thing at a time, and add the row to
  `docs/BENCHMARKS.md`. Never tune to one schematic, seed or layout.
- After a change to movement or the builder, run one whole real job. Most of their bugs showed only there.
- Write the whole test output to a file and filter what you show. A filter once hid the names of 13 failed checks.
- When a kind of block changes meaning, list every rule that used the old one.

## Saying what is true

- "Works" needs the test, the commit and the result. Type checks and compiling are not tests, and a status line is not
  progress. "The whole stack works", "working well now" and "every safety test passes" were each wrong within the hour.
- A build that matches its plan can still be useless: check what it is for (does the door open?).
- Say "not verified" for what was not checked: other players, lag and Realms are untested until someone tests them.
- Give the user results, not a story about code and tests. Don't ask what comes next when the roadmap says it; ask only
  for what they alone can give.

## What the user wants from the mod

- **It looks as if a real player had the controls**, in every script, fights too: smooth, fast, no needless turning, walking or
  jumping. The view never snaps, flickers between two targets or sticks to a mob like an aimbot; it speeds up, slows down
  and comes to rest. The same for walking: no stutter, no keys that flip each tick, no stop at every block. A change that
  is quicker or safer but looks like a machine is not done. This is for the looks: no randomness, nothing hidden from servers.
- A goal goes in, a finished job comes out. No micromanaging, and no single-step tools for agents.
- Nothing hardcoded: no schematic, base or coordinate. The mod is infrastructure, the jobs are scripts on top.
- It works for people with nothing installed: no Node, Bun or `tsc`. New native parts are Rust.
- Minecraft's own look for every screen. A movement key gives the player the controls at once.
- Never lose an item, never break what someone built.

## Commands

PowerShell 5.1. Node, Java and Cargo are installed but not on the PATH, so begin each command with:

```powershell
$env:JAVA_HOME='C:\Program Files\Eclipse Adoptium\jdk-25.0.5.10002-hotspot'; $env:Path+=";C:\Program Files\nodejs;$HOME\.cargo\bin"
```

| | |
|---|---|
| `node dev/game.mjs build [tasks]` | Engine, proxy, Java tests, the jar; the log is `run/build.log` |
| `cd native; cargo test --release --locked` | Engine and type checker; the proxy's tests are in `native/mcp` |
| `node --test src/test/scripts/*.test.ts` | Planners and whole jobs, without the game |
| `node dev/game.mjs up`, `test [names]`, `down` | Test game from the sources, and live tests in it; `test speed=4` runs them four times as fast. `test` without names is the whole suite, in up to three games of its own, without `up` |
| `node dev/game.mjs build build devClasses`, then `node dev/game.mjs installed` | The real jar beside copies of the user's mods. For `test` and `down` then set `$env:PSYCHOMODE_RUN='run/installed'` |
| `gradlew tearHost`, then in `dev/tear`: `npm.cmd ci`, `node node_modules\bun\install.js`, `node run.mjs` | Tear properties |

- Order: type check and unit tests, then one live test, then those that touch the change. Look for a fault at `speed=4`,
  prove the repair at 1x.
- A fault that shows late in a long job: `node dev/game.mjs save <name>` shortly before it, then `load` for each try,
  instead of the 19 minutes that a house takes to get there.
- A live test failed? Its world at the first failed check is kept, with the logs, in `run/checkpoints/failed_<test>`: `up`,
  then `load failed_<test>`.
- **In the background**: native builds (8 to 14 minutes cold, 2 to 5 after a change), and the full live suite (29 minutes in one game).
  A command in front is cut off at 10.
- **The computer is shared**: one build and three test games at a time, over all threads, and two while somebody plays.
  `build` and `up` wait for a place and run below normal priority; never build another way beside them. `down` as soon as you stop testing.
  `build first`, `up first` and `test first` go ahead of all who wait: only the coordinating thread uses them.
- In a new worktree, first copy `native/target` and `native/mcp/target` from another one with `robocopy /E`: the first build
  then takes a minute. No edits to sources while a build runs.
- Batch changes to the native interface. Each costs a rebuild and makes older libraries useless.
- Stop at the first step that fails. A failed restart followed by tests against the old game cost more than once.

## Traps

**PowerShell and Windows**
- Native programs that write to stderr look like errors. Redirect inside `cmd /c "… 2>&1"` and read the log and exit code.
- Redirect Gradle to a file, never through a pipe: its daemon keeps the pipe open and the command never ends.
- `.ps1` files are blocked (`npm.cmd`, not `npm`). Commands over 32K characters fail: write files with the write tool.
- `$t` and `$T` are the same variable. JSON arguments to native programs lose their quotes.
- A running `.exe` is locked, but it can be renamed. A game that is closing still locks its world: wait for its process.
- Git may open a login window and hang: set `GIT_TERMINAL_PROMPT=0` and use the `gh` credential helper.
- Take a screenshot in one step and read it in the next, never both at once.
- A scripted edit has to fail unless its text matches exactly once.

**The game**
- 26.4.1 is not obfuscated. Look signatures up with `javap` in `~/.gradle/caches/fabric-loom/26.4.1/minecraft-client.jar`.
- It uses SDL key codes, not GLFW: the left mouse button is 1.
- An open screen blocks the hands. Close it before a test. Scripts that open screens need `// @background`.
- After a menu closes, wait 3 ticks before a command that changes the inventory.
- Mixins run before the mod is ready. Static block states in API classes load the registries too early for unit tests.
- Running water depends on the block below it, so don't cache it by its state alone.
- Before a suite the character has to be alive, healed and without a screen. In a new world, run a failed suite once more.
- Calls from a script to the game are cheap but not free: cache lookups in loops and measure the worst frame, not the mean.

**The engine**
- No timers, `performance` or `globalThis`; `return` at the top level is allowed.
- `Args.options(i)` without names refuses every option. A new option goes at its call and in `api.d.ts`.
- Anything that handles foreign input gets a time limit and a depth limit from the start.
- `gradlew tearHost` before the Tear tests. Plant a bug and demand coverage: a property that never fails proves nothing.

## Decisions that stay

- The game's own inputs only: no made-up packets, no added randomness, nothing that hides from a server.
- One script holds the character; a higher priority interrupts it.
- Jobs keep no list of finished steps: look, plan, one trip, look again. So a stop, a death and a restart are one case.
- `plan.ts`, `layout.ts`, `trades.ts` and `act/Turns` know nothing of the game, so that they can be tested without it.
- A type error stops an agent's script and only warns a player. If the checker fails, the script runs.
- Script internals are off by default. Bundled scripts that the player edited are never overwritten.
- `api.d.ts` is the documentation of the API; a test compares it with the code.
