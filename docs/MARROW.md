# Psychomode on Marrow

Psychomode gets a second home: a mod for [Marrow](https://github.com/MarrowMC/marrow), a loader for vanilla Minecraft,
written in [Blood](https://github.com/anomalyco/blood). Both versions live in this repository. New work goes to Marrow first;
the Fabric version stays, builds, and is the one to play with until the score below says otherwise.

## What is the same in both

- `api.d.ts`, the bundled scripts, `agent-tools.json` and the live tests in `dev/tests`. They are not copied and not
  changed to make a port pass.
- The Rust engine and type checker in `native/`, by its `ps_*` C ABI. Blood has no TypeScript compiler to replace it with.
- `psychomode-mcp`, the agent proxy.

## The score

The number of live tests in `dev/tests` that end in `ALL OK` on Marrow at 1x, out of those that pass on Fabric. Today: 0,
as nothing runs there yet. Unit tests and type checks are not part of it. A test that can't pass by design is listed here
with the reason, not left out silently.

- `internals`: tests the `java` object, which Marrow does not get.
- `chests`, `disturbed`, `late`, `menus` and `panel` use `java` in places. They count, and need another way to do that.

## What Marrow lacks

`docs/MARROW-GAPS.md` has it call by call, at `2f062542`. In short, read at `76347e50` (v0.3.2). A mod sees the game through 11 services with 153 operations. Mixins and Java are closed to
it, and the documentation asks for missing hooks to be added to Marrow's own host. We keep a pinned fork for that, as
patches in `marrow/patches` on the commit in `marrow/UPSTREAM`. They name nothing of Psychomode and go
upstream as pull requests once they are proven; faults and gaps we meet there become issues. The user wants both. The
coordinating thread sends them, after a look for one that is there already, and without names or paths of this computer.

Their side repairs most issues within the hour, so an issue for something small comes together with its pull request, or
after it is ready. What needs a design first, such as a new service, begins as an issue. Look for work of theirs on the
same thing before you begin and again before you send.

| Psychomode needs | Marrow has |
|---|---|
| Holding and clicking the game's keys, turning the view | `Input` only reads |
| Clicking slots, what is in an open menu, crafting, trades, signs, books | Nothing |
| Block states by name with their properties, shapes, tags | Numbers of states |
| Entities with kind, health, look, equipment | A box query that gives ids; reading one is planned |
| What the player would do on a server | `WorldWrite` acts on the server's side, which only single-player has. Never use it |
| Chat, sounds, block changes, server answers as events | Some hooks |
| The engine's library | A mod has no native code of its own |
| `java`, the internals for scripts | Nothing, and against its design. Left out: only Fabric has them |

## Layers

1. **Host** (Java, in the fork): the smallest set of operations that press the game's own inputs and read what the client
   knows. No planning and no policy there. Reads are handed over in batches, not one call for each block.
2. **`marrow/packages/pm_*`** (Blood): `pm_wire` the format of the engine, `pm_engine` its calls, `pm_nav` the planner,
   `pm_act` body, hands and menus. What knows nothing of the game has no service in its `needs`.
3. **`marrow/psychomode`** (Blood): the mod: API functions, scripts, agents, screens.

## Steps

Each needs the one before it. What is not proven here is not begun by many at once.

1. Unmodified Marrow builds on Windows with Blood 0.0.22. Done at `f6d09f33`: runtime 163 s, command line 127 s, at the
   lowest priority. Its Java host and a start of the game are not part of that.
2. The test game starts hidden. Done, on Marrow `ee1e7279`: the first start was up in 26 s, its windows were all hidden
   for the whole run (a watchdog looked every 50 ms), it never had the focus and never held the mouse. The walking mod
   reached two of three targets. It runs as `java.exe`, as `javaw.exe` means the player. `marrow up` refuses a host
   that does not hide its window.
3. One script from `native/` runs in it, presses forward through the game's own key, and the character walks.
4. The rest of the API, by the tests it makes pass: walking, digging and placing, menus, world, screens, agents.
5. The bundled scripts and the whole suite.

## Working on it

- `node dev/game.mjs marrow build` builds the fork's runtime, command line and host jars into `run/marrow/out`. It takes
  the folders of Blood and LLVM from `BLOOD_HOME` and `LLVM_HOME`, and does nothing while the sources are the same.
- `node dev/game.mjs marrow mod` tests `marrow/psychomode` against Marrow's simulated host and builds
  `run/marrow/out/psychomode.bmod.dll`. Marrow loads it from the `mods` folder of the game; `marrow up` puts it there.
- The mod only walks in a straight line so far. In a game started with `marrow up`, `POST /config` of Marrow's agent
  with `{"key": "psychomode.goto", "value": "x z"}` starts a walk and `"stop"` ends it. A movement key, a menu, death
  and leaving the world end it too. It reads the camera for the position, so it needs first person.
- `node dev/game.mjs marrow up dry` prints how the game with Marrow would start; without `dry` it starts it, and refuses
  until the host jar hides SDL windows (step 2). It starts `dev/marrow-watchdog.ps1` first and does not start without it:
  that ends the game of this folder, and no other, as soon as it shows a window, takes the focus or holds the mouse, and
  ends with it. Each worktree can have a game of its own; the limit of test games holds as for Fabric.
- `marrow down` ends it (it closes the hidden window, which saves the world; if that fails it stops the process by its
  id) and gives the place back. `marrow state`, `shot <file>`, `config <key> <value>` and `cmd <command>` (as the server's
  operator, from the world's spawn: use `execute at @p`) ask Marrow's agent through its control port.
- What a mod logs with `marrow.Core.log` goes into no file: it is in the agent's memory, the last 512 lines. `marrow log`
  shows it (a mod is named `mod_0`, after its slot), `up` shows the mod's first lines and `down` keeps all in `run/marrow/game/marrow.log`. A game that
  crashed or was killed loses it.
- There is no `run`, `script`, `status` or `test` until Psychomode itself runs there (step 3), and `test` also needs what
  `src/dev` gives the Fabric game. `up` copies `run/saves/psychotest`, which only a Fabric `up` makes.
- The folders of Blood and LLVM may also stand in `run/marrow/tools.json`, as `{ "BLOOD_HOME": "…", "LLVM_HOME": "…" }`; a
  worktree without one reads the file of its checkout.
- Blood and Clang are in no PATH. Every `blood` or `clang` call that compiles, checks or tests goes through
  `node dev/game.mjs room <program> <args>`, which waits for the one place for builds on this computer.
- Give every `blood` call its own `--db` folder for the worktree, or they wait for each other's lock.
- Logic that is ported keeps the numbers and the order of the Java original. A difference is a bug until it is explained.

## What we give to Marrow

What Psychomode learned belongs in Marrow where any mod can use it: each piece they take is one we don't carry. Their
`AGENTS.md`, `CONTRIBUTING.md` and `plan.md` are the standard. In short: fail loudly, one way for each thing, client and
server apart, reading and acting under separate capabilities, a test with `SimHost`, no allocation on hot paths.

- **Extend what they have, don't put a second one beside it.** They already have `ai.AStar3D`, `packages/agent/bot` (jobs,
  steering, stuck detection) and `packages/game/schematic`.
- Offer small general calls. Our jobs, scripts and the script engine stay ours.
- One proposal at a time, with the mods it serves, the game's own calls behind it, and what happens when it goes wrong.
- Say in the issue that we are writing it, so that both sides don't.

Missing in `services_v2.blood` at `f51f024d`, in the order to offer it; `docs/MARROW-GAPS.md` has every call. Their `plan.md` names some of
these already (`entity_get`, `block_state_name`, `on_ground`): use its names.

| Piece | Today | What we know about it |
|---|---|---|
| Blocks reach no mod | `ChunkIngestBridge` has no caller on 26.4.1, so every read of `WorldRead` is empty | 24 of 25 tests need it |
| Chat a mod sends | `Ui.send_chat` says true and the client drops it | a plain fault, small |
| Villager offers | menus are merged (#139), offers were left for later | `api/` container trades; they asked for it |
| The player's own state: health, food, air, effects, on the ground | position, view, XP and selected slot | when to eat, flee, surface |
| Entities: type, place, motion, health | `entity_query_box` gives ids and nothing reads one | fights, and never hitting pets or villagers |
| Blocks: name and properties of a state, collision shape, time to break | `get_block` gives a number | what the planner's terrain asks for |
| Chat and system messages a client receives | `send_chat` only | |
| Selecting a hotbar slot | nine actions, none of them this | |
| Recipes a client knows | `recipe_count` only | `CraftPlan` |
| Better paths: digging, bridging, doors, water | `ai.AStar3D`, not compared yet | `pm_nav`, equal to Java on 460 worlds |
| A view that moves like a hand | `turn_view` takes a step, bots turn at a fixed rate | `Wrist` |
| Who holds the controls when two mods want them | holds of all mods are joined | `Turns` |
