# Roadmap

What is under way, then what comes next, in order. A finished item is deleted here; the git log has it.

## Under way

As of 24 December 2026. Whoever lands a branch changes its row.

| What | Branch | State | Lands |
|---|---|---|---|
| The full live suite on what the alpha will be | `main` | running | before the alpha |
| These docs | `docs` | ready | before the alpha, if in time |
| The builder ends a hut 3 blocks short | `hut` | the cause is being looked for | before the alpha, if in time |
| Reading an area: `world.survey` and its text map | `survey` | ready | after the alpha |
| Saving an area as `.litematic`: `schematic.save` | `save-area`, on `survey` | ready | after `survey` |
| Pictures of `.litematic` files | `renderer` | draws; how agents get it is open | after the alpha |
| A field harvested in one flowing walk | `harvest` | parked; its last changes never ran in the game | after the alpha |
| A second player in the live tests | `second-player` | the player works, its test isn't on `main` | after the alpha |
| Trading hall | `autopilot` | parked, see [AUTOPILOT.md](AUTOPILOT.md#the-trading-hall) | not planned |

## Before the alpha

`0.1.0-alpha.1`. Its text is in `.github/release-notes.md`; `.github/workflows/release.yml` makes a draft of it, and has
never run.

1. The full live suite on the commit that is released. What fails is repaired or written in [STATUS.md](STATUS.md). Look
   at `edges` after `ways` in the same game.
2. The jar for all systems, built and tried from that commit, with macOS; then the draft release.
3. The release, and the repository public. Until then the links to the documentation work only for those who can see it.

The hut and these docs go in if they are ready by then. Modrinth comes later.

## After the alpha

1. **A newcomer** writes ten scripts with only the README, the first steps and `api.d.ts`, and makes about 75 mistakes
   on purpose. `docs/handoff/base.md` has what earlier ones showed.
2. **An agent** does five small jobs with nothing but the eight tools. It is to be told when its code was not checked.
3. The real jar in a real `.minecraft`, started by the launcher, with a real agent program.
4. **Land what is ready**: `survey`, then `save-area` with its page on the format, `docs/LITEMATIC.md`, then `renderer`.
   The renderer still needs a way to agents, a download of its own that the mod never fetches unasked; the C runtime
   linked in; and the licences of what it is built of.
5. **`schematic.check`**: a plan against the world before anything is built. `schematic.open` is slow on large files: 15
   s for 100 x 100 x 384 blocks, as it makes an object for each cell, air too.
6. **How it looks** when it moves, below.
7. **The builder**, below.
8. **On a server**: the second player's test, movement and jobs with delay, then a Realm, beside other people. The
   Keeper for hours on a real base.
9. **Agents**, below.
10. Played on Linux and macOS.

### How it looks

Measure with `dev/bench/motion.ts` before and after, one change at a time.

- **Nodding in fights.** `Attack` aims at 0.6 of a monster's height (`Sight.onEntity`), and while it waits `guard` calls
  `player.look(foe)`, which goes to the eyes. Look at 0.6 in `guard.ts` too. `Look` itself stays: eyes are right for
  villagers. Never tried.
- **Swinging between two monsters**, 41 to 64 degrees: `fight()` takes the nearest anew each tick. Stay with one until
  another is clearly nearer, or can be struck when that one can't. Never tried. Both have to win the 40 test fights as
  before.
- **Bobbing at the wall**: the view turns back 17 to 19 times in 14 s. A guess: the walk asks for it with priority 1 and
  the hands with 10, in turns. Log who has the camera in each tick first.
- **Harvest**: bring `harvest` up to `main`, run its last changes, compare with the old way, then `keeper`.
- Smaller: a third of the key presses in walk and wall last under 3 ticks; a point straight below may spin the view; a
  view that keeps to one point of a skeleton. When the limits hold, make them a check in the suite.
- **Guard at a drop**: with 700 ms and little health it is slain instead of thrown down; getting away may be better. It
  counts monsters up to 9 blocks away, and a skeleton shoots from 15. How to meet a spear is open.

### The builder

- The house of 1085 blocks whole, three times in a row at 1x with `keep=false`, compared by `dev/bench/schematic.ts`.
  Then other builds of 1000 blocks and more.
- It takes away the scaffolding that it is about to shut in, and keeps one pillar per side instead of a new one for each
  climb.
- No stop at each block, no needless jumps, no standing still between trips.
- The iron farm: water that runs into lava, the last two sources with "no way there", the long trips for water.
- `goTo` with boxes in which it leaves everything as it is: a price for digging in `LevelTerrain.cell`, and the pillars
  and bridges in `Planner`.

### Agents

A script reacts within a tick, an agent within seconds: scripts do the work, the agent decides what they can't. What
this is for is getting better at a job: a script reports a measure of its own, the agent changes options or code, runs
it again and keeps the better one.

- **The last runs of a script** to compare: options, time, measure, error. A first draft is on `agents-loop`, written
  against old code and never run; take the idea, not the commit.
- Bundled jobs try last what failed before (`memory.failed`), and take the name of a place where they take a position.
- A real model that handles an event, start to end.
- **Faster**: the type check is most of what is left of a `run`, 10 to 34 ms, as it reads TypeScript's library and
  `api.d.ts` anew each time. `status` of everything lists the scripts folder on the game's thread, 4.5 ms. `docs` takes
  24 to 54 ms, `screenshot` 100 to 157. Not measured: `reads`, `events` and `codemode` of `dev/bench/agent.mjs`.

### Small things

- Errors for a player, not for who writes scripts: "a script may allow that with { dig: true, place: true }".
- The type error of a misspelt function lists the whole type of `ui` before "Did you mean".
- A long failure message in the corner is taller than Minecraft's place for it and covers the failed script in the
  overlay. A question longer than its room ends in dots; the rest is only in its tooltip.
- `Areas` refuses the name of a place. `memory.get()` crosses to a script as one text, with the next change of the
  native interface.
- Live tests wait for the effect of a command, not for ticks: `things`. `dev/game.mjs test` stops when a `save` is
  refused.
- A [Tear](https://github.com/anomalyco/tear) property: each question of a script ends exactly once.
- Read once for simplicity: `agent/`, `script/`, `engine/`, `native/`, `act/` and `nav/`.
