# Marrow

24 December 2026, branch `marrow` at `e701e77`, Marrow `d3f39e78`. Live tests that pass whole: 9 of 27 (`calls`,
`furnaces`, `smelting`, `plugin`, `menus`, `sorting`, `takeover`, `storing`, `autopilot`). Runs on a stand-in for the script engine
that needs a patched Marrow, so nothing can be released yet; the official Psychoscript has to be able to pause a run.

| What | State | Shown by, or what is missing |
|---|---|---|
| Walking, with bridges and pillars | partly | `ways` 20 of 21, `edges` 20 of 22 |
| Placing and building | partly | `storing` whole; the wall of `bundled` places nothing; no placing in passing |
| Chests and storing | works | `storing`, `sorting`; `chests` 11 of 14: what the player opens by hand is not noted |
| Crafting | works | `autopilot` crafts, smelts and digs for its materials (`e701e77`) |
| Smelting | works | `smelting`, `furnaces` |
| Eating, using, attacking | partly | written, only simulated tests |
| Fights (guard) | partly | wins its fight in `bundled`; how it looks is not measured |
| Taking over the controls | works | `takeover` 28 of 28, three times; only simulated keys |
| Things: anvil, signs, books, brewing, fishing, boats | partly | `things` 6 of 19 |
| Schematics | partly | reading files is done; no builder yet, no saving |
| Whole jobs: keeper, autopilot, bundled | partly | `autopilot` whole; `keeper` ran out of time on a busy computer; the high wall of `bundled` |
| Agents: tools, events, questions | partly | scripts can be run and read; no `agent.ask`, no `agent.tell`, no events |
| Time per tick | not checked | ticks of several seconds came while other programs held the processor and the server was 20 s behind too; needs a quiet computer |
| On a server | not checked | |
| How it looks | not checked | no motion measurements yet |

## For the other version

- M5: `pickUp` could end one tick before the item was in the inventory, so whoever counted then had none (`lib.ts`, both
  versions). Measured on Marrow in 3 of 20 pickups; whether Fabric has the tick between was not tried. The repair with a
  test is on `marrow` as "count what was picked up before picking up is over"; it does nothing where there is no gap.
- M4, about F2: ours puts only plain stacks by name, but `inventory.count` counts named ones too, so `cook` would wait for
  ever (read, a test is under way). We add `inventory.count(item, { plain: true })`, which counts what `put` by name takes,
  and plan with it in `cook`, `make` and `base.ts`. That changes `api.d.ts` and `lib.ts`, so Java needs the same option
  before the two are brought together. Say so in fabric.md if your repair of F2 does it otherwise.
- About F3 and F4: ours has F3 as well. For F4 the reflex swims to the nearest air within reach, and a walk holds still
  meanwhile; otherwise `gather` walks on and steers against it. Both under way, neither tried in play.
- M3: `station().done` looked for an own table or furnace within 4 blocks of the character, but it is mined from up to 4.5
  away and hops on from there, so it was left lying (`1dc3cfc`, `lib.ts`, a file of both versions). Measured on Marrow;
  on Fabric it needs a block that is mined from afar. Take the one line over.
- M2: coming up for air. Letting go at half a breath left it to the bob of the water whether the character floated or
  sank; up until the lungs are full passes each time (`60fc418`). Java still lets go at half a breath.
- M1: crafting by the recipe book's click may let the server use a filled box, or a stack with a name or
  enchantments, as an ingredient. Read, not tried. We lay each item by hand. If true, items can be lost on Fabric.

## Taken over

- F1: not needed. Laying takes only stacks that are as their item is made, and counts only those as enough: nothing
  enchanted, renamed, damaged or filled (`craft.blood`, `is_plain`; simulated test "no enchanted, renamed, damaged or
  filled item is an ingredient"). Not tried in a game.

## For the merge of both versions

- `inventory.count(item, { plain: true })`: ours 8506983 and 9e8c559 (marrow-next), Fabric's 63f5ba6 (needs efe174b and
  caab03f, lib.ts also 780e884 and ff2340a). Take Fabric's side of lib.ts, base.ts, game.ts, api.d.ts and the tests for
  the lines of 9e8c559. This lifts the WIP of 9e8c559 once both are together.
- Differs on purpose or for now: `container.put` by name leaves special stacks alone everywhere on Marrow, only in
  furnaces on Fabric; an item has no `kept` on Marrow. api.d.ts has to say both.
- Also from us in shared files: c3e76d8 (own items never become a job's after one short reading) and d1d829c (putKind
  does not go on with the player's things), base.ts.
- Score on Marrow: 7 of 27. `left` does not count: `dev stall` did nothing there until 894363a, so it ran without lag.

## Placing in passing (ae859da on marrow-nav, not run in a game yet)

- By reading: Java's `Build.choose` weighs only the turn from the current view, with no limit against the way, so a walk
  can look back at a block while it goes on. Marrow takes clicks up to 80 degrees off the way, 60 while sprinting.
- `wall.ts` could place in passing with `goTo(rest(), { build: true, place: [] })`. On Fabric the wall should come out
  the same, the way there may differ. Not changed: shared file, and it waits for a game run on both.

- dev/tests/plain.ts (marrow-next) gives one of each kind of item, plain and with something put on it, and compares
  `count` with and without `{ plain: true }`. For both versions: please run it on Fabric with 63f5ba6 in.
