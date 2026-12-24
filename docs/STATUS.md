# Status

What `main` can do and how that was shown, what fails, what nobody has tried, and why some things are as they are. What
comes next is in [ROADMAP.md](ROADMAP.md), how it is built in [HOW-IT-WORKS.md](HOW-IT-WORKS.md). Update this page when
a branch lands.

## What works

"Live" are the tests that `node dev/game.mjs test` runs in the hidden single-player test game. The full suite last ran
on `2cd5e0d`, on 24 December 2026: 25 of 26 passed, and `gather` failed at the stone under water, see the known
failures. `disturbed` passed when it ran again; the first time the server stood still. After it only a door in the walk
and the builder's last words changed: `ways`, `edges`, `builder` and `storing` passed on `a85d99e`.

| Part | Shown by |
|---|---|
| Panel, settings, overlay, commands, keys that clash, also with MaLiLib's | Live `panel`, `bundled` |
| Taking over and giving back, walking, digging, edges | Live `takeover`, `ways`, `edges` |
| The view turns as a hand does: no jumps in the walk and the wall, 720 degrees a second at most at the usual camera speed of 24 | `dev/bench/motion.ts`, 3 runs each; [the numbers](BENCHMARKS.md#how-it-moves) |
| Guard, gather, wall, librarian roller | Live `bundled`, `gather`, `disturbed`. The guard won 18 of 18 test fights. Gather that gets nothing fails and says why |
| Crafting, smelting, menus, signs, books | Live `making`, `smelting`, `furnaces`, `menus`, `things`. Crafting goes on when a table opens a second time: `late` |
| Nothing left behind with a late server: `world.settled()`, `pickUp` | Live `left`, `late`; unit tests |
| Misspelt names of blocks and items are errors that say what was meant | Live `names` |
| Internals, plugins, `scripts.call` | Live `internals`, `plugin`, `calls` |
| Materials, organise chests, areas, find, jobs | Live `autopilot`, `storing`, `sorting`; hundreds of invented bases in the node tests |
| Keeper | Live `keeper`: wishes, a field, furnaces, a stop on the way, new wishes, on a small test base |
| Schematic builder, an example and not finished | Live `builder`: a hut of 174 blocks. A house of 1085 blocks got every block twice at 4x, but left 35 and 63 of its scaffolding; since that was repaired only its end was built again, from a checkpoint, with nothing left over. Towers come down whole, also from below. An iron farm with water and lava got to 147 of 149 at best |
| `agent.ask`, `agent.tell`, `answer`, `send` | Live `asks`; `dev/agent.mjs` plays the agent. A real model with only the tools answered a question, gave a running `gather` another block, and once did both in one job and built a wall of 24 blocks, in 111 s |
| An agent's calls are answered within some hundredths of a second | `dev/bench/agent.mjs`; [the numbers](BENCHMARKS.md#how-fast-an-agent-controls-the-game) |
| Events that wake an agent | `dev/wake.mjs` with OpenCode 2.6.7 and a stand-in for the model: a question, a death, a failed, a stuck and a finished script each started one session |
| Type checks, the program for agents, results as data | Rust and Java unit tests; it worked in OpenCode, from Code Mode |
| Memory of a world, places, chests seen, what failed where | Unit tests; live `places`, `chests`; `dev/memory.mjs`: a damaged file, another world of the same name, closing at once |
| An error in the mod itself stops all scripts and lets go of the keys | `dev/broken.mjs` |
| An update keeps the player's scripts, settings, areas and token | `dev/update.mjs` |
| Reading an area: `world.survey`, its text map, columns, villagers, what is not loaded | Live `survey`; unit tests on an invented land. A real area of 103 x 123 columns, once: heights and beds were those of a scan of its own |
| Saving an area: `schematic.save`, and `schematic.open` without a place, by [the format](LITEMATIC.md) | Live `saving`; unit tests with random areas. Beside the user's mods Litematica 0.30.2 read every block with its properties, the block entities and the entities, and placed it where it stood |
| Pictures of `.litematic` files, by a program of its own that is not in the jar | `blood test` in `tools/render`, 93 tests; samples by eye. [What was tried and what wasn't](../tools/render/README.md#what-was-tried-and-what-wasnt) |
| Wire format, planner, who holds the character | `dev/tear` and `native/tests/wire.rs`; each caught a planted bug, and two real ones |
| The real jar beside 16 other mods | `calls`, `takeover`, `storing` on `3dba06a` |
| The real jar with only Fabric API, in a new world | [The first ten minutes](FIRST-STEPS.md), step by step (`f998be2`, and what landed as `6e03169`), all screens at three sizes (`bf5dc92`) |
| Linux, macOS on both processors, Windows | On GitHub, without the game: the native tests, and one jar that ran a script, checked types and started the program for agents (`a4db99c`) |

**With delay**, on a server of our own (`node dev/game.mjs test delay=150 server/<name>`): menus at 0 to 300 ms;
bridging, stopping and taking over high up at 150 and 300 ms, once each. `take` and `put` counted right 60 of 60 times
at 0, 300 and 700 ms while a second player, made by the test tools, used the same chest.

**What it costs** the game's own thread (`dev/bench/cost.mjs`, on what landed as `4277cd2`, the real jar beside 15
mods): idle 1.2 ms a second, walking 2.1 to 3.4, the worst single call 1.2 ms. In an earlier run one call took 24 ms
while walking. A long search for a way costs about 3 ms a second, as it has a thread of its own.

A survey of 100 x 120 columns took 20 to 55 ms on the worker, at worst 916, on a flat world with nothing built and a
busy computer; its cost to the picture was lost in the noise (`dev/bench/survey.ts`). Saving 100 x 100 x 384 blocks took
0.6 s with no frame above 61 ms, 58 without, once.

## Not verified

- A Realm, other people near, protected areas, anti-cheat. PvP.
- Playing on Linux or macOS. A jar built on one computer has only that system's parts.
- The jar in a real `.minecraft`, started by the launcher, with a real agent program. Antivirus reactions to the
  unsigned `psychomode-mcp`.
- A real model that handles an event: the one time one was woken, it met its provider's limit.
- The Keeper over hours, or any job on a real base. A large build whole at 1x.
- The view's turning with delay. Agents' calls while the window is really minimised, with vsync, or with a mod that
  changes the frame limiter, such as Sodium.
- Menus that a server makes itself, taken for a chest. A world in the local network, and a server that the game has no
  entry for: how their memory is kept.
- The screens in other languages and by keyboard, but for the panel once. Edit File with a code editor or off Windows.
  What Open Folder and Copy Agent Setup do in Windows itself, which test games keep away from.
- `goTo` with `avoid` has no test of its own.
- `world.survey` and `schematic.save` in the Nether and the End, with blocks of other mods, on a server; a survey of a
  large base with thousands of built blocks; whether a model reads the map well. `from` and `to` of a turned placement
  were right in all four rotations by hand, but no test has them, nor one that is mirrored or of several parts.
- Leashes and riders in a saved file, pasting one into a world with Litematica, and its verifier. `structure_void` in a
  file, and `schematic.open` refusing one from another dimension: read from the code, not tried.
- An error in the engine, or in stopping the scripts, on top of an error in the mod.

## Known failures

**In play**

- **Builder**: when blocks are missing at the end, its log says which and why. In the hut one log costs it two `NoPath`,
  7 to 15 s, before it is placed.
- Builder: `NoPath` within 2 ticks near running water, then it goes on. 70 to 100 s for each trip for water, and every
  climb builds a new pillar of 25 to 30 blocks. It closes a roof over its own scaffolding, then breaks in to fetch it.
- **`player.mine` gives success for a block that the server then puts back**: it goes by what the client shows. Wait for
  `world.settled()` and look again.
- **Under water** the server often puts a mined block back and breaks it some 100 ticks later. `pickUp` doesn't wait for
  that, as the air runs out, so things stay behind. `gather`, "comes up for air when the stone is under water", fails
  about every second time on a busy computer: no way there, or drowned.
- **Keeper and other jobs**: what the player picks up while a job carries things of its own may be put away with them.
  Keeper once lost 1 of 72 farmland, on a field with a ditch.
- On Fabric, a sprint-jump over a one-wide gap turns the view about 180 degrees and back: `Walk.java` goes back to the
  block it flew past. Seen in the game on 24 December 2026, while its walks were recorded for the port. `pm_walk` on
  Marrow does not do it; the Java file is unchanged.
- On Fabric, three things look unlike a player, all seen in a recording of `player.goTo` on 24 December 2026. On a
  ladder the view drops straight down and swings half round, and comes back only at the top. A gap one wide and one deep
  is not jumped: the character walks into it and jumps out. After a jump at the top of stairs it brakes in the air,
  turns round, walks back half a block and turns again. `Walk.java` is unchanged.
- With a server 2500 ms away no menu opens for a script (0 of 24, `NoMenu`), at 1500 ms 23 of 24 do. Cause not known.
- A tap of the player's use button within one tick, while a script's click is still being answered, may be missed: the
  menu they opened is then closed as the script's. Read from the code, not tried.
- `gather` once left 1 of 9 logs: the last drop lay on the last log, and the character stood at the edge of it.
- Fights: the view nods between the body and the eyes of a monster, and swings between two that are equally near.

- **`schematic.open` is slow on large files**: 14.9 s for 100 x 100 x 384 blocks, with one frame of 244 ms.
- `world.survey` takes terracotta in the colours of the badlands for land, and all built things that touch for one: a
  wall round a base makes one box of whatever touches it.

**For agents**

- A type check is given up after 10 s, and the code runs unchecked. The agent isn't told, only the game's log. It
  happened three times on a full computer. The check goes on until it ends by itself and keeps a core busy.
- Code run without a `name` replaces the last code without one, so an agent that forgets it stops its own long job.
- An `ui.ask` that waits for the player holds back new orders; they take effect once the player answers.
- Events need MCP's protocol 2026-07-28. An OpenCode set to `"protocol": "legacy"` has the tools and no events. After
  OpenCode was killed, its automations begin again after about a minute; after an update it may show the old tools for
  one session.
- "Stuck" is no change for 5 minutes in how far a script says it is, so one that never says it is never stuck.

**Tests that fail now and then**

| Test | What | Known |
|---|---|---|
| `gather` | the stone under water | see above |
| `edges` | "does not lean out through a closed door" | 2 of 2 right after `ways` in the same game, never otherwise |
| `edges` | the first leaps, `NoPath` | once, right after a farm had stood in the same world |
| `keeper` | "rests, and fills up again" | 3 of 4 before `2cd5e0d`, which repairs the cause that was found |
| `things` | boat, fishing, elytra; once "enchants it" | they wait fixed ticks for the server |
| `bundled` | "a wall": 20 of 32 blocks | once at 1x, whole in 23 tries at 4x; it stopped while building |
| `bundled` | "backs off and eats when hurt" | once at 1x: dead before `guard` began |
| `making` | "does not craft" a furnace or sticks | twice, before crafting asked again; what opened a table twice there is not known |
| `takeover` | "H gives the controls back, and it goes on" | up to 4 s until a new way is found on a busy computer; the test waits 10 s now |

A test that fails while the server stood still is no result: `test` says so. In a brand-new world the first full run can
fail with deaths. At `speed=4` the builder may get less far, as the search has limits in real time. Killing the test
game loses its world since the last autosave.

## With other people's builds around

- `gather` takes all in `gather` areas and nothing in other areas. Elsewhere it leaves blocks with something built
  within 4 blocks, and asks once when there are no others. A build of plain logs, earth or stone only looks like nature
  to it, and a village like a build. With `dig` it goes through earth and rock, also under a build or in a marked area,
  but does not dig its way at all with a `keep out` area in range.
- `gather` mines into rock from one spot, where some stones end up in holes too narrow to enter. It tries each once,
  moves on after two rounds without a gain, and leaves holes and stones behind.
- No bundled script opens a chest outside of the `storage` areas; without one, `fetch`, `stash` and `survey` of `lib.ts`
  fail with `NoArea`. A script can still open any chest itself. `smelt` and `make` use furnaces and tables nearby,
  whoever's they are, but none in `keep out` areas.
- `schematic` asks before it digs, never digs what holds things, and takes from chests of `storage` areas only when
  `chests` is set (0 by default). It can still fall or drown, scoops water sources within 48 to 64 blocks, a friend's
  pond too, and leaves its scaffolding when stopped and its supports on purpose. When it ends with blocks missing or
  scaffolding standing, it says so and gives both in its result. It may take out a block it has set to get at its
  scaffolding, and sets it again. It can't build what the game never places so, such as two doors with their hinges in
  the middle. In cold biomes it melts ice to fill its buckets, and gives up water that keeps freezing.
- `goTo` with `place` puts dirt or cobblestone wherever the way needs it; with `dig: true` it digs through anything.
  Agents can write such scripts.
- `take` and `put` count what really moved when somebody else is at the chest: with another player within 10 blocks each
  call waits 2 to 3 s for the server, so 9 stacks may take over 20 s.
- `organise`, `materials` and `keeper` use every chest in a `storage` area, and `keeper` empties every furnace there,
  whoever's it is. `materials` digs away layers in a `gather` area and puts up furnaces and tables for a while. Mark
  areas tightly and use `keep out`.
- `librarian` breaks lecterns; an untraded librarian loses its offers. With another free workplace near, such as a
  barrel, he claims that meanwhile and comes back only after 1200 ticks, so each roll can take a minute.
- After a death the items lie where it died; jobs go back for them up to 3 times.

## On a server

- All scripts together may send 5 chat messages at once, then one every 3 seconds, and as many commands; a single-player
  world that is not open to others has no limit. The game's server throws out at 10 at once or more than one a second.
  Scripts with internals can go around it.
- Agents are on by default: the server listens on 127.0.0.1 from port 25599 and wants the token in `agent.json`. Any
  program that can read that file can play the character.
- What is known of a world, with the marked areas, is kept by its folder and seed, by the Realm's id and which of its
  worlds is open, or by the server's address. Worlds behind one address share it, unless their dimensions have other
  names. A world made anew with the same folder and seed also gets what was there before.
- Its file holds 250,000 letters, about 900 chests. Writing a full one costs the game's thread 0.4 ms, at worst 2.6;
  `memory.get()` for all of it takes 9 ms, at worst 30, so in a loop ask for single keys (`dev/bench/memory.ts`).
- Places and the player's areas share their names: `places.set` refuses the name of an area. The script Areas does not
  look the other way yet; then `places.get` gives the place. There are 200 places at most in a world.
- A chest that the player opens by hand is noted when they close it, anybody's, but in areas to keep out of.
- Scripts can be saved in any usual encoding, but a file that another one imports has to be UTF-8: the engine reads it
  itself. The error names the file.
- An older jar does not find a memory that this one has used, and says nothing: the marked areas are missing there. To
  bring it back, close the game and look in `psychomode/memory`: `<name>.moved` holds the name of the file that has it
  now. Rename that file to `<name>.json`, after moving away what the older jar has written there.
- Text from other players (chat, signs, item names, books) reaches agents. That it stays data and never becomes an order
  is a convention for scripts and models, not something the mod enforces.
- Scripts press the game's own inputs, but turn, click and place steadily (`placesPerSecond`, 8 by default, up to 20)
  and move items in menus fast. A server or a watching friend may take that for automation. Nothing hides.

## Decisions

- The planner sees the world with what its own way digs and places (`Planner.View`). Without it, ways lead into blocks
  it placed itself.
- Digging down through a floor only when the drop is at most 3, or into water. No leap over a deep drop when a block can
  be put across; jumps brake for where they land. Running water holds nobody up and does not catch a fall.
- The builder goes only for what can be placed now and is near: far targets pull the search the wrong way. Blocks whose
  support the plan lacks get one, which stays, found by asking each block `canSurvive` in a world that holds only the
  plan.
- A saved file says where it stood in a compound of its own, `Psychomode`. Litematica drops that when it saves the file
  again, so the place is then missing, never wrong, and `schematic.open` asks for one.
- `schematic.save` refuses an area that isn't loaded whole, as half of one looks like a whole one to whoever reads it.
  Of a chest it has only what was seen since the world was joined, and doesn't call one empty that nobody opened.
- Values nested over 256 levels are refused, or the native stack overflows and ends the game.
- The checker is tsrs linked into the engine, pinned at `=7.1.0`, not a second program. Only errors of the script itself
  are told, not those of its imports; TS1108 (`return` at the top) is ignored, as the engine allows it.
- The program for agents is its own crate, so building it does not compile the engine. One in use is renamed to `.old`
  and deleted at a later start, and it is installed last, so a failure there can't hold back the bundled scripts.
- Only the player's own start takes the controls back from them; scripts and agents never do.
- Agents decide what scripts can't, and scripts do the work: no tools for single moves. `agent.ask` needs both a time
  and an answer for when nobody listens, so no script stands around.
- Each event goes to one watch, the one that has been there longest, and to another only if that one does not confirm
  it. At most 3 messages a minute and 20 an hour, with some kept for questions and deaths. The same failure of a script
  wakes none for an hour, unless it ended well or ran for 2 minutes in between (`agent/Wake.java`).
- A checkpoint (`node dev/game.mjs save`, `load`) holds the world, the player, `store` and `memory`. Loading deletes the
  test world of that run folder first.
- Test games are hidden, silent and on OpenGL: Vulkan crashed the driver once, and the player's own game with it.
- It is ported to Marrow, a loader for vanilla with mods in Blood, by the user's decision of 2026-12-24: Marrow has 26.4.1
  since that day. Fabric stays beside it, and is the one that works until [the score](MARROW.md) says otherwise.
