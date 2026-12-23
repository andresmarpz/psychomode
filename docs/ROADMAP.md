# Roadmap

What comes next, in order. A finished item is deleted here; the git log has it.

## 3. Right

- The schematic builder finishes several different builds of 1000 blocks and more, compared block by block. It keeps one
  pillar per side instead of building a new one at each climb.
- `gather` keeps away from builds: it respects areas, or asks before it breaks blocks near what looks built.
- A limit for `player.chat` and `player.command`, before any agent plays where other people are.
- Movement, taking over and the jobs on a local server with added delay, then beside the user's mods, before the Realm.
- Tests wait for the effect of a command instead of a fixed number of ticks, so that `things` and `ways` pass every
  time; `dev/game.mjs test` stops when a `save` is refused.
- Native libraries for Linux and macOS.

## 4. Agents in the loop

A script reacts within a tick, an agent within seconds. So scripts keep doing the work, and the agent decides what they
can't: a new target, another plan, better code. Today it can only start a script, wait with `status`, and stop it. A
script can't reach the agent, `status` returns only when the script ends or the time is up, and a running script gets
new orders only when the agent runs a second one that calls `scripts.send`.

In this order; the first three make the loop, the others make it better. Items 1 to 3 and the history of runs are
written on the branch `agents-loop`, but have never run.

1. **A script asks the agent.** `agent.ask(question, data?, { otherwise, seconds })` gives the agent's answer, or
   `otherwise` when none came in time. Both options are required, so a script never stands around because nobody
   listens. The question shows in the overlay, and as an open question in `status`. The agent answers by its id with a
   new tool, `answer`; a late or second answer is refused and says why. `agent.tell(text, data?)` reports something
   worth waking up for without waiting. Not `ui.ask`, which asks the player.
2. **The agent hears of it at once, and can speak to a script.** `status` and `run` with `wait` also return when the
   script asks or tells something, dies, or the player takes or gives back the controls, and say which it was. Ordinary
   log lines do not wake it. A new tool, `send`, gives one running script an event, which it gets with `on(type, fn)`.
   Long bundled scripts listen for `retarget`, with new values for their parameters: `gather`, `wall`, `guard`.
3. **Results as data.** Tools also return `structuredContent` with an `outputSchema`: state, status, progress, new log
   lines, open questions, result, and the error with its name and line. Then Code Mode can use `result.placed` without
   taking text apart. The text stays for agents that read only that. `psychomode-mcp.exe` passes it on, and works from
   Code Mode in OpenCode, end to end.
4. **A memory of the world.** Kept for each world or server and dimension, shared by all scripts and agents: named
   places, what was last seen in which chest and when, and what failed where. `store` stays for what belongs to one
   script. The chests that `lib.ts` remembers move there. Everything in it can be out of date, so it has its time, and
   scripts look again before they rely on it. Only what the player could have seen: no ores behind walls.
5. **Events that wake an agent.** A question, a death, a script that failed or is stuck, or the end of a long job starts
   an agent that no session is waiting with. OpenCode's automations take events from MCP servers that push them. This
   looks like MCP's Events extension (`io.modelcontextprotocol/events`, protocol 2026-07-28, announced through
   `server/discover`; over stdio `events/stream` with `notifications/events/*`); read OpenCode's sources before relying
   on it. The agent proxy, `psychomode-mcp.exe`, may be the better place for it, as it outlives the game. Never more than
   a few in a minute, however bad things go. Events are numbered, so an agent can ask for all since the last it saw.

What this is for is getting better at a job: a script reports a measure of its own, such as blocks a minute, deaths or
what is left, the agent changes its parameters or its code, runs it again and keeps the better one with `save`. The mod
only has to give the numbers and keep the last runs of a script to compare: parameters, time, measure and error.

Done when these run in the test game, without a person:

- A script asks where to go on, gets an answer, and goes there; with nobody there, it takes `otherwise` in time.
- `gather` gets another block to look for while it runs, without a new start.
- Code Mode runs a script, reads its result as data, and runs it again with better parameters.
- What one script learned of chests is there for another, after a restart of the game too.

Text from the game stays data on all of these ways: chat, signs and names never become a question or an order by
themselves. While the player has the controls, an answer or an order changes what a script will do, not who moves.

## 5. Verified

With [Tear](https://github.com/anomalyco/tear), in `dev/tear` and `native/tests/wire.rs`: the wire format in Rust, that
every way the planner finds can be walked, and who holds the character. Still to do: the wire format through Java and the
engine together, and that each question of a script ends exactly once: by an answer, in time by `otherwise`, or with the
script.

## 6. Polished

Read everything once for simplicity; measure ticks and frames; run beside other mods and in a clean setup; CI; README.
