# Handoff: speed (faster test games and builds)

This thread is a fork of the builder and safety thread (the one in `Default Project\psychomode`, branch `safety`).
That thread went on by itself; its later work is not described here.

## Goal

The user's words: "How can we speed up all these threads? so that hillclimbing here and testing is faster", and to the
list I proposed: "Let's do most of them, actually."

The list was: 1. run the test game's clock faster, 2. start tests from saved worlds, 3. restart less, 4. test more
without Minecraft (replay path searches from saved terrain), 5. compile the Rust engine once for all copies, 6. low
priority, so the user's own game comes first. Also one shared launcher. Number 4 was not started.

## Where it is

- Directory `C:\Users\andres\Documents\psychomode-speed`, branch `speed`.
- Last commit `7d50d8c`, pushed to `origin/speed`. It is one WIP commit on top of `dbd7b3e`. Nothing is uncommitted.
- Not merged, and no other thread uses it. When I stopped, main was 13 commits ahead of `dbd7b3e`.
- Main has since changed `build.gradle`, `dev/game.mjs` and `dev/tests/scripts/check.ts`, which I changed too. Expect
  conflicts, most of all in `dev/game.mjs`, where I rewrote `up` and `test`.
- My test game and my Gradle daemon are stopped.

What is in the commit:
- `src/dev/.../Pace.java`, `mixin/ClockMixin.java`, `mixin/FrameMixin.java`: `/dev speed <times>`. The player follows
  `/tick rate` above 20. At any speed but 1 it does exactly the ticks the server has done. Head turns are scaled to
  match. The hidden game draws 5 pictures a second (`-Dpsychomode.fps=0` draws as usual).
- `src/dev/.../Checkpoints.java`: `/dev save <name>` and `/dev load <name>`, the world plus `run/psychomode/store`.
- `dev/game.mjs`: `up` starts Java directly instead of through Gradle, and skips the restart when only scripts changed;
  new `speed`, `save`, `load`, `test speed=4`; OpenGL enforced; below-normal priority.
- `build.gradle`: `cargoBuild` can be cached; the `launchFile` task writes the game's command line to `run/`.
- `gradle.properties`: `org.gradle.caching=true`, `org.gradle.priority=low`.
- `dev/tests/scripts/check.ts`: the arena keeps the player in spectator mode until the floor is there.

## Done and verified

All in the live hidden test game unless it says otherwise. The code was uncommitted then and went into `7d50d8c`.

- Clock: measured 19.2, 80.3 and 55.6 ticks a second at 1x, 4x and 8x. 8x was short of 160 on a busy machine. This was
  before the player was tied to the server's ticks; the rate was not measured again after that.
- Time saved: `things` and `ways` together took 144 s and 112 s at 1x, 34 s and 30 s at 4x. The whole suite took 159 s
  at 4x, with failures (below). There is no complete 1x run of the whole suite to compare with.
- Checkpoints within one session: save 1.2 s and load 4.6 s; the first try, in a fresh world, took 15.2 s and 28.1 s.
  I only checked that it said "loaded", not that blocks, inventory and store came back the same.
- `up` with nothing changed: 12 s, no restart. Forced restart: 83 s in all, on a busy machine.
- Rust cache: with `native/target` moved away in the SAME copy, `cargoBuild` was `FROM-CACHE` and the DLL was there.
- Low priority: Windows showed priority 6 for the game's `java.exe` and `cmd.exe`.
- OpenGL: the log said "Using graphics backend OpenGL" after the launcher change.
- Tests at 4x: `calls`, `edges`, `internals`, `making` and `plugin` passed in the last full run.

## Done but not verified

- Reuse of the Rust build by a DIFFERENT copy. I told the user that a clean copy had reused it; that was wrong, it was
  the same copy with its output moved away.
- Loading a checkpoint after a new start of the game. The player had a random name at each start until I set
  `--username Tester`; I saw that in the launch file, not in a loaded world.
- The automatic second start when a brand-new folder comes up with Vulkan.
- Checkpoints of a half-finished schematic build, which was the reason for having them.
- macOS and Linux paths in `dev/game.mjs`.
- That the release jar of this branch has no dev classes. Nothing in the packaging was changed.
- Fights at 4x, and long path searches at 4x (the planner's time limits are real time, not ticks).

## Broken or unfinished

- `things` and `ways` pass or fail from run to run, at both speeds:
  - `ways`, "climbs with blocks and comes back": `[111,8,20,...]`, so it got up but 8 scaffold blocks stayed. Failed in
    both 1x runs and in one of three 4x runs. So the faster clock is not the cause. It may be fixed on main by now;
    I didn't look.
  - `things`: the elytra flight, boat, fishing and sleeping failed in the first 4x run; boat, fishing and sleeping in
    the second; all passed in the third. At 1x: 13 failures in one run, none in the next. My filter didn't show which
    13. Best guess: the tests wait a fixed few ticks after a command, and a busy server is later than that.
- Before the player was tied to the server's ticks, 4x failed often: the server was up to 453 ticks behind.
- Replaying path searches from saved terrain (number 4) was not started.
- `up` builds while the old game still runs from the same class folders. I saw no harm, but a class loaded late could
  be the new one.

## Risks in a real world

- This branch only changes the test setup. None of it is meant for the build the user installs.
- Never put the dev classes or a dev jar into the user's mods folder: they contain the faster clock and world replacing.
- `/dev load` deletes the world folder named by `psychomode.world` in that game folder and copies the checkpoint over
  it. Only run it in a test folder.
- I did nothing that makes the mod safer or riskier on a Realm. For the builder, guard and other scripts, see the other
  handoffs. As of `dbd7b3e` I knew of no complete 1:1 schematic build.

## How to run and test it

In PowerShell, in the directory above:

    $env:JAVA_HOME="C:\Program Files\Eclipse Adoptium\jdk-25.0.5.10002-hotspot"
    $env:Path+=";C:\Program Files\nodejs"
    node dev/game.mjs up            # add "again" to force a restart
    node dev/game.mjs test speed=4 things ways
    node dev/game.mjs save base
    node dev/game.mjs load base
    node dev/game.mjs down

Traps:
- `test` sets the speed back to 1 at the end. After an aborted run, set it with `node dev/game.mjs speed 1`.
- `org.gradle.priority=low` makes Gradle start a daemon of its own beside the normal one. On a full CPU a low-priority
  compile gets very little: the first build of this copy took 23 minutes.
- Java does not follow an `@file` inside an `@file`; `launchFile` therefore drops Loom's nested one.
- The tool shell moves commands to the background after 10 minutes; use its background option for full suites.

## Decisions and why

- 4x is the default for `test`, because 8x was out of CPU. The rule in the launcher's help is that what goes to main
  must also pass at `speed=1`.
- The player follows the server's tick count instead of its own timer, so that a busy machine makes a test slower and
  not different.
- OpenGL is enforced at every start: two test games crashed with "6s timeout reached when waiting for VK semaphore" on
  Vulkan. The user's game was not affected, and Windows logged no display driver error.
- The game starts without Gradle, so that no daemon is tied up for as long as it runs.
- Gradle's build cache instead of one shared Cargo target folder, as copies with different engine sources would
  overwrite each other's DLL and wait for each other's lock.

## Lessons

- A new test folder came up on Vulkan, against a standing rule, and ran that way until I read the crash report.
  Rule: check the log for the graphics backend right after the first start of any new test folder.
- I measured the CPU use of processes one after another and got more than the machine has. Rule: take both samples of
  all processes at once, and check that the sum is possible.
- I started a full Rust build while other threads were compiling: 23 minutes. Rule: one heavy build at a time.
- I claimed more for the Rust cache than I had tested. Rule: say exactly what was run, "same copy" or "other copy".
- My output filter hid the names of 13 failed checks. Rule: write the full test output to a file, filter for display.
- I ran the suite at 4x before I had a baseline at 1x, so I could not tell old failures from new ones. Rule: baseline
  first.
- From before the fork: scratch files in a shared temp folder were overwritten by another thread (`t1.ts` to `t9.ts`).
  Rule: each thread has its own subfolder, and tests worth keeping go into `dev/tests`.
- From before the fork: `execSync` with a pipe around Gradle hung for ten minutes, as the daemon keeps the pipe open.
  Rule: send Gradle's output to a file.

## Next steps, in order of value

1. Merge `speed` with main by hand, keeping main's additions to `dev/game.mjs`. Then run the full suite at 1x and 4x.
2. Make `things` and `ways` steady: wait for the effect of a command instead of a fixed number of ticks.
3. Check a checkpoint for real: save halfway through a schematic build, restart, load, compare blocks and inventory.
4. Check the Rust cache from a second copy with the same engine source.
5. Replay path searches from saved terrain in unit tests.
