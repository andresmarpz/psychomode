# Their pathfinder and ours

`ai.AStar3D` (their `packages/game/ai/path.blood`, `find_path` and `find_path_fly`, used by `packages/agent/bot`)
beside `marrow/packages/pm_nav`. Read at their `08ab657c`, measured 2026-12-24.

| | Theirs | Ours |
|---|---|---|
| Moves | 4 ways, up 1, drop up to `max_drop`; fly or swim in 6 | 8 ways, jump, leap a gap, fall, swim up, climb, doors, dig, pillar, bridge; no flying |
| Costs | 1, step up 1.5, drop 1 + depth | also danger, water, trampling, placed blocks, dig time |
| Path | cheapest (the fix below keeps that) | greedy: a little longer, found sooner |
| Goal | one cell | any rule, "as much as possible from there" |
| Limits | grid of at most 2^31 cells, `max_expansions` | a most of nodes |
| Not reached | always the path to the closest node, `reached` and `exhausted` | a part only when it gets 3 closer |
| Memory | 16 bytes a cell of the box, reused, no allocation once warm | a map of visited nodes, allocates |
| World | the caller fills one byte a cell: solid or not | a trait read on demand; kinds, floor height, dig time, unloaded |

## Faults found

1. **Fixed, in a commit to send them**: the straight-line estimate searched most of the rectangle between start and
   goal. A goal 60 blocks away along both axes on flat ground ran out of the default 4096 expansions (furthest before:
   59, after: 189, the largest tried). Proven by a test that fails on their code.
2. **Not a fault, but a trap**: the grid has no body height. A raw grid lets a player through a hole one block high.
   Closing each cell that has a solid above it gives exactly the right paths for two blocks, and nothing says so.

## The same terrains

101 x 101 (first row 64), grids closed for two blocks, release, median of 7, one computer in use. Expansions / µs /
waypoints. Theirs is after the fix, with the budget raised so that it finishes.

| Terrain | Theirs before | Theirs after | Ours |
|---|---|---|---|
| Flat, 60 diagonally | 3837 | 120 / 13 / 121 | 61 / 63 / 60 |
| Flat, 90 straight | 90 | 90 / 12 / 91 | 91 / 87 / 90 |
| Two-high posts | 8338 | 6320 / 812 / 197 | 493 / 428 / 119 |
| Walls with gaps | 8920 | 8840 / 643 / 1353 | 8300 / 7297 / 1276 |
| Hills | 10191 | 10174 / 1655 / 199 | 5174 / 4486 / 132 |
| Goal shut in | 8927 | 8927 / 865 / none | 8927 / 6866 / part |

Per node theirs is 3 to 10 times faster. Ours looks at fewer nodes where greed pays, and its paths are a third shorter
in steps because it walks diagonally. Theirs also needs the whole box filled first, which is not in these times.

## What to offer them, smallest first

1. The estimate (done: branch `fix/astar-open-ground` in the clone, text in `issues/pr-paths.md`).
2. Say in the doc comments of `find_path` and `GotoGrid` how to close a grid for a two-high body. Documentation only.
3. Diagonal steps with no corner cutting, off unless asked for, as they change which moves a caller gets back.
4. An optional cost byte for each cell (keep away from lava, rather not through water), none by default.
5. More cell kinds (water, ladder, door). It needs the block facts first, and is where their solver would grow into a
   second one: ask them before building it.

Not worth offering: digging and building on the way, jobs with goals, the greedy weight. They are ours to keep for now.

## Not verified

Nothing ran in the game. Lag, a world filled from the real client and their bot following these paths are untested.
