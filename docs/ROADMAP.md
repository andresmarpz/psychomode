# Roadmap

What comes next, in order. A finished item is deleted here; the git log has it.

## 2. The alpha

`0.1.0-alpha.1`. Its text is in `.github/release-notes.md`; `.github/workflows/release.yml` makes a draft of it, and has
never run. What is left before it is published:

- The full live suite, once, on the commit that is released: `making`, `things` and the tests of Materials, Organise,
  Areas, Find and Jobs have not run since the planner and `Turns` changed.
- The real jar in a real `.minecraft`, started by the launcher, with a real agent program.
- The jar for all systems, built and tried from that commit. It needs a run with macOS, and with that the user's word.
- The user's word on the version, on the text, and on where it is published. The repository is private: the links to the
  documentation work only for those who can see it.

## 3. Right

- The schematic builder finishes several different builds of 1000 blocks and more, compared block by block. It keeps one
  pillar per side instead of building a new one at each climb.
- Movement, taking over and the jobs on a local server with added delay, then beside the user's mods, before the Realm.
- The keeper harvests and plants in one flowing walk along the rows, instead of standing still at each few plants. It
  runs for hours on a real base, beside friends and with a delay.
- Tests wait for the effect of a command instead of a fixed number of ticks, so that `things` and `ways` pass every
  time; `dev/game.mjs test` stops when a `save` is refused.
- Played on Linux and macOS: the jar works there, but so far only outside of the game.

## 4. Agents in the loop

A script reacts within a tick, an agent within seconds. So scripts keep doing the work, and the agent decides what they
can't: a new target, another plan, better code. The two can speak to each other:
`agent.ask` and `agent.tell` one way, the tools `answer` and `send` the other.

In this order. The history of runs is written on the branch `agents-loop`, but has never run.

1. **A memory of the world.** Kept for each world or server and dimension, shared by all scripts and agents. Places with
   a name, what was seen in chests and what failed where are there. Still to do: the bundled jobs try last what failed
   before (`memory.failed`, `failure` and `worked`). `store` stays for what belongs to one script. Everything in it can
   be out of date, so it has its time, and scripts look again before they rely on it. Only what the player could have
   seen: no ores behind walls.
2. **Events that wake an agent** are there. Still to do: a run in which the agent that was woken is a real model.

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

With [Tear](https://github.com/anomalyco/tear), in `dev/tear` and `native/tests/wire.rs`: the wire format in Rust, alone
and through Java and the engine together, that every way the planner finds can be walked, and who holds the character.
Still to do: that each question of a script ends exactly once: by an answer, in time by `otherwise`, or with the
script.

## 6. Polished

Read once for simplicity what `agent/`, `script/`, `engine/`, `native/`, `act/` and `nav/` hold; the rest is read.
