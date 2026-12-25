# How it works

For whoever changes the mod. What scripts can call is in `api.d.ts`, how the jobs decide in
[AUTOPILOT.md](AUTOPILOT.md), what fails in [STATUS.md](STATUS.md). Java files are named from
`src/main/java/dev/psychomode`, scripts and `api.d.ts` from `src/main/resources/psychomode`.

## Parts and threads

Nearly everything runs on the **client thread**, the one that ticks and draws the game: the scripts' calls, the hands
and legs, the screens. No lock guards any of it. What takes long is elsewhere, and comes back by `Minecraft.execute`:

| Thread | What | Where |
|---|---|---|
| Psychomode planner, 2 | Searches for ways | `nav/Walk.java` |
| Psychomode worker, 2 | `world.find`, `world.survey`, opening and saving schematics, other long calls | `Api.work` in `api/Api.java` |
| Psychomode checker | Type checks of scripts that the player starts; each check has a thread of its own in Rust | `script/Scripts.java`, `native/src/check.rs` |
| Psychomode memory | Writes the memory of the world | `api/Memory.java` |
| Psychomode agent, as many as calls | The server for agents, and the type checks of their code | `agent/Bridge.java`, `agent/Tools.java` |
| One of PsychoScript's | A script that computes for more than 1 ms without a call; its calls still run on the client thread | `native/src/engine.rs` |

The engine is a Rust library in the jar. `engine/Engine.java` loads it and calls it through Java's foreign functions;
`native/src/lib.rs` has the other side, the `ps_*` functions, whose version both sides name (`ABI`, `ps_abi`).

## One call, there and back

`await player.mine(at)`:

1. The script calls a host function that `native/src/engine.rs` made from the table of `Api.table()`. It writes the
   arguments as bytes (`native/src/wire.rs`, `engine/Wire.java`) and calls Java.
2. `Engine.onCall` → `Scripts.call` → `Api.call` → the function registered as `player.mine` in `api/PlayerApi.java`,
   which reads its arguments with `api/Args.java`.
3. A function registered with `now` answers at once. One registered with `later` may return `Engine.PENDING`: here
   `Body.start` keeps a `Hands.Mine`, and the script waits.
4. In each tick the action works on (below). When it ends, `Engine.resolve` hands over its value or its `ScriptError`.
5. The script goes on the next time that scripts have their turn, mostly at the end of the same tick.

`on`, `next`, `until`, `every`, `sleep`, `withBody` and `region` are JavaScript, in `native/src/prelude.js`. `java` is
in `native/src/java.js`, `api/Internals.java` and `jvm/`. Events go the other way: `Events.emit` in `api/Events.java`
asks the engine whether anyone listens and only then builds the value.

## A tick and a frame

`Psychomode.java` has all of it.

- **Before the game's tick** (`beforeTick`): the keys of the mod, taking over, then `Body.tick`: each action presses the
  keys it wants. The game then reads them as if a finger were on them, and does and sends the rest itself.
- **After it** (`afterTick`): the memory, questions whose time is over, events, what waits for the server, and then the
  scripts, for 4 ms at most, all together.
- **In each frame** (`frame`, called where the mouse turns the player, `mixin/MouseHandlerMixin.java`): the scripts, for
  1 ms at most, then the view, then marks in the world.

An error in the mod itself is caught by `Safely.java`; when it was in what moves the character, all scripts are stopped.

## Who has the character

`act/Turns.java` decides, and knows nothing of the game. A script has the character while an action of it runs, or from
`body.take` to `body.free`. A higher priority interrupts: the other script stands still and goes on afterwards. Scripts
that wait for each other by `scripts.call` have it together. An action uses hands, legs or head (`act/Action.java`); a
new one that needs the same ends the old one with `Replaced`.

**The player takes it** with a movement key: `mixin/KeyMappingMixin.java` keeps the player's finger and the script's
apart, so `Keys.playerMoves` sees theirs only. `Scripts.takeOver` pauses every script but those in the background, and
`Body.pause` lets go of keys and view at once. `H`, `/psycho resume` or starting a script gives it back. Scripts and
agents can't.

Between actions `Body` still sneaks at edges and swims up for air, as long as the player presses nothing. When going
straight up is not enough, `act/Surface.java` takes the character from whatever runs while there is still air for the
way, swims to the nearest water with air above it, and gives it back with full lungs.

## What it does

- **View.** An action says what to look at with `Camera.aim` and a priority; `act/Camera.java` turns there in each
  frame, at the speed that `act/Wrist.java` gives. `act/Sight.java` picks the point on a block or on what is hit, and
  tells what the crosshair is on; `Walk` picks its own along the way, and `Hands.Look` goes to the eyes. The highest
  priority has the view: the walk 1, `Look` 5, the hands 10.
- **Walking.** `nav/Walk.java` makes a goal (`nav/Goals.java`) and has `nav/Planner.java` search, on cells of the world
  that `nav/LevelTerrain.java` sorts into kinds. Then it follows the steps with the keys, digs, places and opens doors
  on the way, and searches again when it is off the way or stuck, up to 5 times.
- **Mining.** `Hands.Mine` in `act/Hands.java` takes the tool, looks, and holds the attack button once the crosshair is
  on the block. It ends when the client shows the block gone; the server may still put it back. What it drops comes
  later. It fails with `NoTool`, `Unreachable` when the crosshair does not get there, `Unsafe` when the block holds the
  player up over a fall of more than 3, or `Timeout` after a minute.
- **Placing.** `act/Build.java` chooses the next block, `act/Placing.java` the click that makes it come out as asked.
- **Menus.** `Hands.Interact` clicks and waits. `Body.watchMenu` keeps apart whose menu opened: a script's own is closed
  when the hands are needed, the player's never. Moving, trading and crafting are in `act/Menus.java`.
- **A late server.** `act/Server.java` tells late from refused, by the numbers that the server confirms for blocks and
  by its clock for all else. `world.settled()` and crafting wait by it.

## Scripts

`script/Scripts.java` finds, starts and stops them, `script/ScriptFile.java` reads the comment at their top,
`script/Run.java` is one that runs. At each start `Bundled.java` writes those of `scripts/index.txt` into the game's
folder, but none that the player has edited or deleted, which it knows by hashes in the settings.

The checker is the TypeScript compiler tsrs, a part of the engine. A player's script starts at once and gets its errors
in the log; an agent's code is checked first and not run with errors. A check that takes over 10 s is given up, and the
code runs; only the game's log says so. `script/Checked.java` keeps what was said of the same code.

Other mods add functions through `plugin/`, which `api/Plugins.java` puts beside the mod's own.

## Agents

An agent starts `psychomode-mcp` (`native/mcp`) and speaks MCP with it over standard input and output. That program
passes each call over HTTP to `agent/Bridge.java`, with the address and token of `agent.json`, and has its list of tools
from `agent-tools.json`, so it answers without a game too. `agent/Tools.java` does the work, on the client thread by way
of `Soon.java`, also between two frames. A call that waits ends with the script or with news (`agent/Waits.java`): a
question, a death, the controls. `agent/Questions.java` has what scripts asked, `agent/Wake.java` the events that start
an agent.

## On the disk

All in the game's folder: `config/psychomode.json` has the settings (`Config.java`), and `psychomode/` the rest.

| | |
|---|---|
| `scripts/` | All scripts, with `api.d.ts` and `tsconfig.json`, which are written anew at each start |
| `store/` | What each script keeps for itself, `store` |
| `memory/` | One file for each world: areas, places, chests, failures, `memory` |
| `native/` | The engine, under its hash, so that a running game holds no update back |
| `agent.json`, `agent-tools.json`, `psychomode-mcp` | For agents |

Schematics are read from and saved to `schematics/`, the folder of Litematica. [The file: .litematic](LITEMATIC.md) has
the format, for programs in other languages too.

## The test game

`dev/game.mjs` builds, starts, asks and stops it, by the same way as agents. `src/dev` hides the window, opens the test
world and adds `/dev` commands and `psychomodeDev` for tests; none of it is in the jar. A live test is a script in
`dev/tests` that ends with `ALL OK`; those in `dev/tests/server` need `test delay=<ms> server/<name>`.
`src/test/scripts/game.ts` is a stand-in for the game in which whole jobs run under Node: it knows no ways and no view.

## To change something

A benchmark runs with `node dev/game.mjs run dev/bench/<name>.ts <seconds>`; its first lines say what it needs. Unit
tests in Java are in `src/test/java/dev/psychomode`; live tests are the names for `node dev/game.mjs test`.

| To change | Begin in | Test with |
|---|---|---|
| How the view turns | `act/Wrist.java` for the speed, `act/Camera.java`; `act/Sight.java`, `nav/Walk.java` for the point | `WristTest`; `takeover`, `edges`, `disturbed`; before and after with `dev/bench/motion.ts` |
| Which ways are found | `nav/Planner.java`, `nav/LevelTerrain.java`, `nav/Goals.java` | `PlannerTest`, `dev/tear` planner; `ways`, `edges`; one whole job |
| How it walks them | `nav/Walk.java` | `ways`, `edges`, `takeover`, `server/danger`; `dev/bench/motion.ts`; one whole job |
| Mining, using, hitting | `act/Hands.java` | `edges`, `disturbed`, `bundled`, `gather` |
| Placing, the builder | `act/Build.java`, `act/Placing.java`, `scripts/schematic.ts` | `edges`, `builder`; `dev/bench/schematic.ts` |
| Menus, crafting | `act/Menus.java`, `act/Body.java`, `act/CraftPlan.java` | `CraftPlanTest`, `RealRecipesTest`; `menus`, `late`, `making`, `disturbed`, `storing`, `things`, `server/menus`, `server/items` |
| Waiting for the server | `act/Server.java`, `settled` in `api/WorldApi.java` | `ServerTest`; `late`, `left` |
| Picking up, gathering: `pickUp`, `gather` | `scripts/lib.ts` | Node tests; `left`, `gather`, `bundled`, `making`; also `keeper`, `autopilot` and `builder`, whose jobs use `pickUp`, and `smelting`, `furnaces` when `station` changed |
| Who has the character | `act/Turns.java`, `act/Body.java`, `act/Keys.java` | `dev/tear` turns; `takeover`, `calls`, `disturbed` |
| A function for scripts | Its file in `api/`, and `api.d.ts` | `ScriptTest`, which compares the two; `names`, and the live test that has its like |
| `until`, `on` and the like, the engine | `native/src/prelude.js`, `native/src/engine.rs` | `native/tests`, `EngineTest`; `calls` |
| Type checks | `native/src/check.rs`, `script/Checked.java` | `native/tests/check.rs`, `CheckedTest`, `EngineTest` |
| Tools for agents | `agent/Tools.java`, `agent-tools.json`; `native/mcp` | `WaitsTest`, `ReportTest`, `WakeTest`, `native/mcp/tests`; `asks`, `dev/agent.mjs`, `dev/wake.mjs` |
| Memory, places, chests | `api/Memory.java`, `api/Places.java`, `api/Chests.java` | `MemoryTest`, `PlacesTest`, `ChestsTest`; `places`, `chests`, `dev/memory.mjs` |
| What a survey sees and draws | `api/Nature.java` for what is natural, `api/Survey.java`, `api/SurveyMap.java`; they know nothing of the game, `api/SurveyApi.java` does | `SurveyTest`; `survey`; `dev/bench/survey.ts` |
| Schematic files | `api/Litematic.java` for the format, with `docs/LITEMATIC.md`; `api/SaveApi.java`, `api/SchematicApi.java`; `api/ByHand.java` for what was seen in chests | `LitematicTest`; `saving`, also in the `installed` game, where Litematica reads the file; `chests`, `builder` |
| The guard | `scripts/guard.ts`, `scripts/footing.ts` | Node tests; `bundled`, `disturbed`, `server/guard` |
| Jobs | `scripts/base.ts`, then the script of the job | Node tests; `autopilot`, `sorting`, `storing`, `keeper` |
| Screens | `ui/` | `panel`, and look at them with `node dev/game.mjs shot <file.png>` |
| Updates, settings | `Bundled.java`, `Config.java` | `ConfigTest`; `dev/update.mjs` |
