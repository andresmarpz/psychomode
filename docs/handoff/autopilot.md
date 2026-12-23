# Handoff: autopilot (trading hall)

Goal: jobs for a shared base that take a goal and can be stopped at any point (see `docs/AUTOPILOT.md`). Materials and
organising chests are on `main`. This branch adds the third job: a villager trading hall that builds stalls, gets, moves
and breeds villagers, and changes lecterns until every wanted enchantment is held at the wanted level and price, then
locks each by one trade.

## On the branch

Off `main` at `7901657`. Four commits:

- `d32b552` README: the jobs.
- `0246b54` (WIP) stage A: wishes, odds, stalls, and changing lecterns (`hall.ts`, `trades.ts`, tests); makes
  `Getter.tool` and `scan` in `base.ts` public.
- `f5ccf84` `Sight.java` aims at points that stay hit when the hand is off by a hair, and not behind an entity. This
  changes every block action of the mod; it casts more rays per candidate point, at a cost not measured.
- `27055cb` (WIP) stages B and C: building stalls, luring, breeding.

## Verified

- `trades.ts`: node tests for reading wishes, odds against a simulated librarian (within 8 %), stall geometry, and room
  for a row.
- Stage A, live on a hall set up by commands with 6 villagers: 3 of 4 books held after 86 looks in 307 s, and kept after
  a stop.

## Not verified

- Stages B and C never ran in the game. That villagers walk into an open stall by themselves was read in the game's
  sources (`AcquirePoi`, `GoToPotentialJobSite`, `AssignProfessionFromJobSite`), not seen.
- `Sight.java` has had no Java tests, `gradlew build` or other live tests since.
- Price limits, a hit that can't be paid, unsellable books, a death and a restart.

## Broken or unfinished

- The hall keeps crafting lecterns, at every start too. Guess: drops left in or behind the lectern hole, or spare
  lecterns stored and fetched again.
- About 3.5 s per look: 45 ticks at a station, the rest in fetching and crafting trips.
- Luring: a villager takes the job within 2 blocks of the lectern, likely still in the gateway, and `push()` then walks
  against him. Villagers beyond about 48 blocks or without a clear way are not fetched; the job gives up after 3 minutes.
- The overlay's percentage jumps while `Getter` shows its own progress.
- Not written: buying from known villagers (`Sources.buy` in `plan.ts`), a live test, docs for the hall.

## Risks

The hall breaks the lectern of every librarian in the trade area that has not traded, a friend's too, and its offers are
gone. Keep it out of any build until it is done.

## Decisions

- Lock a librarian with 24 paper for an emerald where possible, else by buying the book. A hit that can't be paid keeps
  its lectern and is reported. Lecterns are noted in the memory before they are broken, so they come back after a stop.
- Stalls in pairs with lecterns side by side, so one spot serves two. A fence gate and no ceiling: a ceiling has nothing
  to be placed against in survival, and a gate is too high to jump.
- Villagers are lured by lecterns, not carried in minecarts. Two stay outside to breed while there are too few.

## Next

1. Land `f5ccf84` alone, after `gradlew build` and the full live suite.
2. Run stages B and C; expect to fix luring and pushing first.
3. Find where the lecterns go, then measure the time per look again.
4. Stops, death, price limits, a hit that can't be paid, breeding (a young villager takes 20 minutes to grow).
5. A live test and docs for the hall, then `main`.
