# Handoff: agent intelligence (design of roadmap section 4)

This thread was a fork of the infrastructure thread. It answered a question, wrote section 4 of `docs/ROADMAP.md` and
nothing else. It wrote no code and ran no game. The code for section 4 was written by the infrastructure thread; what is
said about it here comes from reading it, not from running it.

## Goal

The user, in their words:

> How are we baking agent intelligence into this? aside from agents writing Psychoscript ofc. Is there a callback() or
> periodic input so the agent can re-target or like update to keep hillclimbing and improve the task? how does it read
> game state and know where things are etc? how are we playing pairing with Code Mode?

Then: "Let's ensure we add these to the roadmap, with details."

## Where it is

- Directory: `C:\Users\andres\Documents\psychomode`, shared with the infrastructure thread.
- My only commit: `d00112a` (docs/ROADMAP.md), on main and pushed. Nothing of mine is uncommitted or in WIP.
- The code for it: `7fe63d5`, a WIP commit of the infrastructure thread on branch `agents-loop`, pushed to
  `origin/agents-loop`, not on main. When I looked, the main checkout had `agents-loop` checked out, not `main`.
- main was at `066d786` then. It has the old six tools and none of section 4.
- I started no processes, automations or subagents, so there was nothing to stop.

## Done and verified

- Roadmap section 4 is written and pushed (`d00112a`). It is a text; there was nothing to test.

## Done but not verified

- That the design works. No part of it has been tried with a real agent.
- The implementation in `7fe63d5`. Its own message says: only Java compiles and the scripts type-check; the native
  library was not rebuilt (its ABI is now 3, so an old one is refused); no unit, live or proxy test was run.

What that commit covers, by reading:

| Roadmap item | In `7fe63d5` |
|---|---|
| 1. `agent.ask`, `agent.tell`, tool `answer` | Written: `agent/Questions.java`, `api/AgentApi.java` |
| 2. Early return of `run`/`status`, tool `send`, `retarget` | Written: `Tools.java`, `Run.Kind`, `Scripts.send`; gather, wall, guard listen |
| 3. Results as data | Written: `structuredContent`, `outputSchema`. Not tried from Code Mode |
| 4. Memory of the world | `memory` came earlier (`4750a24`). Now chests and unreachable blocks are in it. I saw no named places |
| 5. Events that wake an agent | Not written |
| Last runs to compare | Written: `script/History.java`, `scripts.history`, `status` with `history: true` |

## Broken or unfinished

- Item 5 is not started. I looked for how an MCP server announces and pushes events to OpenCode and did not find it:
  the page `docs/mcp-servers` and `docs/llms.txt` do not mention it, `docs/automations` is a 404. What is known comes
  from the signature of `automation.create`: a trigger `{ type: "event", server, event, args }` "for a connected MCP
  server advertising push delivery", events with `id`, `timestamp`, `data` and a `payloadSchema`, and replay from a saved
  cursor. Best guess: read OpenCode's source.
- No test for `Questions`, `answer`, `send`, `retarget`, early return or `History` exists in `src/test` or `dev/tests`.
- Suspicions from reading `7fe63d5`, none reproduced:
  - What an agent was already told is kept once per script (`TOLD` in `Tools.java`), not per agent. With two agents
    connected, the one that asks first takes the news, and the other may never see the question's line in the log. The
    open question itself is still listed for both.
  - `wall.ts` after a `retarget`: `plan()` leaves out cells that are filled already, and the last `clear` spares only
    cells of the current plan. Scaffolding that was put in a cell of the first plan might be taken down as scaffolding,
    which leaves a hole in the wall.
  - A script that ran as code under the default name `agent` is replaced by the next code without a name. An agent that
    forgets `name` stops its own long job by asking something small. This was already so before.

## Risks in a real world

For a Realm with friends:

- **Agents are on by default** (`Config.agents = true`): the server listens on 127.0.0.1 from port 25599. A token is
  needed. Any program that can read `psychomode/agent.json` can play the character. Turn it off when no agent is used.
- **An agent can chat and run commands without a limit.** `player.chat` and `player.command` send at once. A script in a
  loop would spam everyone on the Realm and could get the player kicked. I found no limit in `PlayerApi.java`. Until
  there is one: no unattended agent on the Realm.
- **An agent can break, take or build anything the player can reach.** The only thing against it is a sentence in the
  tool instructions. Nothing in the mod knows what belongs to friends. Chests of others are fair game for `fetch` and
  `stash`, as they use every chest in range.
- **Text of other players reaches the agent**: chat, signs, item names, pages of books. The rule is that it goes in
  `data` and is never an order. That is a convention for script writers and the model, not something the mod enforces.
- **Script Internals** (`internals`, off by default): leave it off. With it an agent can do all that a mod can.
- What looks like cheating to a server is about movement and placing, which I did not check. See the infrastructure
  handoff.

Do not use on the Realm yet:

- Anything of `7fe63d5` (branch `agents-loop`), until it has run in a test game.
- `gather`, `wall`, `guard` and the chest functions of `lib.ts` in the version of that commit: they were rewritten there
  and have not run. The versions on main are the ones the infrastructure thread tested.
- An agent working while nobody watches.

If a build is exported now, take it from main and not from `agents-loop`.

## How to run and test it

I ran none of these in this thread. They are from the shared history and from `dev/game.mjs`.

```powershell
$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-25.0.5.10002-hotspot"
$env:Path += ";C:\Program Files\nodejs"
cmd /c ".\gradlew.bat test --console=plain > run\build.log 2>&1"
node dev/game.mjs up          # hidden test game, own world
node dev/game.mjs test calls  # one of dev/tests
node dev/game.mjs down        # stops only the game of this folder
```

Traps:

- `node dev/game.mjs up` puts the bundled scripts and the config back and turns internals on. It is not what a new player
  gets.
- `game.mjs` calls the HTTP server directly. It does not test `psychomode-mcp.mjs`, which is what agents really use.
- `psychomode-mcp.mjs` reads the tools from `agent-tools.json` beside it. In `7fe63d5` that file has schemas that are
  shared by name and filled in by `Tools.definitions()`. Check that the proxy hands out the filled-in version; a raw one
  is not valid MCP.
- Psychomode is not connected as an MCP server in these OpenCode sessions, so Code Mode has never called it.

## Decisions and why

- **Two layers.** A script reacts within a tick, an agent within seconds. Scripts do the work, the agent decides what
  they can't. Do not add tools for single moves such as "walk" or "mine".
- **`agent.ask` must have `seconds` and `otherwise`.** Without them a script would stand in the open, waiting for an
  agent that is not there. Both are required so that nobody forgets.
- **`agent.ask` is not `ui.ask`.** One asks the AI, the other the player. Never let one stand in for the other.
- **Only news wakes an agent**: a question, `agent.tell`, a death, the player taking or giving back the controls, the
  end. Ordinary log lines do not, or every line would cost a turn of the model.
- **The text stays beside the data**, for agents that read only text.
- **World memory gets old.** Entries have their time, and scripts look again before they rely on one. Only what the
  player could have seen goes in: no ores behind walls. `store` stays for what belongs to one script.
- **The mod does no hillclimbing itself.** It gives the numbers and the last runs. The agent changes options or code and
  keeps the better version with `save`.
- **An answer or an order never moves the character while the player has the controls.** It only changes what the script
  does later.
- **Pushed events need a limit**, a few in a minute at most. A script that dies in a loop would otherwise start agents,
  which cost money, without end.
- **The Node proxy may be the better place for push**, as it outlives the game.

## Lessons

- I called the missing callback the biggest gap only when the user asked, after the shared history had spent its time on
  coverage. Rule: ask early how the agent and the mod work together end to end, and connect the mod as an MCP server
  before adding to its API.
- I promised events through OpenCode's automations from a tool signature, and only then found no documentation. I wrote
  it down as open. Rule: look up the protocol before proposing something that depends on it.
- I put "done when" checks in the roadmap, but no requirement that each item lands with its test. All of items 1 to 3
  then came in one commit of 31 files with none. Rule: one item, one test, one commit.
- Two threads worked in one checkout. The branch and the uncommitted files changed under me within minutes. Rule: one
  worktree for each thread, and `git status` right before writing anything about the state.
- I committed only my own file (`git commit -- docs/ROADMAP.md`) in that shared checkout, and that kept the other
  thread's work out of it. Keep doing that; never `git add -A` in a shared checkout.

## Next steps, in order of value

1. Export the build from main, without `agents-loop`. For the Realm, turn agents off in the settings.
2. A limit for `player.chat` and `player.command`, before any agent plays on a server with other people.
3. Rebuild the native library for `7fe63d5`, run the unit tests and the existing live tests, and fix what the rewritten
   scripts broke.
4. Tests for the loop: a question that is answered, one that times out, one whose script is stopped, a late and a second
   answer; `gather` and `wall` with a `retarget` in the middle; early return on a death.
5. Connect `psychomode-mcp.mjs` to OpenCode and do one real job from Code Mode, reading `structuredContent`. This is the
   first real answer to the user's question.
6. Look at the three suspicions above.
7. Named places in the world's memory ("home", "the mine").
8. Item 5, once the push protocol is known.
