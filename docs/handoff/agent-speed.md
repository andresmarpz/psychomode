# agent-speed

An agent's calls no longer wait for polling, for several visits to the game's thread, or for the next frame. The
numbers are in `docs/BENCHMARKS.md`, "How fast an agent controls the game".

## Commits

They were measured on `e27007c`, before the rebase; the names in brackets are those of the measured ones.

1. `19662c9` builds of test games wait for their turn. Only `dev/game.mjs`; used in all runs here, no test of its own.
2. `4693386` (`1cb5531`) the bench `dev/bench/agent.mjs` and its measuring points in `src/dev`.
3. `9b1bb95` (`4c3e868`) a waiting call is answered after the turn or tick that changed something.
4. `419d755` (`c9dc00a`) one visit to the game's thread for each call. `send` and `answer` without time to wait still
   wait for the script's next turn, at most 0.25 s, so that its reaction is in the reply.
5. `af76485` (`db2ac05`) the same code with the same files in the scripts folder is type checked once.
6. `e0aa6d2` (`9f952e5`) this work is done while the game waits for its next frame too. Last, so that it can be left
   out.

## Verified

- On `e0aa6d2`: live tests `takeover`, `calls`, `asks` and `internals` at 1x; unit tests `WaitsTest`, `CheckedTest`,
  `ScriptTest` and `WakeTest`.
- On `9f952e5`, for commit 6: 2827 calls while the world was left and joined 4 times; all 2120 visits came from the
  wait after a frame of the game's own loop. Frames a second are the same with and without it, within 2.4 either way.
- A mixin that replaces the game's limiter: the game started, and `run` was answered. No times: that limiter only let
  32 to 35 frames a second through, and the bench asks for 40.

## Not verified

- A window that is really minimised. The bench lets the game's own limiter wait as it does then, at 10 frames a
  second.
- Vsync, and no limit at all: the game does not use its limiter there, so calls should wait for a frame, as with
  commit 5.
- Real mods that change the limiter, such as Sodium. A limiter that only changes how the game waits was not tried
  either.
- Commits 3 and 4 were not measured one by one, only 3 to 5 together and 3 to 6 together.
- A quiet computer: every run had other games and builds beside it.
- The whole live suite, a Realm, and other systems than Windows.

## Worth repairing, the biggest first

The gains are guesses from the parts that were measured.

1. **The type check** is most of what is left of a `run`: 13 to 34 ms in the median. `native/src/check.rs` makes a new
   program each time, with the library of TypeScript and `api.d.ts` read again. Keeping those parsed might save half
   or more of it. Everything of a check lives in one memory region that goes with it, so this is no small change.
2. **A check that takes 10 s is given up, and the script runs unchecked.** Three did on a full computer. In one of 578
   ms the whole game got 234 ms of the processors, so it mostly waited; for the ones of seconds that was not measured.
   No gain in time, but the agent should be told that its code was not checked.
3. **`status` of everything** lists the scripts folder on the game's thread: 4.5 ms against 0.5 ms for one script.
   Keeping the list would save about 4 ms, and give them back to the frame.
4. **`docs`** takes 24 to 54 ms and **`screenshot`** 100 to 157 ms. Agents call both seldom.

Not worth it: the proxy costs about 1 ms, compiling and starting a small script under 1 ms. Warming the checker up:
the first check after the start took 79 to 220 ms, but the next five were no faster on the same full computer.

## Next, for another thread

`node dev/bench/agent.mjs <case>` in a game started with `up fps=0`. `size` ran once, on an earlier state: a check
took about 15 ms for 1 KB, 28 for 10 KB and 35 for 50 KB. `reads`, `events` and `codemode` are written but have never
given a result.
