# Handoff: `harvest`

The keeper harvests and plants a field in long walks along its rows, instead of standing still at each few plants. Parked
for after the alpha, together with the form of `player.mine` that takes a list. Not for `main` as it is.

## What is there

- `act/Sweep.java`, and `player.mine(at[], { tool, patience })` in `PlayerApi` and `api.d.ts`: breaks many blocks in one
  sweep of the view, each as soon as it is within reach, also while `goTo` walks past. Holds the button only while the
  crosshair is on a block of the list. Blocks that need a tool nobody has are left out and counted in `left`. `agents`
  agreed to the form.
- `fields.ts`: `lanes()` splits a field into rows, `along()` walks them while the hands work, `inRows()` harvests two rows a
  walk and plants one, from the row beside it. The old loop that stands still takes what is left. A bare place gets what its
  longer row grows.
- `dev/bench/motion.ts` has a job `harvest`: 160 wheat round two holes with water.

## Verified

- Node tests pass.
- `Sweep` by itself, 1x: two rows of 18 wheat at walking pace, 36 of 36 in 94 ticks, the view never swung back.
- Planting by itself, 1x: one row from the row beside it 16 of 18 in passing, at most 21 degrees a tick; two rows 20 of 36.

## Measured before the last changes

The whole job on 80 wheat, 1x: 80 of 80, but 75 to 91 s, the pace of the old way (160 in 164 s), with 45 to 64 jumps of the
view. A trace gave the causes: 15 s of running after single drops between harvest and planting, 33 s of the old loop for 13
missed plants, sprinting ahead of the hands, a target held for as long as the patience lasts, and rows taken out of order.

All five are changed in the last commit, which has **never run in the game**.

## Next

1. `up fps=0`, then the job `harvest` of `dev/bench/motion.ts` with this `fields.ts` and with the one on `main`.
2. The new camera of `agents`, if it is on `main` by then: some of the jumps are the camera's own.
3. Then the live test `keeper` at 1x, and that no farmland is lost.
