# Handoff: speed (faster test games)

The user: "How can we speed up all these threads? so that hillclimbing here and testing is faster." Of the list agreed
(a faster clock, saved worlds, fewer restarts, replaying path searches without the game, one engine build for all copies,
low priority), all but the replay were begun.

## On the branch

Off `main` at `e62f477`, 13 commits behind it when it stopped. One WIP commit, `d4b56e1`:

- `Pace.java`, `ClockMixin`, `FrameMixin`: `/dev speed <times>`. Above 1x the player follows the server's tick count, so
  a busy machine makes a test slower, not different. Head turns are scaled to match. The hidden game draws 5 frames a
  second (`-Dpsychomode.fps=0` draws as usual).
- `Checkpoints.java`: `/dev save <name>` and `/dev load <name>`, the world and `run/psychomode/store`.
- `dev/game.mjs`: `up` starts Java directly, not through Gradle, and skips the restart when only scripts changed; `speed`,
  `save`, `load`, `test speed=4`; OpenGL; below-normal priority.
- `build.gradle`: `cargoBuild` is cacheable, and `launchFile` writes the game's command line. `gradle.properties`:
  `org.gradle.caching=true`, `org.gradle.priority=low`.

`main` has since changed `build.gradle`, `dev/game.mjs` and `dev/tests/scripts/check.ts` too: merge `dev/game.mjs` by
hand.

## Verified

- 19.2, 80.3 and 55.6 ticks a second at 1x, 4x and 8x, measured before the player followed the server's ticks.
- `things` and `ways` took 144 s and 112 s at 1x, 34 s and 30 s at 4x. `calls`, `edges`, `internals`, `making` and
  `plugin` passed at 4x.
- Checkpoints within one session: save 1.2 s, load 4.6 s. Only that it said "loaded" was checked.
- `up` with nothing changed: 12 s. The Rust cache, with `native/target` moved away in the same copy.

## Not verified

The Rust cache from another copy; a checkpoint loaded after a new start; one saved halfway through a build; fights and
long path searches at 4x (the planner's time limits are in real time); paths on macOS and Linux.

## Risks

Test setup only. `/dev load` deletes the world folder named by `psychomode.world` in that game folder: run it in test
folders only. Never put the dev classes into the user's mods. `org.gradle.priority=low` starts a second daemon, and a
low-priority compile on a full CPU took 23 minutes.

## Next

1. Merge with `main` by hand, then the full suite at 1x and at 4x; what lands must pass at 1x.
2. Check a checkpoint for real: save halfway through a build, restart, load, compare blocks and inventory.
3. Replay path searches from saved terrain in unit tests.
