# Autopilot

Jobs that take a goal ("all materials for this schematic", "these chests in order", "a librarian for each of these
books"), work out a plan from what the world is like, carry it out, check the result, and can be stopped at any moment.
The player starts them from the panel, an agent with `run` and the same options. An agent turns sentences into options;
the scripts themselves decide everything by rules, the same way every time.

## One idea: look, plan, do one thing, look again

A job keeps no list of what it has done. It keeps its goal, and what it needs next follows from the world:

    need = goal - built - stored - carried - in the furnaces
    plan = steps from what there is to what is needed
    do the first trip of the plan, then start over

So stopping, a restart, dying, a player who takes something out or puts something in, and a step that failed are all the
same case: the next look sees it. Nothing is done twice because what was done is there. What a trip cannot do (no way,
nothing left) is remembered for this run only, and the next plan goes round it or reports it as missing.

## Layers

| File | What | Uses the game |
|---|---|---|
| `lib.ts` | Areas, and single steps: open, gather, craft | yes |
| `plan.ts` | From needs and stock to steps; order of stops | no, so it is tested by itself |
| `layout.ts` | Groups of items, rules, what belongs in which chest, and the way to get it there | no |
| `wishes.ts` | What there should always be, and which things in which chests that claims | no |
| `base.ts` | The stock, trips, furnaces, crafting, the job runner | yes |
| `sort.ts`, `fields.ts` | Bringing things where they belong, for `organise` and `keeper`; harvesting and planting | through `base.ts` |
| `areas.ts`, `materials.ts`, `organise.ts`, `keeper.ts`, `find.ts` | One script for each thing the player starts | through `base.ts` |
| `jobs.ts` | Lists jobs that were not finished and goes on with them | through `base.ts` |

### Areas

Nothing is broken, placed, opened or taken outside of areas the player has marked, each for a use:

- `storage`: look into chests, take from them and put into them; use the furnaces and crafting tables there, and put
  such a one down for a moment
- `gather`: take blocks out of the ground, cut trees
- `farm`: harvest what is ripe, and plant the same again
- `build`: place and break blocks of a build
- `trade`: talk to the villagers, and use their job blocks
- `keep out`: never, also where it overlaps another area

Walking is free everywhere, but walks never dig or build outside of `gather` and `build`. Without an area for something
a job says which one it lacks and goes on with the rest. Blocks are only looked for inside areas; ores only when in
sight, as everywhere in Psychomode.

Areas are kept for each single-player world, server and Realm. Worlds of one server behind the same address, such as a
lobby and a survival world, share them unless the server gives their dimensions other names: mark tightly there, and
look with `do=show` before a job. When the mod can't find what was marked here before, it says so in the chat
on joining.
### Stock

What is in each chest of the storage areas, remembered per world with the time it was seen, for all jobs together. A
chest is looked into when it is not known or was seen too long ago, and each time it is opened for something else. What
is remembered is a hint: when a chest holds something else than thought, it is corrected and the plan made again.

### Sources

For each item, cheapest first by an estimate of the work: in the inventory, in the stock, in a furnace of ours, crafted,
smelted, gathered in an area, bought from a villager whose offers are known. Costs go through the whole recipe graph, so
"hopper" ends in logs and iron ore. Recipes are read from the game, also those the player has not unlocked. What has no
source is missing, and reported as the thing the player would bring (iron ingots, not nuggets).

Only what can be finished is started: when iron is enough for 3 of 10 hoppers, chests are made for 3.

### Trips

Work is cut into loads that fit in the inventory. The chests of a load are visited nearest first, all that can be
reached from one spot without moving. Furnaces are filled before gathering and emptied when passing by. Things the
player carried when the job began are never put away.

### Runner

A job has a name, its options, a state and a progress. Before it starts it shows what it will do and what is missing,
and asks (`go`: ask, show, yes). It starts the guard for fighting and eating. After a death it goes back for its things.

## Jobs

1. **Materials**: a schematic, or a list of items. Done when all of it is in the storage area chosen, or carried.
2. **Organise chests**: rules such as `ores: mine; 2 stacks food: 10 64 -20; blocks: near crafting_table; rest:
   overflow`. What belongs in every chest is worked out first, then the way. It works when all chests are full, with two
   free slots. A tidy base stays as it is. At the end every kind is counted, and it says what differs.
3. **Keeper**: goes on for as long as it is let. Wishes say what there should always be, such as `2 stacks cooked food:
   pantry; 1 stack iron: 10 64 -20`; it gets what lacks as Materials does, once a quarter is gone, then empties
   furnaces, harvests and plants the `farm` areas, cooks what `smelt` names, and puts the rest where the rules of
   `order` say. Then it rests, and looks again after `look` minutes or when something is ripe or done. What the player
   carries does not count for a wish. `send` with `retarget` gives it new wishes while it runs; ones that make no sense
   are refused, and it keeps the old.
4. **Trading hall**: not on `main`, see below.

## The trading hall

Parked on the branch `autopilot`, cut from an old `main`: stalls from parameters or a schematic, villagers, then
lecterns until every wanted book is held at the wanted level and price. **Keep it out of any build until it is done**:
it breaks the lectern of every librarian in the trade area who has not traded, a friend's too, and their offers are
gone.

- **Shown**: reading wishes, odds within 8 % of a simulated librarian, and the geometry of stalls, by node tests.
  Changing lecterns, live, on a hall set up by commands with 6 villagers: 3 of 4 books held after 86 looks in 307 s,
  kept after a stop.
- **Never ran**: building stalls, luring, breeding, price limits, a hit that can't be paid, a death, a restart.
- **Broken**: it keeps crafting lecterns, likely as drops stay in or behind the hole. About 3.5 s for each look. A
  villager takes the job while still in the gateway, and the job then walks against him; those beyond about 48 blocks
  aren't fetched.
- **Decided**: a librarian is locked by 24 paper for an emerald where possible, else by buying the book. Lecterns are
  noted in the memory before they are broken, so they come back after a stop. Stalls in pairs, lecterns side by side, so
  that one spot serves two; a fence gate and no ceiling, as survival has nothing to place that against. Villagers are
  lured by lecterns, not carried; two stay outside to breed while there are too few.
- **Next**: bring it up to `main`, run stalls and luring, find where the lecterns go, then the rest, a live test and
  docs. Its change of `act/Sight.java` has landed as `297b9f5`.

## Tests

`plan.ts` and `layout.ts` have tests that run without the game (`node --test src/test/scripts/*.test.ts`). Whole jobs
run there too, in `game.ts`, a small stand-in for the game: hundreds of random bases, stopped at random ticks and with
deaths, and at the end everything must be there and nothing done twice. It knows nothing of ways and walls, so
`dev/tests/autopilot.ts` runs the jobs live, on a base it sets up by commands.