# Handoff: builder, movement safety, release-jar tests

Times are from the night of 2026-12-22/23. "Test game" is a real 26.4.1 client in a single-player world.
Nothing here was ever tried on a server, a Realm or with lag.

## Goal, in the user's words
- "Build Psychomode completely end to end, test it in a debugging Minecraft instance in a single player world. Export a final usable mod ready to be distributed and loaded into my real Minecraft version."
- "Ensure you're not hardcoding this schematic particularly, but just improving the self-driving scripts only."
- Build a litematic 1:1 with scaffolding, fast, in order, gathering what is missing; movement smooth, like a real user.
- Any movement key gives the user control at once. Test games must not bother them ("Why is my fucking mouse being 'stolen'").
- My share lately: `schematic.ts`, not dying at heights, hidden test games, the jar outside Gradle and beside the user's mods.

## Where it is
- Directory: `Documents\Default Project\psychomode`, branch `safety`, remote is called `github` (not `origin`).
- Last commit `159b59b` (WIP), pushed to `github/safety`. Based on main `7913e49`; 2 commits ahead of main, 1 behind (`066d786`).
- Not on main: `21a1763` (hopper depth, giving up steps that get nowhere, takeover test) and `159b59b` (WIP).
- In the WIP commit: running water over nothing is `Kind.DANGER`; reflexes in `Body` (sneak at edges, swim up below half breath) also while a script waits between actions; `goTo({ avoid })`, used by the builder to keep scaffolding out of planned cells.
- `build\libs\psychomode-1.0.0+26.4.1.jar` (3,819,443 bytes, sha256 starts 1C7291221E177CAC) was built 06:17 from exactly the WIP sources; Gradle build and unit tests passed. It is not a release candidate.
- The local `main` branch in that directory is old (`f9842c4`); ignore it.

## Done and verified
Live tests are in `dev/tests`. "clean2" is a game started without Gradle, with the jar and copies of the user's mods.
- Test games are hidden and leave the mouse alone (`823a846`): window sampled 384 times, never visible, never in front. That the mouse grab was the cause was read in the game's code, not observed; the user then said "Perfect".
- `edges.ts` ALL OK in clean2 at the WIP sources: leaps between single blocks 20 up, staying on a platform in a current, digging down from a leaning position, floor put up under a target, climbing out of hoppers, last block of a kind used up, eating and mining with its own chest open, coming up for air.
- `takeover.ts` ALL OK at the WIP sources: w, a, s, d, space, shift take over within 3 ticks, everything is let go, H gives back.
- `ways.ts` ALL OK at the WIP sources. `things.ts` ALL OK at the sources of `21a1763` before its rebase, `making.ts` at those of `dbd7b3e` before its rebase; neither was rerun after the merge with `7913e49`.
- The jar starts outside Gradle with only Fabric API, Loader 0.20.1, Java 25 (at `f108410`), and beside Sodium, Iris, Lithium, Litematica, malilib, MiniHUD, Tweakeroo, Jade, MouseTweaks, sorted, horse-stats (all later runs). The three mods it replaces were left out: jsmacrosce, mcpfabric, minecraft-mcp.
- Litematica placements are read with position and rotation (one placement, rotated 90).
- No dev classes in the release jar (listed once, around `823a846`; not checked again).
- `schematic.open(...).supports`: 16, 32 and 0 for the three test files; the 16 were built and their signs held.

## Full builds of the 149-block farm (133 solid, 14 water, 2 lava), from nothing
| Sources | Best | Ended by |
|---|---|---|
| before `77c7d98` | 47 | `goTo` said it had arrived when it had not |
| during `77c7d98` | 136 | fell off in a current (dead); a later run could not get down for water |
| `dbd7b3e` | 133 in 263 s | hopped in a hopper for 12 minutes |
| `21a1763` | 137, then 140 when started again | drowned in the farm's own waterfall |
| WIP `159b59b` | not run | |

**No schematic has ever been finished 1:1.** No block-by-block comparison has been made.

## Done but not verified
- `avoid` in `goTo`: compiles, no test, effect on the builder not measured.
- Waterfalls as `DANGER`: covered by the current tests, not by a farm build. It may close ways that worked before.
- Reflexes while a script waits: tested in still water and a slow current only.
- Lava placing in this farm, removal of scaffolding at the end, the final summary: never reached.
- The 1067-block farm: lower half (about 540) was right at an older commit; upper half never.
- Water freezing: the test world has `random_tick_speed 0` because the arena is in a snowy biome. In a cold biome the builder's water would turn to ice; nothing handles that.
- My old 29-check tour (`t2.ts`) passed at `f108410` and is lost; which of its checks `dev/tests` lacks was not compared.

## Broken or unfinished
1. **Builder does not finish** (see table). Next thing to run is the farm with the WIP sources.
2. **NoPath within 2 ticks near running water** (at 310–331 s of the 137 run, several times, then it went on by itself). Ruled out: the length of the search. Guess: the start cell lies in running water. With `DANGER` this may be better or worse.
3. **Too many trips.** About 70–100 s per water trip with four buckets, 100 s of "moving the scaffolding" when `spare` runs low because every climb builds a new 25–30 block pillar. Idea: keep one pillar per side and reuse it.
4. **First leaps in `edges.ts` failed with NoPath** in one run, right after a farm had stood in the same world; the next runs passed. Guess: leftover running water. Not proven.
5. A hard stop of the test game loses the world since the last autosave, so "continue the half-built farm" only works in a game that is still running.

## Risks in a real world, with friends on a Realm
Do NOT use yet:
- **`schematic.ts` anywhere near existing builds.** With `clear: ask` it asks only about blocks where the plan has air. A block that differs from the plan ("wrong") is mined WITHOUT asking, whoever's it is, chests included; their contents then lie on the ground.
- **Its `chests` option (default 24, plus half the build's size).** It opens and takes from every chest, barrel and trapped chest in range. It has no idea whose they are. Set `chests` to 0.
- Water and lava schematics: it pours both, and it is where the deaths happened.
- Anything unattended at a height.

What can go wrong otherwise:
- Death by falling or drowning loses the inventory. Four causes were found and fixed in one night by running one more build; assume there are more.
- Stopped halfway, scaffolding stays. The builder remembers it only per build and per game folder; other scripts do not. It also leaves `supports` standing on purpose and says so.
- With `place`, `goTo` puts dirt or cobblestone wherever the way needs it, also on other people's land. `dig: true` digs through anything in the way.
- Fetching water scoops source blocks within 48–64 blocks: a friend's pond or farm too. Sources inside the plan are left alone unless they refill.
- Script-made clicks and turns go through normal key input, no crafted packets, but steady placing with fast turns looks like a printer mod to a watching friend. Rate: `placesPerSecond` in the settings.
- Lag is untested. Placing and menus assume quick answers; blocks that the server takes back count as "Refused" after 10 tries.
- Takeover works in single-player at 3 ticks or less; not verified on a server.
Safer first use: walking, eating, looking at things, with the user watching and a hand on the movement keys.

## How to run and test
PowerShell, `.ps1` files blocked, commands over about 32K characters fail.
```
$env:JAVA_HOME="C:\Program Files\Eclipse Adoptium\jdk-25.0.5.10002-hotspot"; $env:Path+=";C:\Program Files\nodejs"
cmd /c ".\gradlew.bat build devClasses --console=plain > build.log 2>&1"
```
My tools are in `%TEMP%\opencode`, own copies in `main\`; run them from `%TEMP%\opencode`:
```
$env:PM_RUN="<that folder>/clean2"          # with forward slashes
node main\relaunch.mjs "$pwd\clean2"        # build, new jar, fresh scripts, hidden game, waits for the world
node main\pm.mjs run <repo>/dev/tests/edges.ts 170
node main\mktrace.mjs clean2\psychomode\scripts\schematic.ts   # optional: builder that logs its choices
node main\loop.mjs 1 540                    # arena s1.ts, recorder, whole farm; KEEP=1 continues in the same game
node main\pm.mjs status schematic | stop | shot file.png
```
`dev/game.mjs` in the repo does the same for the Gradle game; I did not use it.
Traps:
- `making.ts` needs over 260 s; a wait of 200 s looks like a hang.
- A dead character fails every later test. Respawn first.
- `execSync` on Gradle waits for the daemon that inherited its output; write to a file instead.
- Wait for the old game to exit before deleting its folder.
- `eat()` returns false when not hungry; on peaceful the food bar refills.
- `clean.mjs` packs the dev classes into the mods folder; without them a test game shows its window and takes the mouse.

## Decisions and why
- Blocks whose support the plan lacks get one, which stays: in survival a wall sign cannot exist otherwise. Found by asking each block `canSurvive` in a world that holds only the plan, so nothing is hardcoded.
- The builder goes only for what can be placed now and is near it: far targets pulled the path search the wrong way.
- No leap over a deep drop when a block can be put across; jumps brake for where they will land.
- `goTo` with `place` no longer accepts "beside the target" when it could build a floor.
- Running water holds nobody up and does not count as catching a fall; only sources do.
- Reflexes never act while the player presses a movement key.
- Test games: hidden, silent, OpenGL, low settings (an NVIDIA Vulkan fault once crashed the user's real game).

## Lessons
- I opened visible game windows while the user was playing, for hours. Rule: anything on the user's desktop is hidden and silent from the first run.
- I shared a scratch folder with other threads and lost `t1`–`t9`. Rule: one scratch folder per thread; a test worth running twice is committed.
- I read results of tests run on a dead character, twice. Rule: every test sets up its own arena and checks that the player lives.
- My runner took "waiting" for the end and stopped good runs. Rule: end on a state that lasts, not on a word.
- I chained tests behind a build without stopping on failure and lost a run to a typo in a unit test. Rule: check the exit code before the next step.
- I cached running water per block state although it depends on the block below. Rule: cache only what depends on the key alone.
- I replaced "water" by "air" for waterfalls and so removed the rule that keeps heads out of water. Rule: when a kind changes, list every rule that used the old one.
- I told the other threads a push was going out before it had. Rule: announce after the push.
- Most bugs showed only in full builds in survival. Unit tests and short tours were green each time. Rule: one full real job per change to movement or the builder.
- A tick-by-tick recorder found each fall in one run; guessing before had not.

## Next steps, in order of value
1. Before any build goes to the user: make `schematic.ts` ask before it mines "wrong" blocks, never mine containers, and take only from chests the player has marked (the autopilot's areas may serve for that).
2. Run the farm with `159b59b`. If it finishes, compare 1:1 and commit that comparison as a test.
3. Merge `safety` into main, then rerun everything in `dev/tests` on the merged jar in clean2.
4. Try movement and takeover on a local server with added delay.
5. Reuse pillars; then the 1067-block farm; then water in cold biomes.

## Left running
My test game is stopped; no background jobs, subagents or automations. Two Gradle daemons (PIDs 3340 and 25880 at 06:19) may have been started by my builds, but their command lines do not say whose they are, so I left them.
