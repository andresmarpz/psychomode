# Handoff: base autopilot (thread "autopilot")

Written 2026-12-23, about 06:20. My context was summarised once on the way, so older facts come from that summary; where I can't tie something to a commit, I say so.

## Goal

What the user asked for (from my summary, close to their words but not a verbatim quote): an intelligent, fast, versatile autopilot for a shared base, as goal-driven jobs that can stop and resume at any point, in this order:

1. Get all materials for a schematic or a list of items.
2. Organise chests by rules ("ores here", "building blocks by the crafting table", "keep 2 stacks of food in this one").
3. A villager trading hall: build it, get, move and breed villagers, change lecterns until every listed enchantment is held at the wanted level and price, and lock each by one trade.

Also asked: smooth human-looking movement, batched actions, no needless walking or turning, progress in the overlay, startable from the panel and by an agent over MCP, nothing hardcoded (no schematic, base or coordinate), never lose an item, never touch others' builds or chests, never attack players, pets, golems or villagers. Test only in the debug world. They dislike narration of code and tests.

## Where it is

- Directory `C:\Users\andres\Documents\psychomode-autopilot`, branch `autopilot`, last commit `03f515d`, clean, pushed to `origin/autopilot`.
- 4 commits ahead of main, 3 behind (`066d786`). No file was changed on both sides, so I expect no conflicts (not tried).
- Jobs 1 and 2 are on main since `3cebf94`. **Job 3 is not on main.** A build from main has no trading hall job, only main's own simple `librarian.ts`.
- The 4 commits:
  - `e24d769` README: the jobs. Docs only.
  - `ffd2f00` WIP: hall stage A (changing lecterns), `trades.ts`, tests; makes `Getter.tool` and `scan` in `base.ts` public.
  - `2c415ce` `Sight.java`: aims at points that stay hit when the hand is off by a hair, and not behind an entity. Affects every block action of the mod.
  - `03f515d` WIP: hall stages B and C (building stalls, luring, breeding).
- Stopped by me: the run loop, my test game (it quit by itself; I did not check the saved world) and its launcher. Gradle daemon 18288 is still up: it served my folder 37 times and `Default Project\psychomode` 8 times, so it is not only mine. No automations or subagents were running that I know of.

## Done and verified

All live checks were in the debug single-player world. Unless noted, on commits up to `3cebf94`; I did not record the exact commit per check.

- **Materials** (`materials.ts`, `plan.ts`, `base.ts`)
  - Node: planner tests, and whole jobs in the stand-in game `src/test/scripts/game.ts` with random stops and deaths.
  - Live: a mixed list in 272 s (first version 805 s); random stops; a death (armor and shield put back on); a game restart; `into`; extra furnaces taken down again; worn-out tools replaced; 200 sand + 300 cobblestone exactly.
- **Organise chests** (`organise.ts`, `layout.ts`, `find.ts`)
  - Node: as above.
  - Live: 694 items in 28 s with every item accounted for, also with 4 stops and a death; `near`, `here`, `one`, amounts and special items.
- **`dev/tests/autopilot.ts`**, live: ALL OK in 221 s. All 30 node tests and `gradlew build` passed then.
- **`trades.ts`**: 4 node tests pass at `03f515d`: reading wishes, odds against a simulated librarian (within 8 %), stall geometry, finding room for a row.
- **Hall stage A**, live at `2c415ce`, on a hall set up by commands with 6 villagers: 3 of 4 books held after 86 looks in 307 s. After one stop it kept those 3 and went on. I ended that run for this handoff, with the 4th book not found.

## Done but not verified

- Hall stages B and C at `03f515d`: type check and node tests of the pure part only. **Never run in the game.**
- That villagers walk into an open stall by themselves: read in the 26.4.1 sources (`AcquirePoi`, `GoToPotentialJobSite`, `AssignProfessionFromJobSite`), not seen.
- `Sight.java` in `2c415ce`: seen to fix aiming at a lectern. No Java tests, no `gradlew build` and none of the other live tests since. It casts extra rays for each candidate point; cost not measured.
- Hall: price limits, a hit that can't be paid, unsellable books, death and game restart: not run live.
- A schematic as input for Materials: ran live and reported what is missing, but never to the end with the final code.
- Anything with lag, on a real server, or with other players near: never tested.
- Jobs 1 and 2 with main's newer `guard.ts`, `lib.ts`, `Planner.java` and `Turns.java` (after `3cebf94`): not tested by me.

## Broken or unfinished

- **The hall keeps crafting lecterns.** Symptom: "crafting 1 lectern" at 285 s and 430 s, and at every start. Known: drops used to fly out through the open back behind the lectern. `03f515d` adds a wall there, but the measured hall had none. Guess: drops left in the lectern hole or behind it. Not ruled out: spare lecterns being put into chests and fetched again at each start.
- **About 3.5 s per look.** In a trace without fetching, one station takes about 45 ticks: 20 to 22 to turn and open, 21 to mine. The rest of the time goes into fetching and crafting trips. Better pickup of lecterns is the first lever.
- **The overlay percentage jumps** (75, 50, 100, 75) as `Getter` shows its own progress inside the hall job. Cosmetic.
- **Luring: likely trouble.** He gets the job within 2 blocks of the lectern, so probably while still in the gateway; `push()` then walks against him until he is inside. Untested. He may also come out before the gate shuts.
- **Villagers beyond about 48 blocks or without a clear way** are not fetched; the job gives up after 3 minutes and says so. Idea, not written: lead them with a lectern put down again and again.
- **Not written:** buying from known villagers in `Sources.buy` (`plan.ts`), a live test for the hall, docs for it in `docs/AUTOPILOT.md` and the README.

## Risks in a real world

- **Do not use yet: Trading hall (`hall.ts`).** It breaks the lectern of every librarian in the trade area who has not traded, also a friend's, and that villager's offers are gone. It is not on main; leave it out of the build.
- **Materials and Organise go by areas, not by owner.** All chests inside a `storage` area are opened and rearranged. If a friend's chest is in there, it gets sorted too. Mark areas tightly and use `keep out` for others' things.
- **Organise moves everything.** Nothing was lost in my tests, but nobody else ever opened or changed a chest meanwhile, and there was never lag. First use on the Realm: one small area with a few cheap chests, with `go` on ask or show. Stopping midway leaves goods in the inventory; starting it again puts them away.
- **Materials digs.** In a `gather` area it takes away layers and leaves a hole. Never mark an area with anything built in it. It also puts up furnaces and tables in storage areas for a while; they stay if it is stopped and not started again.
- **Death:** it goes back for the things, up to 3 times. On a Realm the way back may be long, and things vanish after 5 minutes.
- **Server view:** container clicks, digging and turning are regular and go on for long. The hall opens, breaks and places every few seconds. I don't know how a Realm or other server treats that, and no rate limit was tested. The friends should know and agree.
- **`Sight.java` is on `autopilot` only.** It changes the aim of all block actions; merge it only after the live tests pass with it.

## How to run and test it

In PowerShell, in the worktree:

```
$env:JAVA_HOME="C:\Program Files\Eclipse Adoptium\jdk-25.0.5.10002-hotspot"; $env:Path+=";C:\Program Files\nodejs"
cmd /c "node --test src/test/scripts/trades.test.ts 2>&1"    # one node test file
cmd /c .\gradlew.bat build                                    # all tests and the jar
node dev/game.mjs up                                          # hidden test game, about 60 s
node dev/game.mjs test autopilot                              # live test of jobs 1 and 2; arguments not re-checked today
node dev/game.mjs down                                        # stops only this folder's game
```

Helpers, not in the repo: `%TEMP%\opencode\autopilot`
- `check.cmd` type check; `sync.cmd` copies scripts into the running game. Run both from that folder.
- `node pm.mjs run <file.ts> <wait> <name>`, `script <name> 'k=v|k=v' <wait>`, `status`, `stop`, `shot <png>`.
- `$env:SCRIPT='hall'; node cuts.mjs 'k=v|k=v' <seconds> <least> <most>` runs a job with random stops; `900 900` means none.
- `setup.ts` builds the test base. `hallset.ts` adds a hall with 6 villagers, but still places by `s.front`, which `row()` no longer has: **it is broken since `03f515d`**. `stallset.ts` makes a yard with 4 loose villagers and materials for stages B and C; it was never run.

Next test for the hall: `setup.ts`, `stallset.ts`, then `script hall 'stalls=4|go=yes' 300`.

Traps: an open screen blocks hand actions. Kill leftover mobs before a test. Read a screenshot only after its command finished. Don't `sync` while `cuts.mjs` runs, as the next restart picks up the new code. Without `MouseMixin` and `WindowMixin` the game takes the user's mouse.

## Decisions and why

- **One loop: look, plan, one trip, look again.** No list of finished steps, so a stop, restart and death are the same case.
- **Whose items:** `JobRecord.own` is what the player carried at the start; all above it is the job's. Never put away or use up `own`.
- **`plan.ts`, `layout.ts`, `trades.ts` never ask the game anything,** so they run in node.
- **`walk()` digs only inside gather areas.** `NoWay` ends a job when the storage can't be reached, so it doesn't try forever.
- **Lock a librarian with 24 paper for 1 emerald when possible,** else by buying the book. A hit that can't be paid keeps its lectern and is reported.
- **Lecterns are noted in memory before they are broken,** so they come back after a stop.
- **Stalls in pairs, lecterns side by side:** one standing point serves two, without a step.
- **Fence gate, no ceiling:** a ceiling has nothing to be placed against in survival; a gate is 1.5 high, so he can't jump it.
- **Luring by lectern, not minecarts:** no iron, no rails. The rail code was removed; it was never in use.
- **Two villagers stay outside while there are too few,** to breed.

## Lessons

- **I planned minecarts and wrote and tested a rail router, then found that villagers walk to a lectern by themselves.** Rule: read the mob's own behaviour in the sources before designing machinery around it.
- **I designed a stall ceiling that can't be placed in survival,** and did not notice because the test hall came from `/setblock`. Rule: whatever a job must build, build it once by the job's own means before depending on the design.
- **I changed the hall script three times for "could not get the crosshair" before measuring.** A 40-line probe that logged the crosshair each tick showed the cause at once: aiming at the very rim of a block. Rule: at the second identical failure, log what the game sees; don't edit again.
- **I patched a file with an index taken before a replacement** and cut a comment in half. Rule: take positions after the last change, and run the test at once.
- **I started a 25-minute run in the only test game,** and stages B and C could not be tried meanwhile. Rule: long runs last, or while nothing needs the game.
- **Three commits stayed local and main moved on by 3.** Rule: push the branch after each commit.
- **I committed a change to shared Java (`Sight.java`) after only the hall had used it.** Rule: shared code needs the full build and all live tests before anything is built on it.
- **The first Materials version worked, but took 805 s instead of 272 s.** Rule: trace where the ticks go as soon as something works.

## Next steps, in order of value

1. For the build: use main without `autopilot`; run `node dev/game.mjs test autopilot` on current main, as jobs 1 and 2 were not tested with its newer guard, planner and turns.
2. Test `2c415ce` (`Sight.java`) with `gradlew build` and all live tests, then merge it alone.
3. Run hall stages B and C with `stallset.ts`; expect to fix the luring and pushing first.
4. Find where the lecterns go, then measure the time per look again.
5. Hall: stops, death, price limits, an unpayable hit, breeding (a little one needs 20 minutes to grow).
6. Live test, `docs/AUTOPILOT.md` and README for the hall; then main.
7. Organise and Materials with lag and a second player changing chests.
8. Buying from known villagers in the planner.
