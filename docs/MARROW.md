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

Read at `76347e50` (v0.3.2). A mod sees the game through 11 services with 153 operations. Mixins and Java are closed to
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
2. The test game starts hidden. Marrow hides SDL's windows since `5bab3282` (their #126, after our #115), but nobody has
   started 26.4.1 with it yet. The first start is made by the coordinating thread, while nobody plays. It runs as
   `java.exe`, as `javaw.exe` means the player. `marrow up` refuses a host that does not hide its window.
3. One script from `native/` runs in it, presses forward through the game's own key, and the character walks.
4. The rest of the API, by the tests it makes pass: walking, digging and placing, menus, world, screens, agents.
5. The bundled scripts and the whole suite.

## Working on it

- `node dev/game.mjs marrow build` builds the fork's runtime, command line and host jars into `run/marrow/out`. It takes
  the folders of Blood and LLVM from `BLOOD_HOME` and `LLVM_HOME`, and does nothing while the sources are the same.
- `node dev/game.mjs marrow up dry` prints how the game with Marrow would start; without `dry` it starts it, and refuses
  until the host jar hides SDL windows (step 2).
- Blood and Clang are in no PATH. Every `blood` or `clang` call that compiles, checks or tests goes through
  `node dev/game.mjs room <program> <args>`, which waits for the one place for builds on this computer.
- Give every `blood` call its own `--db` folder for the worktree, or they wait for each other's lock.
- Logic that is ported keeps the numbers and the order of the Java original. A difference is a bug until it is explained.
