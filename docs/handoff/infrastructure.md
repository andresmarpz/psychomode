# Handoff: infrastructure (the mod itself)

Written 2026-12-23, about 06:20. "I" is the thread that worked on `main` in this folder.

## Goal

In the user's words: "Infrastructure first. We should polish the mod itself deeply and ensure it brings up all the required helpers, actions, etc. And that it's extensible on top of that, or that there's execute() which taps into minecraft internals, in case custom tools need to be built. [...] keep hillclimbing the mod itself there until it's really polished, clean and we do verification with github.com/anomalyco/tear etc." And: "Ensure you're not hardcoding this schematic particularly".
End goal: a distributable jar, tested in a debug single-player world, then loaded into the user's real Minecraft. I followed `docs/ROADMAP.md`: 2 Complete, 3 Right, 4 Agents in the loop, 5 Verified, 6 Polished.

## Where it is

- Directory `C:\Users\andres\Documents\psychomode`, checked out on `agents-loop`, as asked. Switch it back to `main` to build.
- `main` = `origin/main` = `066d786`. This is my last finished state. **Build from this, not from `agents-loop`.**
- `agents-loop` = `7fe63d5`, pushed, one WIP commit on top of `066d786`, 31 files, all mine.
- `docs/handoff/marrow.md` appeared while I worked and is another thread's. I did not commit it. Nothing is stashed.
- `build/libs/psychomode-1.0.0+26.4.1.jar` here is from 03:29, older than most of the work. **Do not ship it**; build a new one.
- Processes: my test game was already down, and I have no subagents, automations or background commands. Gradle daemon 3340 served my builds, but was running a build of `Default Project\psychomode` when I checked, so I left it.

## Done and verified

"Live" means `node dev/game.mjs test` in the hidden single-player test game. Nothing was ever tested on a server or a Realm.

- Extensibility (plugins, `java` internals, `scripts.call`), helpers in `lib.ts` (make, smelt, chests, clear, rest, fish, ride, fly), containers, signs, books, hud, events: live suites `internals`, `plugin`, `calls`, `things`, `making`, on the merged tree of `7913e49`. `making` and `things` were not run again after `066d786`, which changed the planner and who holds the character.
- Bundled wall, floor, gather, guard, librarian, highlights, `/psycho` commands, autostart: live suite `bundled`, passed on the tree that became `066d786`. Guard: 18 of 18 test fights survived, against the mobs in my tests only.
- Walking, digging, edges, calls: live suites `ways`, `edges`, `calls`, passed on the tree that became `066d786`. After that run I only lowered a coverage limit in a test and edited the roadmap.
- Node proxy for agents: live, by `game.mjs proxy`, on the tree of `7913e49`. Not tried from Code Mode in OpenCode.
- Wire format in Rust: Tear, `native/tests/wire.rs`; it caught a planted bug. `7913e49`.
- Planner: Tear property "every way can be walked", 60,000 random small worlds passed; removing its own-changes view was caught. Raising the fall limit to 4 was planted too, but I did not see that result. It found a real bug: ways ignored what they dig and place themselves. `066d786`.
- Who holds the character: Tear model, 6,000 runs of up to 25 steps passed. It found a script waiting forever for a turn it already had. `066d786`.
- `gradlew test` passed at `066d786`; `cargo test --release` passed at `7913e49`, and native code did not change until the WIP.

## Done but not verified (`agents-loop`)

Java compiles and the scripts type-check. **Nothing else was run**: no unit test, no native build, no game.

- `agent.ask` / `agent.tell` for scripts; tools `answer` and `send`; `status` and `run` return early on news (asks, tells, died, controls, ended).
- `structuredContent` and `outputSchema` for `run`, `status`, `answer`, `send`. A failed script is no longer `isError`, on purpose.
- `retarget` for gather, guard and wall, with checked options; `player.halt()`.
- History of the last 20 runs per script (`psychomode/runs/`, `scripts.history`, `status` with `history`).
- What is in chests moved from lib's `store` to the shared `memory`, in the format `base.ts` had. This edits `base.ts` and `organise.ts` of the autopilot thread. `memory` is now written at most once a second and when leaving the world, no longer at each `set`.

## Broken or unfinished

- `agents-loop`: the ABI of the native library went from 2 to 3. The DLL on disk (05:49) is ABI 2 and would be refused; Gradle's `cargoBuild` has to rebuild it (4 to 5 minutes).
- `agents-loop`: no live tests, no Tear model for `Questions`, the proxy test's list of tools lacks the new ones, and the roadmap still lists all of section 4.
- Events that wake an agent: nothing written. Found out: this is MCP's Events extension (`io.modelcontextprotocol/events`, protocol 2026-07-28, needs `server/discover`; over stdio `events/stream` with `notifications/events/*`). OpenCode has `list_mcp_events` and event triggers. The Node proxy looks like the place for it.
- The jar contains only `psychomode.dll` for Windows x64. On Linux and macOS scripts can't run.
- Left of the roadmap's section 3: several different builds of 1000 and more blocks. Not done by me; ask the builder thread.
- Section 6 not begun: tick and frame cost, the user's other mods, clean setup, CI, README.
- I know of no open crash on `main`. That is not proof that there is none.

## Risks in a real world

Never tested: a remote server, latency, lag, other players, claims, anti-cheat, the user's other mods.

- **gather breaks any matching block in range**: `*_log` within 48 blocks includes a house or bridge made of logs. It knows no owner, and `areas` do not limit it. Do not use it near builds, a friend's above all.
- **organise, materials** move real items between chests, shared ones too. They were made to lose nothing, but by the autopilot thread; I did not verify that. Ask it first.
- **schematic** mines what is "wrong" or "extra" inside the placement. A wrong placement next to a build can take that apart.
- **librarian** breaks and places the lectern again and again. **wall** climbs on scaffolding and removes it.
- **goTo with `dig: true`** digs through anything. Agents can write such scripts, so watch what they run.
- **guard** runs in the background, interrupts other scripts and attacks hostile mobs. PvP was not tested. It may lose against what my tests did not have.
- Death: items stay where the character died, as always. With latency, falls and lava margins are not verified.
- Cheating or spam: actions press the game's own inputs and send no made-up packets, but scripts turn, click and place steadily (8 blocks a second by default, up to 20) and move items in menus fast. A server may see that as automation. Get the friends' consent on the Realm. Nothing in the mod tries to hide, and nothing should.
- Chat: `player.chat` and `player.command` have no limit of their own.
- Internals can do all a mod can. Keep them off (the default).
- Not yet on the Realm: gather near builds, organise, materials, schematic, librarian, anything with internals, autostart. Begin with walking and a small wall, in a copy of the world in single-player first.
- Stop at once: any movement key takes the controls, H gives them back, J opens the panel. Background scripts such as guard go on meanwhile, but don't move the character; stop them in the panel.

## How to run and test it

In PowerShell, in the folder:

    $env:JAVA_HOME="C:\Program Files\Eclipse Adoptium\jdk-25.0.5.10002-hotspot"; $env:Path+=";C:\Program Files\nodejs"
    cmd /c ".\gradlew.bat test --console=plain > run\build.log 2>&1"
    cd native; & $env:USERPROFILE\.cargo\bin\cargo.exe test --release
    node dev/game.mjs up      # 55 to 210 s; then: test [names], status, stop, shot, down
    cmd /c "npx --yes -p typescript@5 tsc -p src\main\resources\psychomode\tsconfig.json 2>&1"
    cmd /c ".\gradlew.bat tearHost --console=plain"; cd dev\tear; npm ci; node node_modules\bun\install.js; node run.mjs

- The full live suite takes about 11 minutes, longer than a foreground command may: run it in the background.
- `game.mjs test` copies the bundled scripts into the game; Java changes need `up` again. `up` resets scripts and settings in `run/`.
- Never start a game without `src/dev/.../MouseMixin.java` and `WindowMixin.java`: it would take the user's mouse. Never pass `-Dpsychomode.show=true`. `game.mjs down` stops only this folder's game.
- PowerShell 5.1 blocks .ps1 files and fails on commands over about 32K characters.
- `run/psychomode/agent.json` has a token; don't print it.

## Decisions and why

- Vanilla inputs, no packets, no randomness, nothing against anti-cheat: it plays like a player and does not hide.
- One script holds the character; higher priority interrupts. `Turns` has no Minecraft classes so that Tear can test it; same for `Questions`.
- Only the player's own start takes the controls back from them; scripts and agents never do.
- The planner sees the world with what its own way digs and places (`Planner.View`). Without it, ways lead into blocks it placed itself.
- Digging down through a floor only when the drop is at most 3, or into water.
- Values nested over 256 levels are refused, or the native stack overflows and ends the game.
- `api.d.ts` is the only documentation; a test compares it with the functions.
- Ores and others' things are never found through walls. Edited bundled scripts are not overwritten.
- `agent.ask` needs both `seconds` and `otherwise`, so no script stands around because nobody listens.

## Lessons

- I wrote about 700 lines for `agents-loop` across Java, Rust, tools, docs and five scripts before running anything, and was stopped there. Rule: one vertical slice at a time, live-tested and committed, before the next.
- I changed the native ABI for a small convenience (how many listen). Rule: batch native changes; each costs a rebuild of 4 to 5 minutes and makes older DLLs useless.
- Tear found two real bugs that all live tests had passed over. Rule: take logic out of Minecraft classes and test it by properties early.
- My first planner property used fully random blocks, and its counterexample could not be read. Rule: generate boxes and floors, demand coverage, and plant a bug.
- `git add -A` staged another thread's handoff file; I noticed before the commit. Rule: with several threads, add files by name.
- Searching OpenCode's tools by namespace printed a huge output. Rule: print names first, then one signature.
- Several threads built at the same time and shared Gradle daemons, so none could be stopped safely. Rule: one owner per folder, and don't assume a daemon is yours.
- Commands sent in the tick a menu closes lose inventory changes on the client. Rule: wait 3 ticks, as `arena()` does.

## Next steps, in order of value

1. Build from `main` (`066d786`), run the full live suite on exactly that commit, and test the jar outside Gradle.
2. Try it with the user's mods in single-player, then on a server with latency, before the Realm.
3. Keep gather away from builds: respect `areas`, or ask before it breaks blocks near what looks built.
4. Finish `agents-loop`: rebuild native, run the unit and Tear tests, all live suites (`making`, `bundled`, `autopilot` above all), then write tests for ask, answer, send and retarget.
5. Events that wake an agent, in the proxy.
6. Section 6 of the roadmap: cost per tick and frame, CI, README, libraries for Linux and macOS.
