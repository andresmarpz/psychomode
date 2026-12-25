# Roadmap

What is under way, then what comes next, in order. A finished item is deleted here; the git log has it.

## Under way

As of 24 December 2026. Whoever lands a branch changes its row.

| What | Branch | State | Lands |
|---|---|---|---|
| A field harvested in one flowing walk | `harvest` | parked; its last changes never ran in the game | after the alpha |
| A second player in the live tests | `second-player` | the player works, its test isn't on `main` | after the alpha |
| Trading hall | `autopilot` | parked, see [AUTOPILOT.md](AUTOPILOT.md#the-trading-hall) | not planned |

## After the alpha

`0.1.0-alpha.1` is out on GitHub; Modrinth comes later. `.github/workflows/release.yml` makes the draft of a release.

1. **A newcomer** writes ten scripts with only the README, the first steps and `api.d.ts`, and makes about 75 mistakes
   on purpose. `docs/handoff/base.md` has what earlier ones showed.
2. **An agent** does five small jobs with nothing but the eight tools. It is to be told when its code was not checked.
3. The real jar in a real `.minecraft`, started by the launcher, with a real agent program.
4. **The renderer's way to agents** (`tools/render`): a download of its own in each release, with its SHA-256, that the
   mod names but never fetches unasked. Before that, try it on a computer without build tools, and settle what [its
   licences](../tools/render/THIRD-PARTY.md#may-it-be-handed-out) leave open about Microsoft's runtime. Then pictures
   beside screenshots of the game, and a file with entities from Litematica itself.
5. **`schematic.check`**: a plan against the world before anything is built. `world.survey` with `columns` has the
   ground, also below water and buildings, and the depth of water; what it marks `?` or `%` is unknown, not free.
   **`schematic.open` faster on large files**: 14.9 s for 3.8 million cells. It makes an object for each cell, air too,
   and looks at each for what holds it; begin there.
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

### What two trials found

A newcomer wrote ten scripts and made 104 mistakes on purpose, an agent did jobs with only the eight tools, both on
`92c4ecd`. Not repaired yet, the worst first:

- **A failed call without `await` leaves no word in the log**: `player.goTo(...)` out of reach, or `player.place` without
  the block, and the script goes on and ends well.
- **`goTo` with `place` hops for ever on a layer of snow** and places nothing, until its time is up. Seen twice from
  outside of a hut; not tried without snow.
- **A misread `@param` is ignored in silence**: without a type, with `int`, or without a default. So is a misspelt option
  in `scripts.call`.
- Errors that don't say enough: `Replaced` not by what, `NoPath` with `place` not that the blocks are missing, `Timeout`
  not where it stood, `Unreachable` not which directions would do. A death doesn't say that `player.respawn()` is needed.
- `api.d.ts` says that a script can walk and build at once, but `goTo` with `place` or `dig` needs the hands too: the two
  replaced each other for 197 s.
- `const list = []` and then `push` is refused as `never`. An import that is missing names a line of the engine's own.
- The guard with a stone axe and no armour lost 2 of 5 fights against three zombies.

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
