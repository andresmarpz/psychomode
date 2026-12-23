# Handoff: safety (builder and movement)

Goal, in the user's words: "Build Psychomode completely end to end, test it in a debugging Minecraft instance in a single
player world." "Ensure you're not hardcoding this schematic particularly, but just improving the self-driving scripts
only." A litematic built 1:1 with scaffolding, fast, in order, gathering what is missing, moving smoothly like a person.

## On the branch

Off `main` at `2d61cdd`, before `b5aff0b`. Two commits:

- `7040e6b` knows how deep a body stands in a hopper and gives up a step that gets nowhere; adds `dev/tests/takeover.ts`.
- `7ad38ef` (WIP) running water over nothing is `Kind.DANGER`; the reflexes in `Body` (sneak at edges, swim up below half
  breath) also act while a script waits between actions; `goTo({ avoid })`, which the builder uses to keep scaffolding
  out of the cells it will build.

Changes `Body`, `PlayerApi`, `LevelTerrain`, `Planner`, `Walk`, `api.d.ts` and `schematic.ts`: shared code.

## Verified

- `edges`, `takeover` and `ways` pass at the WIP sources, also with the jar beside the user's mods. `takeover`: w, a,
  s, d, space and shift take over within 3 ticks, and H gives back.

## Not verified

- `avoid` has no test; its effect on the builder is not measured.
- Waterfalls as `DANGER` may close ways that worked before; only the current tests cover it.
- Reflexes while waiting: tried in still water and a slow current only.
- The farm (149 blocks, 14 water, 2 lava) was not run with the WIP. Best before: 140 blocks, then it drowned in its own
  waterfall. Lava, taking the scaffolding away at the end, and the summary were never reached.

## Next

1. Rebase on `main`, run the full live suite, then build the whole farm. If it finishes, compare it block by block and
   commit that comparison as a test.
2. Land it; then reuse pillars, the 1067-block farm, and water in cold biomes.

Rule from this branch: one full real job after every change to movement or the builder. Most bugs showed only there,
and a tick-by-tick recorder found each fall in one run.
