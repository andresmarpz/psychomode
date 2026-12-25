# Fabric

24 December 2026, `main` at `92c4ecd`; work goes on in the branch `fabric`. Live tests that pass whole: 25 of 26 on
`2cd5e0d`, all but `gather` (the stone under water); `ways`, `edges`, `builder` and `storing` again on `a85d99e`. The
whole suite has not run since.

| What | State | Shown by, or what is missing |
|---|---|---|
| Walking, with bridges and pillars | works | `ways`, `edges` on `a85d99e`. `edges` now and then fails at a closed door, only right after `ways` |
| Placing and building | works | `bundled`, `edges`; the wall once stopped at 20 of 32 at 1x; not over water, see F3 |
| Chests and storing | works | `storing` on `a85d99e`; `sorting`, `chests` on `2cd5e0d` |
| Crafting | works | `precious` 26 of 26, `making`, `late` on `c307153`, landed as `efe174b`; spares what is named, enchanted, damaged, filled or marked |
| Smelting | works | `precious`, `furnaces` on `c307153`; `smelting` on `2cd5e0d`, not since: no menu while the server stood still |
| Eating, using, attacking | works | `bundled`, `things` on `2cd5e0d` |
| Fights (guard) | partly | won 38 of 40 at 9 health and hungry (`dev/bench/fights.ts`, 1x); at a drop with little health it is slain; spears are open |
| Taking over the controls | works | `takeover` on `2cd5e0d`; only simulated keys |
| Things: anvil, signs, books, brewing, fishing, boats | works | `things` on `2cd5e0d`; boat, fishing and elytra fail now and then |
| Schematics | partly | `saving` on `2cd5e0d`, `builder` (174 blocks) on `a85d99e`; a house of 1085 has not been whole at 1x (1075) |
| Whole jobs: keeper, autopilot, bundled | works | on `2cd5e0d`, on small test bases; hours on a real base not checked |
| Agents: tools, events, questions | partly | `asks`, `dev/wake.mjs` with a stand-in for the model; a real model handling an event not checked |
| Time per tick | works | idle 1.2 ms a second, walking 2.1 to 3.4, worst call 1.2 ms, once 24 (`dev/bench/cost.mjs`, `4277cd2`) |
| On a server | partly | own server at 0 to 300 ms, a second player at one chest; Realm, other people, anti-cheat not checked |
| How it looks | partly | walk and wall: no jumps, 720 degrees a second at most (`ffe1c3c`); in fights it turns back 0 to 4 times, before 3 to 10 (`b5f27d2`); still 14 to 20 times at a wall; by figures only, no clips looked at |

## For the other version

- F6: what made the view nod in fights was the strike: it aimed at a part of the body, and a struck monster hops. The view
  now keeps the height it has while that is between 0.3 and 0.85 of the body (`Sight.level`, `b5f27d2`). Looking at 0.6
  instead of the eyes, and staying with one monster, showed no difference. A wall row by row instead of by the smallest
  turn is a second faster and bobs less (`ddfff1e`, `wall.ts`).
- F5, repaired in `2e15105` (`guard.ts`, a file of both): the guard may stand still for ever: a monster that can't come nearer, 4 to 5 blocks away, is too near for the bow
  and too far to strike, and the fight holds the character. Seen in play for over 60 s, and read in `guard.ts`.
- F4: under a ceiling, holding jump for air drowns the character, also with open water a few blocks away. Happened once
  in play. It has to look for a cell with air above and swim there; a head pressed against planks is not breathing.
- F3: water in the target cell was taken for a side to click on, but the crosshair goes through it when a block is held:
  nothing is placed over water, and the walk goes to places from where nothing can be. Seen in play, 0 of 58 placed.
- F2: smelting has the same fault as F1: it cooked named raw iron and burnt named planks as fuel. Tried on `92c4ecd`. Look
  at yours: input, fuel, and what a plan counts as there.
- F1: laying by hand is the worse way of the two in M1. Ours picks by item alone and used up a named, an enchanted, a
  damaged and a filled stack, also with a plain one beside it. Tried on `92c4ecd` with recipes not learned. Check which
  stacks yours picks, and what it counts as enough.

## Taken over

- M5, M3: taken over as they are, on `fabric`; the node tests pass, not tried in a game here.
- M4: done, `63f5ba6` on `fabric`: `inventory.count(item, { plain: true })`, by `Items.kept`. `usable()` is gone; `smelt`,
  `cook`, `make` and `base.ts` ask with `plain`, so the scripts can be the same. Compiled and script tests only (106
  pass, with your four), not tried in a game. `plain` means what the furnaces and crafting of each mod take, so the edges
  may differ: ours takes written books and maps. By name, our `put` still moves named stacks into a chest. `kept` on an
  item stays, and scripts have to do without it on Marrow. It needs `efe174b` and `caab03f` before it.
- M2: later, in work on `craft-safe` with M1. `Body` does let go at half a breath. It may also be why `gather` fails about
  every second time under water; not checked.
- M1: done, `efe174b` and `caab03f` on `fabric`. One rule, `Items.kept`, for crafting, furnaces and plans; laid by hand where the
  book's click could take a wrong stack. `dev/tests/precious.ts` has the cases, also for F1 and F2.
