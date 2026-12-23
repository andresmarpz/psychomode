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
