# Handoff: builder

Goal: the schematic builder finishes whole builds 1:1 in survival, with nothing hardcoded for any of them. Stopped for the
alpha release, in which `schematic` ships as an example. What it can and can't do is in `docs/STATUS.md`; here is what is
open and how to go on.

## How far it got

| Build | From nothing | Result |
|---|---|---|
| Hut, 174 blocks, materials at hand | yes, 1x | Whole each time since the repair of the bridges, nothing left over |
| House, 1085 blocks, from chests | yes, 4x, twice | All 1085 blocks, none wrong, no death; 35 and 63 blocks of dirt left standing |
| House, only its last minutes, from a checkpoint | 1x, once | All of it, nothing left over |
| Iron farm, 149 blocks, 14 water, 2 lava | before these repairs | 147 at best, then stuck for water |

The house was not built from nothing since the last repair of `clear` in `lib.ts` (a block seen through a window), nor
ever whole at 1x. It has no row in `docs/BENCHMARKS.md`, as those are for 1x.

## Not verified

- The two scenes in `ways` for blocks that can't be taken from where the character stands were never run without their
  repair. The log of the house showed both faults.
- A real server with lag, other players, cold biomes since the change for ice.
- That a bridge planned while the character leaned out was what stopped the hut at 171 of 174 once. The message fits.

## Open

1. **The house whole**, three times in a row at 1x with `keep=false`, compared block by block by `dev/bench/schematic.ts`.
2. **Dirt in the attic.** It closes the roof over its own scaffolding, then breaks in to fetch it and mends the hole. It
   should take away what it is about to shut in.
3. **"no way" to 197 104 195 of the hut**, twice in nearly every run. It gets over it, after 5 to 28 s.
4. **Standing still between trips**, up to 90 ticks at 4x. Likely the search for a way, which takes real time; not measured.
5. **How it moves**: a stop at each block, sneak and sprint that flip, needless jumps, to and fro between places where one
   would do. Measure with `dev/bench/motion.ts` first.
6. **The iron farm**: water that runs into lava and makes stone, the last two water sources with "no way there", 70 to 100 s
   for each trip for water, a new pillar for every climb.
7. `goTo` with boxes in which it leaves everything as it is, asked for by the thread `base`. Not begun. The places for it:
   `LevelTerrain.cell`, where a block gets its price for digging, and the pillars and bridges in `Planner`.
8. **Menus**: a tap of the player within one tick while a script's click is being answered, and servers 2500 ms away. Both
   are in `docs/STATUS.md`.
9. `bundled`, "a wall": 20 of 32 blocks once at 1x, whole in 23 tries at 4x. It stopped while building, not while taking
   the scaffolding away. Log what `goTo` says in `wall.ts` when it comes back.

## How to look for the next fault

- `dev/bench/schematic.ts` at `speed=4` saves the world once a minute as `bench0` to `bench3` and names the one from before
  a stop. Load it and run the benchmark with `resume=true`: a minute instead of six.
- A load comes back to the same phase of the job, not to the same block. The same checkpoint once ended whole and once with
  58 blocks left: run it several times, and never take one good run for a repair.
- Then make a scene of a few blocks in `edges` or `ways` that fails without the repair. Those showed causes within minutes
  that whole houses had hidden for hours.
