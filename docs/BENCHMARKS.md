# Benchmarks

Whole jobs in survival in the test game, by the job's own means. Each has a script in `dev/bench`. Compare only rows
with the same job and clock speed. Rows marked "before" were measured by the first threads, without a script to repeat
them.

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
| 2026-12-23 | the same, with open blocks first | 12 cobblestone without `dig` in six places, `gather.ts` | 6 and 5 of 6 places | 56, 54 | 0 | 1x | two runs, on average; first after 10 and 11; the one on a steep slope once stopped at 5 of 12 |
| 2026-12-23 | `665a5cc` | Field of 160 wheat, harvested and planted again, `fields.ts` | 160 of 160 | 164 | 0 | 1x | stands still at each few plants; all farmland left |

Some commits were measured before they were rebased, and have another name on `main`: `7040e6b` and `530b993` landed as
`cba7135`, `665a5cc` as `766da64`, `ffe1c3c` as `a6abada`, `1cb5531` as `7042e0a`, `db2ac05` as `e411e60`, `9f952e5` as
`6efd0c1`, `73334de` as `2e15105`, `12888a0` as `ddfff1e`, `6097eb3` as `b5f27d2`.

## A long build again and again

`dev/bench/schematic.ts` saves the world once a minute as `bench0` to `bench3` in turn, and as `benchstuck` where it
stops. `node dev/game.mjs load` one from before the fault and run it with `resume=true`: a minute instead of six. A load
comes back to the same phase of the job, not to the same block: the same checkpoint once ended whole and once with 58
blocks left. So run it several times, and never take one good run for a repair. Then make a scene of a few blocks in
`edges` or `ways` that fails without the repair: those showed causes within minutes that whole houses had hidden for
hours.

## How it moves

What a watcher sees, measured in each frame by `dev/bench/motion.ts`, at 1x in a game started with `up fps=0`; fewer
than 50 frames a second are no result. `film=true` keeps pictures instead, of which `dev/bench/clips.mjs` makes clips. A
frame of 4 ms after a hitch of 33 ms counts as a jump that nobody sees: look at the frames in `run/motion/` first.

- **Fastest**: the highest speed of the view. **Jumps**: how often that speed changed by more than 300 degrees a second
  within a 60th of a second. **Hardest**: the highest acceleration, in thousands of degrees a second each second.
- **Back**: how often the view went 3 degrees one way and back again within 0.3 s.
- **Lock**: of the time the nearest monster moved across the view, how much the view kept to one point of it within half
  a degree.
- **Short keys**: movement keys held for under 3 ticks, of all presses. **Stops**: stood still for 2 ticks or more
  between two steps, with no menu open and nothing to dig or place.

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
| 2026-12-25 | `92c4ecd`, before | Guard, two zombies, 9 health | 6 | 5.7 to 8.3 | 540 to 595 | 10 to 13 | all 0 | 5 to 10 | 0 to 11 % | all of 2 to 8 | 0 to 3 |
| 2026-12-25 | `6097eb3`, the view keeps its height | Guard, two zombies, 9 health | 12 | 5.6 to 8.6 | 333 to 675 | 9 to 16 | all 0 | 1 to 4 | 0 to 12 % | all of 1 to 12 | 1 to 4 |
| 2026-12-25 | `92c4ecd`, before | Guard, a skeleton, 9 health | 11 | 3.3 to 6.6 | 119 to 274 | 4 to 9 | all 0 | 3 to 6 | 1 to 19 % | 0 to 3 of 0 to 7 | 0 to 3 |
| 2026-12-25 | `6097eb3`, the view keeps its height | Guard, a skeleton, 9 health | 12 | 3.3 to 5.2 | 136 to 258 | 4 to 10 | all 0 | 0 to 2 | 0 to 15 % | 0 to 2 of 0 to 10 | 1 to 2 |
| 2026-12-25 | `92c4ecd`, before | Wall, 8 by 4 | 6 | 13.9 to 14.6 | 717 to 734 | 10 to 24 | 0 to 1 | 17 to 21 | 0 % | 7 to 11 of 27 to 29 | 4 to 5 |
| 2026-12-25 | `12888a0`, row by row | Wall, 8 by 4 | 6 | 12.7 to 13.7 | 715 to 717 | 9 to 14 | all 0 | 14 to 20 | 0 % | 6 to 10 of 19 to 30 | 3 to 4 |

The rows of 2026-12-25 come from one game, old and new in turns, with the processor full. Runs under 50 frames a second
and fights that were lost are left out.

Tried on the same day and taken out again, as no difference showed (`Back` within the spread of the runs): `guard`
looking at 0.6 of a monster's height while it waits, and staying with one monster until another is clearly nearer. The
nodding came from the strike itself, which followed each hop of a struck monster.

Who wins, by `dev/bench/fights.ts` at 1x, 10 fights of each kind for the guard of `92c4ecd` and that of `73334de` with
the view of `6097eb3`, in turns: 38 of 40 both. Old: one zombie 10, two 9, skeleton 9, creeper 10. New: 10, 9, 10, 9.

## How fast an agent controls the game

Measured by `dev/bench/agent.mjs` through `psychomode-mcp.exe`, at 1x in a game started with `up fps=0`. Milliseconds
from the call to its answer, median / worst of 50 calls, or of 30 at 10 frames a second, which is what the game draws
when it is minimised. Other games and builds ran beside it, so the worst are partly theirs; "busy" is the processor's
median. The proxy costs about 1 ms of it, compiling and starting a small script less than 1 ms.

| Date | Commit | Frames | Busy | `run` of `1` | of it the type check | `run` that waits a tick | `status` | `send` | `answer` |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-23 | `1cb5531`, before | 60 | 100 % | 92 / 485 | 40 | 163 / 557 | 38 / 504 | 48 / 141 | 34 / 70 |
| 2026-12-23 | `1cb5531`, again | 60 | 89 % | 63 / 200 | 17 | 128 / 508 | 17 / 204 | 44 / 55 | 29 / 58 |
| 2026-12-23 | `db2ac05`, without work between frames | 60 | 98 % | 45 / 465 | 26 | 66 / 268 | 15 / 65 | 16 / 47 | 14 / 31 |
| 2026-12-23 | `9f952e5`, with it | 60 | 91 % | 51 / 446 | 34 | 47 / 205 | 8 / 27 | 4 / 16 | 3 / 40 |
| 2026-12-23 | `1cb5531`, before | 10 | 99 % | 336 / 804 | 74 | 261 / 570 | 65 / 102 | 265 / 298 | 172 / 267 |
| 2026-12-23 | `1cb5531`, again | 10 | 65 % | 266 / 302 | 12 | 263 / 310 | 69 / 118 | 262 / 300 | 165 / 200 |
| 2026-12-23 | `db2ac05`, without work between frames | 10 | 98 % | 70 / 152 | 22 | 71 / 201 | 70 / 148 | 60 / 119 | 64 / 101 |
| 2026-12-23 | `9f952e5`, with it | 10 | 98 % | 22 / 73 | 10 | 71 / 459 | 6 / 19 | 13 / 163 | 11 / 83 |

What work between frames costs the picture, on `9f952e5`: three times 4 seconds each with and without it, in turns.

| Most frames a second | Meanwhile | Frames a second without / with | 99 % of frames came within, ms |
|---|---|---|---|
| 60 | nothing runs | 58.1 / 57.9 | 32.5 / 32.3 |
| 60 | a script reads the world in each frame | 57.6 / 57.1 | 37.0 / 40.3 |
| 60 | the same, and an agent calls without a break | 57.2 / 57.5 | 38.9 / 39.4 |
| 120 | nothing runs | 112.6 / 113.3 | 24.4 / 19.1 |
| 120 | a script reads the world in each frame | 109.9 / 110.9 | 26.9 / 26.8 |
| 120 | the same, and an agent calls without a break | 114.4 / 116.8 | 19.1 / 12.9 |
