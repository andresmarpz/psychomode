# Status

What `main` can do, what fails, and why it is built so. Update this file when a branch lands; branches that have not
landed are in `docs/handoff/`.

## In the build

"Live" means `node dev/game.mjs test` in the hidden single-player test game.

| Part | State |
|---|---|
| Panel, settings, overlay, taking over, commands, walking, digging, edges | Live tests pass. A key that another mod uses too is shown, also MiniHUD's and others' of MaLiLib |
| Guard, gather, wall, librarian roller | Live tests pass; librarian knows no owners. Guard won 18 of 18 test fights, against the mobs in the tests |
| Internals, plugins, `scripts.call`, crafting, smelting, containers, signs, books | Live tests pass, `things` in the full suite on `e27007c`; `making` failed there and passes since its repair, see the known failures |
| Materials, organise chests, areas, find, jobs | Live tests `autopilot`, `storing` and `sorting` pass, in the full suite on `e27007c` |
| Keeper | Live test passes: food, torches and iron on hand, a field, a stop on the way, new wishes. On a base of the tests, in single-player; it has not run for hours, on a real base, or beside other players |
| `agent.ask`, `agent.tell`, the tools `answer` and `send` | Live tests pass, with `dev/agent.mjs` in the place of an agent. A real model in OpenCode, given only the tools, answered a question once, and once gave a running `gather` another block; once it did both in one job and built a wall of 24 blocks, in 111 s |
| Events that wake an agent | `dev/wake.mjs` passes: test game, private OpenCode 2.6.7, a stand-in for the model. A question, a death, a failed, a stuck and a finished script each started one session, also with two projects open and after OpenCode or the game was closed in between. A real model made the automation from one sentence; the one that was woken met its provider's free limit, in both tries, so no real model has handled an event yet |
| Type checking of scripts, the Rust agent proxy, results as data | Live tests pass; the proxy worked in OpenCode, from Code Mode |
| The memory of a world, its file | Unit tests pass, and `dev/memory.mjs` in the test game: a damaged file, another world of the same name, a file from before, and closing the game at once. Not tried: a Realm, a world in the local network, a server the game has no entry for |
| Places with a name | Unit tests and the live test `places` pass: set, listed, found and forgotten from scripts and the chat, and walked to. Bundled scripts don't take a name yet where they take a position |
| What was seen in chests | Unit tests and the live test `chests` pass: noted by scripts and when the player opens one by hand, and asked for with `memory.chests`. Not tried: a server's own menus, a slow server |
| An error in the mod itself | `dev/broken.mjs` passes: what moves the character fails for two seconds, all scripts are stopped, no key stays down, the player is told and walks. Not tried: a script engine that fails, an error in stopping the scripts too |
| What failed where | Unit tests and the live test `places` pass: noted, counted, asked for and cleared, forgotten after a day, 500 at most. No bundled script uses it yet |
| Wire format, planner, who holds the character | Tear properties pass; each caught a planted bug, and two real bugs were found this way |
| Schematic builder | An example, not finished. Builds the hut of the tests, 174 blocks, whole at 1x with nothing left over. Of the house, 1085 blocks from chests, it set every block twice at 4x, but left 35 and 63 blocks of its scaffolding; not built from nothing since the last repair, nor whole at 1x. Never finished the iron farm with water and lava: 147 of 149 at best |

Tried on a server of our own (`test delay=150 server/<name>`): menus at 0 to 300 ms, bridging, stopping and taking over high
up at 150 and 300 ms, once each. Not verified anywhere: a Realm, other players near, claims or anti-cheat, the jar in a
real `.minecraft` with a real agent program, and antivirus reactions to the unsigned `psychomode-mcp.exe`.
Edit File starts Notepad with the script where Windows has no code editor, seen with a stand-in for Notepad; with a code
editor, and on other systems, it was not tried.

In a clean setup, only with Fabric API and in a new world (`node dev/game.mjs installed clean`), the steps of
[the first ten minutes](FIRST-STEPS.md) were done one by one in the game (`f998be2`, `588c3da`). Open Folder names
the right folder, and what Copy Agent Setup copies starts `psychomode-mcp.exe`, which lists the eight tools and reaches the
game. Not tried: installing Fabric Loader, and the last step of both buttons, in Windows itself, which test games keep away
from the computer they run on.

The jar picks its native parts by system. On GitHub the engine and the program for agents passed their own tests on
Ubuntu 22.04, Windows and macOS 15, there for processors of Apple and of Intel. One jar with the parts of all four ran a
script, checked types and started the program for agents on each, without the game (`a4db99c`, run 51369894651). Nobody has
played with it on Linux or macOS. A jar built on one computer has only that system's parts; one with all comes from a run
started by hand with macOS.

The cost on the game's own thread (`dev/bench/cost.mjs`, 2026-12-23, `6d67817`, the real jar beside 15 other mods):
idle 1.2 ms a second, walking 2.1 to 3.4, the worst single call 1.2 ms. A long path search in the plain test game: about 3 ms a
second, worst 2.4 ms, as the search has a thread of its own. Once, in an earlier run, one call took 24 ms while walking.
The jar built from `6d67817` has no classes of the test game in it.

## With other people's builds around

- `gather` takes all in `gather` areas and nothing in other areas. Elsewhere it leaves blocks with something built within 4
  blocks, and asks once when there are no others. A build of plain logs, earth or stone only looks like nature to it, and a
  village like a build. With `dig` it goes through earth and rock, also under a build or in a marked area,
  but does not dig its way at all with a `keep out` area in range.
- `gather` mines into rock from one spot, where some of the stones end up in holes too narrow to enter. It tries each
  once and moves on after two rounds without a gain, but leaves the holes and those stones behind. On a steep slope it
  once had 5 of 12 after two minutes.
- No bundled script opens a chest outside of the `storage` areas; without one, `fetch`, `stash` and `survey` of `lib.ts`
  fail with `NoArea`. A script can still open any chest itself. `smelt` and `make` use furnaces and
  tables nearby, whoever's they are, but none in `keep out` areas.
- `schematic` asks before it digs, never digs what holds things, and takes from chests of `storage` areas only when
  `chests` is set (0 by default). It can still fall or drown, scoops water sources within 48 to 64 blocks (a friend's
  pond too), and leaves its scaffolding when stopped and its supports on purpose. When it ends with blocks missing or
  scaffolding standing, it says so and gives both in its result. It may take out a block it has set to get at its
  scaffolding, and sets it again. It can't build what the game never places so, such as two doors side by side with their
  hinges in the middle. In cold biomes it melts ice to
  fill its buckets, and gives up water that keeps freezing; not tried in one since.
- `goTo` with `place` puts dirt or cobblestone wherever the way needs it; with `dig: true` it digs through anything.
  Agents can write such scripts.
- `take` and `put` count what really moved when somebody else is at the chest: with another player within 10 blocks each
  call waits 2 to 3 s for the server, so 9 stacks may take over 20 s. The count goes by what the client shows then.
  On a server of our own at 0, 300 and 700 ms it was right 60 of 60 times, with a second player made by the test tools and
  one kind of item.
- `keeper` empties every furnace in a `storage` area, whoever filled it, and stands still at each few plants of a field. What
  it can't get it names, and tries again later.
- `organise`, `materials` and `keeper` use every chest in a `storage` area, whoever's it is; `materials` digs away layers in a
  `gather` area and puts up furnaces and tables for a while. Mark areas tightly and use `keep out`.
- `librarian` breaks lecterns; an untraded librarian loses its offers. With another free workplace that he can get to, as a
  barrel, he claims that while his lectern is away and comes back only after 1200 ticks, so each roll can take a minute.
- `guard` runs in the background and attacks hostile mobs. PvP was never tested.
- After a death the items lie where it died; jobs go back for them up to 3 times.

## On a server

- All scripts together may send 5 chat messages at once, then one every 3 seconds, and as many commands; a single-player
  world that is not open to others has no limit. The game's server throws out at 10 at once or more than one a second.
  Unit tests pass; not verified on a server. Scripts with internals can go around it.
- Agents are on by default: the server listens on 127.0.0.1 from port 25599 and wants the token in `agent.json`. Any
  program that can read that file can play the character.
- What is known of a world, with the marked areas, is kept by its folder and seed, by the Realm's id and which of its
  worlds is open, or by the server's address. Worlds behind one address share it, unless their dimensions have other
  names: the server sends a hash of the seed, but nothing keeps it from changing that, so it is not used. A world made
  anew with the same folder and seed also gets what was there before.
- Its file holds 250,000 letters, about 900 chests. When it is full, writing it costs the game's thread 0.4 ms, at worst
  2.6; with a million letters, and before it had a thread of its own, that was 15 and 39. `memory.get()` for all of it
  takes 9 ms, at worst 30, so it can still be seen as a hitch (`dev/bench/memory.ts`, 60 times each). For the next
  change of the native interface: hand it over as one text, not value by value. Until then a script asks for single keys
  in a loop.
- Places and the player's areas share their names: `places.set` refuses the name of an area. The script Areas does not
  look the other way yet; then `places.get` gives the place, not the area. There are 200 places at most in a world.
- A chest that the player opens by hand is noted when they close it, anybody's, but in areas to keep out of. It has to be
  the block they clicked, with a menu of its kind and size; a server that shows a menu of its own in just that size for a
  real chest is not told apart.
- Scripts can be saved in any usual encoding, but a file that another one imports has to be UTF-8: the engine reads it
  itself. The error names the file.
- An older jar of the mod does not find a memory that this one has used, and says nothing: the marked areas are missing
  there. To bring it back, close the game and look in `psychomode/memory`: `<name>.moved` holds the name of the file
  that has it now. Rename that file to `<name>.json`. What an older jar has written there itself has to be moved away
  first.
- Text from other players (chat, signs, item names, books) reaches agents. That it stays data and never becomes an order
  is a convention for scripts and models, not something the mod enforces.
- Scripts press the game's own inputs, but turn, click and place steadily (`placesPerSecond`, 8 by default, up to 20) and
  move items in menus fast. A server or a watching friend may take that for automation. Nothing hides.
- Taking over works within 3 ticks in single-player; placing and menus assume quick answers, and a block the server takes
  back counts as refused after 10 tries.
- An option with an unknown name throws, so a script with a misspelt option stops where it is.

## Known failures

- `keeper` once lost 1 of 72 farmland in the full suite, on a field with a ditch; in 4 runs of the test by itself none.
  Which one, and how, is not known. Ways go round a ditch, so that nobody jumps out of the water onto a field.
- `things`, "enchants it": once at 1x the sword came back without the enchantment. Cause not looked into.
- `things`: boat, fishing and elytra fail now and then; they wait fixed ticks for the server instead of for the effect.
- At `test speed=4` the builder may get less far, as the planner's time limits are in real
  time. Compare benchmarks at 1x.
- With a server 2500 ms away no menu opens for a script (0 of 24, `NoMenu`), at 1500 ms 23 of 24 do. Cause not known.
- A tap of the player's use button within one tick, while a script's click is still being answered, may be missed: the menu
  they opened is then closed as the script's. Not tried.
- `takeover`, "H gives the controls back, and it goes on", failed now and then: H worked at once, but on a busy computer the
  character stood for up to 4 s where it needed a new way, while the test measured 10 ticks. Likely the search for the way,
  which runs at a low priority; not measured. The test now waits up to 10 s for it to move.
- In a brand-new test world the first full run can fail with deaths; the second passes.
- `edges`: the first leaps failed with `NoPath` once, right after a farm had stood in the same world.
- `bundled`, "a wall": once at 1x it ended with 20 of 32 blocks; whole in 23 tries at 4x. Cause not known.
- `bundled`, "gathers wood": 8 of 9 logs in 1 of 50 rounds at 4x. The last drop lay on the last log, and `gather` ended with
  the character at the edge of that log, its middle over the air beside it. Likely no way is found from there.
- Builder: `NoPath` within 2 ticks near running water, then it goes on. About 70 to 100 s per water trip, and every climb
  builds a new pillar of 25 to 30 blocks.
- A check given up after 10 seconds keeps a core busy until it ends by itself: tsrs looks for cancellation only between
  statements. Only absurd scripts get there.
- `making`: the server "does not craft" a furnace or sticks, once at 1x and once at 4x. A table that opens a second time
  gives just that error, as what was asked in the menu before is lost; crafting asks again now, and `late` tries it. What
  opened one twice in those runs is not known. Other crafting checks failed once each at 4x, not looked into.
- What is mined under water can be left there: the server often puts the block back and breaks it some 100 ticks later, and
  `pickUp` does not wait for that, as the air runs out.
- `gather`, "comes up for air when the stone is under water", fails about every second time on a busy computer: no way
  there, or drowned. It did so in 4 of 8 rounds with the old `pickUp` too. Cause not known.
- `bundled`, "backs off and eats when hurt": once at 1x the character was dead before `guard` began.
- Events go through a beta of MCP, on its protocol 2026-07-28 only. An OpenCode that is told to use the old one with
  `"protocol": "legacy"`, and programs without events, have the tools and nothing else. After OpenCode was killed, its
  automations begin again after about a minute.
- Each event goes to one watch, the one that has been there longest; another gets it only if that one does not confirm
  it. The limits, 3 messages a minute and 20 an hour with some kept for questions and deaths, are in `agent/Wake.java`.
- After a failure has woken an agent, the same one of that script wakes none for an hour, unless the script ended well
  or ran for 2 minutes or more in between. Else an agent that only tries again would start others without end.
- "Stuck" is no change for 5 minutes in how far a script says it is, so one that never says it is never stuck.
- After an update OpenCode may show an agent the tools of the version before for one session: it keeps their list.
- New orders wait while a script asks the player something (`ui.ask`, such as `gather` about what looks built): they take
  effect once the player answers, and the answer then counts for nothing.
- A hard stop of the test game loses the world since its last autosave.
- Configurations that still name the old `psychomode-mcp.mjs` are left as they were; whether they still work is not known.

## Decisions

- The planner sees the world with what its own way digs and places (`Planner.View`). Without it, ways lead into blocks it
  placed itself.
- Digging down through a floor only when the drop is at most 3, or into water. No leap over a deep drop when a block can
  be put across; jumps brake for where they land. Running water holds nobody up and does not catch a fall.
- The builder goes only for what can be placed now and is near: far targets pull the path search the wrong way. Blocks
  whose support the plan lacks get one, which stays, found by asking each block `canSurvive` in a world that holds only
  the plan.
- Values nested over 256 levels are refused, or the native stack overflows and ends the game.
- The checker is tsrs linked into the engine, pinned at `=7.1.0`, not a second exe. Only errors of the script itself are
  told, not those of its imports; TS1108 (`return` at the top) is ignored, as the engine allows it.
- The agent proxy is its own crate, so building it does not compile the engine. It reads `agent.json` at every call. An
  exe in use is renamed to `.old` and deleted at a later start, and it is installed last, so a failure there can't hold
  back the bundled scripts.
- Only the player's own start takes the controls back from them; scripts and agents never do.
- Agents decide what scripts can't, and scripts do the work: no tools for single moves. The mod does no hill-climbing
  itself; it gives the numbers and the last runs.
- A checkpoint (`dev/game.mjs save|load`) holds the world, the player, `store` and `memory`. Loading deletes the test
  world of that run folder first.
- Test games are hidden, silent and on OpenGL: Vulkan crashed the driver once, and the user's own game with it.
- It stays on Fabric. Marrow (github.com/MarrowMC/marrow), a loader for vanilla with mods in its own language, was read
  on 2026-12-23: it bans Fabric and Mixin, lacks 26.4, and overlaps only in its bot. Look again if it gets users.
