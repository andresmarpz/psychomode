# base: what is left of the API review

For the threads that take points 4 and 6 (the renames) and part 2 of the review. Delete this file and `api-review/`
beside it when they are done. Line numbers are of the commit that added this file, or a little off.

`clear()` in `lib.ts`, which leaves a tower standing when there are no blocks to climb with, has a thread of its own.

## Point 4: "block" is the bare id, "state" the text with properties

Decided: `world.block` and `world.state` stay. `find`, `target`, `ray` and the event `block` give both. `region.id`
becomes `region.block`, `region.at` becomes `region.state`. `player.state().block` becomes `player.state().at`.

Where it is made: `WorldApi.find` and `ray`, `PlayerApi` (`target`, and `"block"` in `state`), `Events.block`, `region`
in `native/src/prelude.js`; the stand-in `src/test/scripts/game.ts` has its own `find`, `state` and `region`.

**Uses that the type checker does not find**, as `block` stays a text and only means less. All `world.find`,
`player.target`, `world.ray` and `on('block')` in the bundled scripts, `dev/tests` and `dev/bench` were gone through:

- `lib.ts`, `chests()`: `!c.block.includes('type=right')` has to ask `c.state`. **This one breaks silently**: both
  halves of each double chest would count as chests.
- `base.ts`, ores in `gather` areas, and `librarian.ts`, the list of others' workplaces: `b.block.split('[')[0]` still
  works, and can be `b.block`.
- `dev/tests/things.ts`: "a line of sight" and "hears of a block that changes" test for names without properties, so
  they pass either way and prove nothing. Give them a block with properties.
- `region.at` is used once, in `dev/bench/schematic.ts`; `region.id` nowhere. The scripts read `palette` and `data`.
- The rest use only the position of what they found. `wall.ts`, `areas.ts` and `sort.ts` do so with `target()`.

**`block` that comes from elsewhere and is not touched by this**: `fields.ts` (its own lists), helpers and chests in
`base.ts` (bare ids that the scripts wrote).

**Decided too: what takes or gives properties is called `state`**, also in these. `player.place(at, state)` stays.
- `player.build([{ x, y, z, state }])`, and the same list for `goTo` with `build`
- `schematic.block()` and `blocks[].block` of `schematic.todo()`; `schematic.ts` reads `axis=` and `facing=` out of it
- `before` of the event `block` has properties now. By the same rule it is the bare id, and the text with properties
  needs a name of its own; that name is not decided.

`player.state().block` is a type error once it is gone, but not in `dev/agent.mjs` (twice, inside of texts), nor in
`dev/tests/*.ts` unless their types are checked. Look for `state().block` and for `block` taken out of
`player.state()`: `base.ts`, `lib.ts`, `schematic.ts`, `librarian.ts`, `materials.ts`, `dev/bench`, and `ways`,
`edges`, `calls`, `bundled`, `storing`, `internals`, `server/danger` and `scripts/child.ts` of the tests.

## Point 6: the options of goTo

Decided: `reach` -> `within`, `see` -> `touch`, `minutes` -> `seconds`; those for the builder (`build`, `avoid`,
`built`, `scaffolding()`) are marked as not stable. An option that there is not throws, so a forgotten one fails
loudly, but only where it runs.

- `minutes` -> `seconds` changes the number too: times 60. `ways` and `edges` have parts such as `0.3`.
- `aim` is given with `see` as well since `builder`: the block that the hand can get at from there. `clear()` in
  `lib.ts` needs it, so it is not only for `build`.
- `reach` and `minutes` are also options of functions in `lib.ts` (`fly`, `ride`), which are not `goTo`.
- `README.md` has a `reach` in its example.
- `agents` may change three lines in `fight()` of `guard.ts`, beside a `goTo`.

## Part 2 of the review: ten first scripts

`api-review/` has ten small scripts, written from `api.d.ts`, `FIRST-STEPS.md` and `README.md` alone, and `driver.ts`,
which plays each in a scene of its own and then makes about 75 mistakes to see whether the errors help. **None of it
has run**: it waited for the game when the decisions came. They are still in the API as it was, so `see`, `reach` and
`state().block` have to be changed first. To run it: `up`, copy the ten to `api/` in the scripts folder of the test
game, then `node dev/game.mjs run <driver.ts> 540`; look for `TRY` and `WRONG` in the log.

What writing them showed already:

- `farmer.ts` has the fault that the README's example had: it mines from where it can see the plant, and what drops
  stays there, so there is nothing to plant. **Nothing in the API or its docs says that drops have to be walked to.**
  `mine` should say so. This is the likeliest trap for a first script.
- `smelter.ts` finds the result in slot 2 only because `container.put` lists the slots; `take` and `state` don't.
- `bridge.ts` had to work out the direction from `yaw` with a sine. There is no way to ask which way the player faces.
- `breeder.ts` can't tell whether an animal took the wheat: `interact` gives true for the click.
- `crafter.ts`: `plan` says that a table is needed, but finding a free place for one is left to the script.
