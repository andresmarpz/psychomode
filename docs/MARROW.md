# Psychomode on Marrow

Psychomode gets a second home: a mod for [Marrow](https://github.com/MarrowMC/marrow), a loader for vanilla Minecraft,
written in [Blood](https://github.com/anomalyco/blood). Both versions live in this repository. New work goes to Marrow first;
the Fabric version stays, builds, and is the one to play with until the score below says otherwise.

## What is the same in both

- `api.d.ts`, the bundled scripts, `agent-tools.json` and the live tests in `dev/tests`. They are not copied and not
  changed to make a port pass.
- `psychomode-mcp`, the agent proxy.

Not the script engine. Marrow takes no native code in a mod, not even behind a flag
([#212](https://github.com/MarrowMC/marrow/issues/212), closed as not planned), so the Rust engine of `native/` can't come
along. Its place goes to the official [Psychoscript in Blood](https://github.com/anomalyco/psychoscript/tree/main/blood),
whose core has no native code. Whether it fits is being tried (compiles with our Blood, can be driven over ticks, runs
our scripts); if something is missing, we wait for it or ask for it there and don't write our own. `pm_script`, an engine
of ours in Blood, is a throwaway: nothing is added to it. Until the official one is in, `pm_engine` calls the Rust one in
test games on this computer, by a patch that is never released, and is what the new one is compared with. All stand
behind the service in `pm_host`. Scripts are not type-checked on Marrow: the checker is Rust too.

## The score

The number of live tests in `dev/tests` that end in `ALL OK` on Marrow at 1x, out of those that pass on Fabric. Today: 0,
as nothing runs there yet. Unit tests and type checks are not part of it. A test that can't pass by design is listed here
with the reason, not left out silently.

- `internals`: tests the `java` object, which Marrow does not get.
- `chests`, `disturbed`, `late`, `menus` and `panel` use `java` in places. They count, and need another way to do that.
- `takeover` holds its keys with `dev key`, a stand-in of the testkit (a mod can't press a key): no real key is pressed there.
- `dev stall` and `psychomodeDev.useOn` come from an agent that only test games get (`marrow/testkit/agent`). A hook
  can't stall the server: Marrow holds one lock around every hook, so the client would wait with it. Of the other `dev`
  commands the testkit has `dev key`; `dev save` only warns, and any other fails the test.

## What Marrow lacks

`docs/MARROW-GAPS.md` has it call by call, with what each gap blocks. Mixins and Java are closed to a mod, and the
documentation asks for missing hooks to be added to Marrow's own host. So what we need goes upstream: a small fault as a
pull request, a gap that needs a design as an issue. The coordinating thread sends them, after a look for one that is there
already, and without names or paths of this computer. `marrow/UPSTREAM` pins the commit we build on; a patch in
`marrow/patches` is for the time until they merge it, but for the one of the Rust engine, which goes away with it.

Read whether a mod can reach a call before you report it: #199 named one that only the runtime can use.

Their side repairs most issues within the hour, so an issue for something small comes together with its pull request, or
after it is ready. What needs a design first, such as a new service, begins as an issue. Look for work of theirs on the
same thing before you begin and again before you send.

## Layers

1. **Host** (Java, in the fork): the smallest set of operations that press the game's own inputs and read what the client
   knows. No planning and no policy there. Reads are handed over in batches, not one call for each block.
2. **`marrow/packages/pm_*`** (Blood): `pm_host` what a script engine is to the mod, `pm_engine` and `pm_wire` the
   Rust one until Psychoscript in Blood is in, `pm_script` and `pm_text` the throwaway one, `pm_nav` the planner,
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
3. One script runs in it, presses forward through the game's own key, and the character walks.
4. The rest of the API, by the tests it makes pass: walking, digging and placing, menus, world, screens, agents.
5. The bundled scripts and the whole suite.
6. All of that again on the official Psychoscript in Blood, without the Rust engine and its patch. Only that can be
   released.

## On par with Fabric, or better

What works there has to work here at least as well: the same outcome, as fast, as smooth to look at, as safe for the
player's items. Where Marrow stands in the way, that is written in MARROW-GAPS.md and asked for upstream. Fabric is worked
on at the same time, so what one version learns goes to the other: a fault found here is looked for there too.

What both are for: a character that moves like a real player, and agents that need few tokens and little time. Scripts
react to the world within a tick; an agent sleeps until an event needs a decision, then answers it or rewrites the
script while it runs.

## Moving the pin

Marrow changes by the hour, and often has what we miss before we ask. So the pin moves often: before each round of live
tests that follows new commits there, and at least once a day. Before anything is reported to Marrow or Psychoscript,
fetch their newest `main`, read what is new since the pin, and see the fault or the gap again on that commit. A report
names that commit. The same once more right before it is sent, if hours have passed.

One commit of its own, with what had to change and why in its body.

1. Fetch Marrow and take the commit: its newest `main`, or the oldest that has what is needed when `main` is broken for
   us (then write the fault down as a bug report).
2. In a clone at that commit, `git apply --check` every patch of `marrow/patches`. One that no longer applies is redone
   against it.
3. Write the commit's first 8 characters into `marrow/UPSTREAM`. Let that write finish before the build starts: the
   build reads the file at once.
4. `node dev/game.mjs marrow mod`: builds Marrow (a few minutes), runs the mod's tests and packs it. Check that
   `run/marrow/src` is at the new commit: "Marrow is built already" means it was not rebuilt.
5. New services or capability bits may need `needs { … }` rows, and a new field of a struct the simulated host fills
   may need it in the tests.
6. In a game, run the live tests that passed before (`marrow up`, `marrow test <names>`) and compare.

## Working on it

- `node dev/game.mjs marrow build` builds the fork's runtime, command line and host jars into `run/marrow/out`. It takes
  the folders of Blood and LLVM from `BLOOD_HOME` and `LLVM_HOME`, and does nothing while the sources are the same.
- `node dev/game.mjs marrow mod` tests `marrow/psychomode` against Marrow's simulated host and builds
  `run/marrow/out/psychomode.bmod.dll`. Marrow loads it from the `mods` folder of the game; `marrow up` puts it there.
- `player.goTo` walks with `marrow/packages/pm_walk` (Java's `Walk`, `Goals.near` and `column`, `LevelTerrain` without
  digging): to a block, the nearest of a list, a column or an entity, with `within`, `exact`, `sprint` and `seconds`.
  `dig`, `place`, `build` and `touch` fail with NotThere. `going.blood` fills `Sense`, holds the keys through
  body.blood, turns the view and spreads the search over ticks; `blocks.blood` reads blocks ahead, 8x8x8 at a time. With
  the config `psychomode.trace` set to `1` each tick of a walk is logged. It differs from Java's `Walk` on purpose: it
  does not go back to a step it passed in the air or while bobbing in water, does not let go of the keys over the middle
  of a step, holds no key while a screen is open or the hands are at the inventory, and plans again when it has the
  character back. In Java a sprint-jump over a one-wide gap turns the view right round (seen in the game).
- `marrow/packages/pm_sim` is a player's body for tests, held to 15 courses recorded in the game. Whole walks are tested
  in it, so a fault in walking is first made to show there.
- `marrow/courses` holds the fixed keys of those courses in the game with Marrow: `marrow up courses`, then
  `node dev/marrow-courses.mjs`. At `ce39edd8` all 15 take the same way as in the Fabric game.
- `marrow/probe` is our live check of Marrow: asked through a config, it logs what the host tells a client mod, to hold
  against what the server says through `marrow cmd`. `marrow/clock` only times frames, to compare with a game in which
  nothing reads the world. `marrow mod probe` builds one, and `marrow up probe` puts only that one in the game.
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

What to offer next is the list on top of `docs/MARROW-GAPS.md`, in its order, with the names of their `plan.md`. Later, as
offers and not as gaps: paths that dig, bridge and swim (`pm_nav`, equal to Java on 460 worlds), a view that moves like a
hand (`Wrist`), and whose turn it is when two mods want the controls (`Turns`).
