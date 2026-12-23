# Handoff: agents-loop (roadmap section 4)

The user asked: "How are we baking agent intelligence into this? aside from agents writing Psychoscript ofc. Is there a
callback() or periodic input so the agent can re-target or like update to keep hillclimbing and improve the task? how
does it read game state and know where things are etc? how are we playing pairing with Code Mode?" The answer is section
4 of `docs/ROADMAP.md`.

## On the branch

Off `main` at `b5aff0b`. One WIP commit, `8d54451`, of 31 files, written before anything was run:

- `agent.ask` and `agent.tell` for scripts (`agent/Questions.java`, `api/AgentApi.java`); the tools `answer` and `send`;
  `run` and `status` return early on news (questions, tells, a death, the controls, the end).
- `structuredContent` and `outputSchema` for `run`, `status`, `answer` and `send`. A failed script is no longer
  `isError`, on purpose.
- `retarget` for `gather`, `guard` and `wall`, with checked options; `player.halt()`.
- The last 20 runs of each script (`psychomode/runs/`, `scripts.history`, `status` with `history`).
- What is in chests moved from `lib.ts`'s `store` to the shared `memory`, in the format of `base.ts`; this edits
  `base.ts` and `organise.ts`. The memory is written at most once a second and when leaving the world.

## Not verified

Only Java compiles and the scripts type-check. It raised the native ABI from 2 to 3 in `lib.rs`, as `main`'s type
check did for other changes: after the rebase the ABI needs 4, and the engine must be built again. No unit, Tear, proxy
or live test ran. The proxy test's list of tools lacks the new ones. Item 5, events that wake
an agent, is not written.

Suspicions from reading it, none reproduced:

- What an agent was told is kept once per script (`TOLD` in `Tools.java`), not per agent: with two agents, one may never
  see a question's line in the log.
- `wall.ts` after a `retarget` may take down, as scaffolding, a block in a cell of the first plan, leaving a hole.
- Code run without a `name` is replaced by the next such code, so an agent that forgets `name` stops its own long job.

## Decisions

- `agent.ask` needs both `seconds` and `otherwise`, so no script stands around because nobody listens. It is not
  `ui.ask`, which asks the player.
- Only news wakes an agent: ordinary log lines would cost a turn of the model each.
- An answer or an order never moves the character while the player has the controls.
- Pushed events need a limit of a few a minute, or a script dying in a loop starts agents without end.

## Next

Split it into one slice per roadmap item, each with its test and commit: ask and answer (with a Tear model of
`Questions`: each question ends exactly once), early return, `send` and `retarget`, results as data, history, chests in
memory. Then run `making`, `bundled` and `autopilot` live, since the scripts were rewritten. Then connect the proxy to
OpenCode and do one real job from Code Mode.
