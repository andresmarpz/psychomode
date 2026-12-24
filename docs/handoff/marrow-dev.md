# marrow-dev: the test game with Marrow

`node dev/game.mjs marrow build` and `marrow up [dry] [now]`. No game with Marrow was ever started.

Verified: the build on the pinned commit (141 s, 119 s again), with a patch and without it again, that it leaves a
hand-edited clone alone, `up dry`, that `up` refuses today's jar, and `node --test dev/marrow.test.mjs` (5 pass).

They need `BLOOD_HOME` and `LLVM_HOME` (the folders with `bin/blood.exe` and `bin/clang.exe`), `JAVA_HOME` (JDK 25),
`git` on the PATH, and the client, libraries and assets of the version that Loom put into the Gradle caches.

## What the start waits for

`marrow up` refuses unless `marrow-agent-core.jar` has both halves of what hides the window: the agent's patch of SDL, and
the check that ends the start when the patch did not happen (`HIDES` in `dev/marrow.mjs`). That is a look into the jar,
not a proof that it works: whoever starts first does it while nobody plays, and watches for a window.

## Missing for the other commands

- `down`: `marrow down`. The process is found by `games(<run>/marrow/game)`; ask it to quit first (Marrow's agent writes
  its port and token to `.marrow/control.json`), then kill that id, then `give('game')` with `me` set to that folder.
  Until then a started game has to be stopped by the id that `up` prints; plain `down` leaves it alone.
- `run`, `status`, `script`, `watch`, `stop`: there is no Psychomode on Marrow yet, so no `psychomode/agent.json`.
- `shot`: the same, or `GET /screenshot` of Marrow's agent (not tried).
- `test`: needs `run`, and what `src/dev` gives the Fabric game: `dev speed`, `save`, `load`, `home`, `join`, `quit`.
- A test world of its own: `up` copies `run/saves/psychotest`, which only a Fabric game can make.

## Not verified

Everything from the start of the process on: that vanilla 26.4.1 starts with these arguments, that the world opens without
a question, the lines `up` looks for in the log (`Tester joined the game`, `HostCoreAgent.premain failed`), the variables
set on the command line, and that the failure path stops its own process.
