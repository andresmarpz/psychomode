# base: what is left of the API review

Kept for the thread `newcomer`, which takes part 2 of the review: `api-review/` beside it is code to run. Delete both
when it is done. The names of the API (points 4 and 6) are settled: `api.d.ts` says at its top what `block` and `state`
mean everywhere.

## Part 2 of the review: ten first scripts

`api-review/` has ten small scripts, written from `api.d.ts`, `FIRST-STEPS.md` and `README.md` alone, and `driver.ts`,
which plays each in a scene of its own and then makes about 75 mistakes to see whether the errors help. **None of it has
run**: it waited for the game when the names of the API were decided. They have the new names since, and pass the type
checker but for `bridge.ts`, whose empty list has no type. To run it: `up`, copy the ten to `api/` in the scripts folder
of the test game, then `node dev/game.mjs run <driver.ts> 540`; look for `TRY` and `WRONG` in the log.

What writing them showed already:

- `farmer.ts` has the fault that the README's example had: it mines from where it can see the plant, and what drops
  stays there, so there is nothing to plant. **Nothing in the API or its docs says that drops have to be walked to.**
  `mine` should say so. This is the likeliest trap for a first script.
- `smelter.ts` finds the result in slot 2 only because `container.put` lists the slots; `take` and `state` don't.
- `bridge.ts` had to work out the direction from `yaw` with a sine. There is no way to ask which way the player faces.
- `breeder.ts` can't tell whether an animal took the wheat: `interact` gives true for the click.
- `crafter.ts`: `plan` says that a table is needed, but finding a free place for one is left to the script.
