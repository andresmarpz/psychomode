# Benchmarks

Whole jobs in survival in the test game, by the job's own means. Each has a script in `dev/bench`. Compare only rows with
the same job and clock speed. Rows marked "before" were measured by the first threads, without a script to repeat them.

| Date | Commit | Job | Done | Seconds | Deaths | Clock | Note |
|---|---|---|---|---|---|---|---|
| 2026-12-23 | `66c47ec` | Iron farm, 149 blocks, from nothing | 133 of 149 | 263 | 0 | 1x | before; then stood in a hopper |
| 2026-12-23 | `7040e6b` | Iron farm, 149 blocks, from nothing | 140 of 149 | | 1 | 1x | before; started twice, drowned |
| 2026-12-23 | | Materials, a mixed list | all | 272 | 0 | 1x | before |
| 2026-12-23 | | Organise chests, 694 items | all | 28 | 0 | 1x | before |
| 2026-12-23 | `071ae20` | Iron farm, 149 blocks, from nothing | 43 of 149 | 341 | 0 | 1x | cold biome; stuck in a hopper |
| 2026-12-23 | `530b993` on `071ae20` | Iron farm, 149 blocks, from nothing | 136 of 149 | 650 | 0 | 1x | cold biome, aim before `297b9f5`; stuck, its water froze |
| 2026-12-23 | `530b993` on `071ae20` and the open door | Iron farm, 149 blocks, from nothing | 132 of 149 | 707 | 0 | 1x | the same |
| 2026-12-23 | `071ae20` | Hut, 174 blocks, from nothing | 62 of 174 | 279 | 0 | 1x | stuck at a door a step up |
| 2026-12-23 | `530b993` on `071ae20` | Hut, 174 blocks, from nothing | 170 of 174 | 355 | 0 | 1x | stuck at an open door |
| 2026-12-23 | `530b993` on `071ae20` and the open door | Hut, 174 blocks, from nothing | 170 of 174 | 319 | 0 | 1x | stuck: fetches a door that is there |
| 2026-12-23 | `fe458a1`, landed as `297b9f5` | Organise chests, `organise.ts` | 638 of 638 | 46, 47 | 0 | 1x | two runs, 29 menus |
| 2026-12-23 | `daee314` | Materials, `materials.ts` | 116 of 116 | 497, 469 | 0 | 1x | two runs, 80 menus |
| 2026-12-23 | `537dad5` | House, 1085 blocks, `schematic.ts` | 1075 of 1085 | 1014 | 0 | 1x | 2 trips; failed, no way to the last cobblestone; snow fell |
| 2026-12-23 | scripts of `8118434` | 12 cobblestone without `dig` in six places, `gather.ts` | 3 of 6 places | 78 | 0 | 1x | on average, 120 when never; first after 46; searched ways to buried stone |
| 2026-12-23 | the same, with open blocks first | 12 cobblestone without `dig` in six places, `gather.ts` | 6 and 5 of 6 places | 56, 54 | 0 | 1x | two runs, on average; first after 10 and 11; the slope at -3988 136 2510 once stopped at 5 of 12 |
| 2026-12-23 | `665a5cc` | Field of 160 wheat, harvested and planted again, `fields.ts` | 160 of 160 | 164 | 0 | 1x | stands still at each few plants; all farmland left |

## How it moves

What a watcher sees, measured in each frame by `dev/bench/motion.ts`, at 1x in a game started with `up fps=0`; fewer than
50 frames a second are no result. `film=true` keeps pictures instead, of which `dev/bench/clips.mjs` makes clips.

- **Fastest**: the highest speed of the view. **Jumps**: how often that speed changed by more than 300 degrees a second
  within a 60th of a second. **Hardest**: the highest acceleration, in thousands of degrees a second each second.
- **Back**: how often the view went 3 degrees one way and back again within 0.3 s.
- **Lock**: of the time the nearest monster moved across the view, how much the view kept to one point of it within half a degree.
- **Short keys**: movement keys held for under 3 ticks, of all presses. **Stops**: stood still for 2 ticks or more between
  two steps, with no menu open and nothing to dig or place.

| Date | Commit | Job | Runs | Seconds | Fastest | Hardest | Jumps | Back | Lock | Short keys | Stops |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-23 | `aea811c` | Walk with turns, steps and a gap | 3 | 22.7 to 22.9 | 1324 | 39 to 44 | 6, 7, 6 | 10, 10, 11 | 0 % | 19, 18, 19 of 52 | 2, 3, 1 |
| 2026-12-23 | `ffe1c3c`, softer turning | Walk with turns, steps and a gap | 3 | 22.9 to 25.3 | 720 | 10 to 15 | 0, 0, 0 | 13, 12, 12 | 0 % | 17, 16, 15 of 47 to 49 | 1, 1, 2 |
| 2026-12-23 | `aea811c` | Wall, 8 by 4 | 3 | 15.3 to 17.0 | 1471 | 43 to 47 | 16, 17, 16 | 20, 17, 22 | 0 % | 14, 12, 14 of 30 | 4, 4, 4 |
| 2026-12-23 | `ffe1c3c`, softer turning | Wall, 8 by 4 | 3 | 14.0 | 720 | 10 to 12 | 0, 0, 0 | 17, 18, 19 | 0 % | 11, 11, 11 of 29 | 4, 4, 4 |
| 2026-12-23 | `aea811c` | Gather 9 logs | 3 | 14.8 to 15.6 | 1039 | 24 to 31 | 6, 5, 2 | 1, 1, 0 | 0 % | 1, 3, 2 of 13 | 0, 0, 0 |
| 2026-12-23 | `aea811c` | Organise 6 chests | 3 | 18.0 to 18.5 | 1344 | 39 to 44 | 17, 17, 17 | 0, 0, 0 | 0 % | 7, 8, 6 of 37 | 0, 0, 0 |
| 2026-12-23 | `aea811c` | Guard, two zombies, 9 health | 6 | 5.5 to 5.8 | 857 | 20 to 26 | 3, 2, 2, 1, 7, 3 | 9, 8, 9, 12, 7, 11 | 0 to 8 % | all of 2 to 4 | 1, 1, 1, 2, 1, 3 |
| 2026-12-23 | `aea811c` | Guard, a skeleton, 9 health | 3 | 3.6 to 5.8 | 134 | 4 | 0, 0, 0 | 5, 3, 5 | 0 to 2 % | 1 of 5, 2 of 9, none | 1, 2, 1 |
