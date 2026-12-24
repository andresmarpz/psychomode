# Fabric

24 December 2026, `main` at `92c4ecd`; work goes on in the branch `fabric`. Live tests that pass whole: 25 of 26 on
`2cd5e0d`, all but `gather` (the stone under water); `ways`, `edges`, `builder` and `storing` again on `a85d99e`. The
whole suite has not run since.

| What | State | Shown by, or what is missing |
|---|---|---|
| Walking, with bridges and pillars | works | `ways`, `edges` on `a85d99e`. `edges` now and then fails at a closed door, only right after `ways` |
| Placing and building | works | `bundled`, `edges`; the wall once stopped at 20 of 32 at 1x |
| Chests and storing | works | `storing` on `a85d99e`; `sorting`, `chests` on `2cd5e0d` |
| Crafting | partly | `making`, `late` on `2cd5e0d`; may use up a named, enchanted or filled stack, see M1 |
| Smelting | works | `smelting`, `furnaces` on `2cd5e0d` |
| Eating, using, attacking | works | `bundled`, `things` on `2cd5e0d` |
| Fights (guard) | partly | won 18 of 18 test fights; at a drop with little health it is slain; spears are open |
| Taking over the controls | works | `takeover` on `2cd5e0d`; only simulated keys |
| Things: anvil, signs, books, brewing, fishing, boats | works | `things` on `2cd5e0d`; boat, fishing and elytra fail now and then |
| Schematics | partly | `saving` on `2cd5e0d`, `builder` (174 blocks) on `a85d99e`; a house of 1085 has not been whole at 1x (1075) |
| Whole jobs: keeper, autopilot, bundled | works | on `2cd5e0d`, on small test bases; hours on a real base not checked |
| Agents: tools, events, questions | partly | `asks`, `dev/wake.mjs` with a stand-in for the model; a real model handling an event not checked |
| Time per tick | works | idle 1.2 ms a second, walking 2.1 to 3.4, worst call 1.2 ms, once 24 (`dev/bench/cost.mjs`, `4277cd2`) |
| On a server | partly | own server at 0 to 300 ms, a second player at one chest; Realm, other people, anti-cheat not checked |
| How it looks | partly | walk and wall: no jumps, 720 degrees a second at most (`ffe1c3c`); nods in fights, turns back at walls |

## For the other version

- F1: laying by hand has the same danger as M1, or more. The game's recipe book skips damaged, enchanted and named
  stacks by itself (`Inventory.isUsableForCrafting`), but not filled ones. Our own laying picks by item alone and skips
  nothing: a recipe not learned yet, such as a dispenser, may take an enchanted bow. Read, not tried. Check which stacks
  yours picks, and what it counts as "enough".

## Taken over

- M2: later, in work on `craft-safe` with M1. `Body` does let go at half a breath. It may also be why `gather` fails about
  every second time under water; not checked.
- M1: in work on `craft-safe`. Read: true for filled stacks, not for named, enchanted or damaged ones, see F1.
