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
| `lib.ts` | Single steps: open, gather, craft | yes |
| `plan.ts` | From needs and stock to steps; what goes in which chest; order of stops | no, so it is tested by itself |
| `base.ts` | Areas, the stock, trips, furnaces, crafting, the job runner | yes |
| `areas.ts`, `materials.ts`, ... | One script for each thing the player starts | through `base.ts` |
| `jobs.ts` | Lists jobs that were not finished and goes on with them | through `base.ts` |

### Areas

Nothing is broken, placed, opened or taken outside of areas the player has marked, each for a use:

- `storage`: look into chests, take from them and put into them; use the furnaces and crafting tables there, and put
  such a one down for a moment
- `gather`: take blocks out of the ground, cut trees
- `build`: place and break blocks of a build
- `trade`: talk to the villagers, and use their job blocks
- `keep out`: never, also where it overlaps another area

Walking is free everywhere, but walks never dig or build outside of `gather` and `build`. Without an area for something
a job says which one it lacks and goes on with the rest. Blocks are only looked for inside areas; ores only when in
sight, as everywhere in Psychomode.

### Stock

What is in each chest of the storage areas, remembered per world with the time it was seen, for all jobs together. A chest
is looked into when it is not known or was seen too long ago, and each time it is opened for something else. What is
remembered is a hint: when a chest holds something else than thought, it is corrected and the plan made again.

### Sources

For each item, cheapest first by an estimate of the work: in the inventory, in the stock, in a furnace of ours, crafted,
smelted, gathered in an area, bought from a villager whose offers are known. Costs go through the whole recipe graph, so
"hopper" ends in logs and iron ore. Recipes are read from the game, also those the player has not unlocked. What has no
source is missing, and reported as the thing the player would bring (iron ingots, not nuggets).

Only what can be finished is started: when iron is enough for 3 of 10 hoppers, chests are made for 3.

### Trips

Work is cut into loads that fit in the inventory. The chests of a load are visited nearest first, all that can be reached
from one spot without moving. Furnaces are filled before gathering and emptied when passing by. Things the player
carried when the job began are never put away.

### Runner

A job has a name, its options, a state and a progress. Before it starts it shows what it will do and what is missing, and
asks (`go`: ask, show, yes). It starts the guard for fighting and eating. After a death it goes back for its things.

## Jobs

1. **Materials**: a schematic, or a list of items. Done when all of it is in the storage area chosen, or carried.
2. **Organise chests**: rules such as `*_ore: ores; food 128: kitchen`. The whole target layout is computed first, then
   the moves, in loads. The sum of every kind before and after must be the same, or it stops and says what differs.
3. **Trading hall**: stalls from parameters or a schematic, villagers, then lecterns until each book is held.

## Tests

`plan.ts` has tests that run without the game (`node --test src/test/scripts`). The rest is tested live in the test
world: a base is set up by commands, the job runs in survival, and the result is counted by commands.
