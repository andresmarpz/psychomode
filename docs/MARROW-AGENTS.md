# Agents on Marrow

A design, not built. Read from `native/mcp`, `agent/*.java` and `agent-tools.json` here (`origin/fabric` has nothing
newer for them), Marrow at `c351fae2` and Marrow's `main` at `d4581ace` (62 commits later). Nothing was run.

## What Fabric does

- **The mod is the MCP server**: HTTP on `127.0.0.1` (25599 and up), `POST /mcp` with `Authorization: Bearer <token>`,
  no request with an `Origin`. Port and token are in `<game>/psychomode/agent.json`; the token is kept between starts.
- **`psychomode-mcp`** sits between agent and mod over stdio, so the tools are there also with no game. It reads
  `agent.json` and `agent-tools.json` beside itself, and passes each request on unchanged.
- **Tools**: `docs`, `run`, `status`, `answer`, `send`, `stop`, `save`, `screenshot`. `run` and `status` wait up to
  `wait` seconds and come back early with news.
- **Waking**: the proxy keeps asking `events/wait` (the mod holds it up to 15 s) and turns what comes into MCP Events:
  `question`, `death`, `failed`, `stuck`, `finished`. What comes close together is one event.
- **Questions**: `agent.ask` waits with a deadline and `otherwise`; `answer` ends it by its number.

## What a mod on Marrow can use

| Way | In a player's game | Verdict |
|---|---|---|
| Sockets, HTTP | no service has them | - |
| `Net` | channels to a Minecraft server only | not to a process |
| Marrow's agent (`-Dmarrow.agent=true`, `control.json`) | yes, with a JVM argument | a developer's tool: see below |
| `marrow drive`, `marrow mcp` | through that agent; tools `mc_state`, `mc_act`, `mc_screenshot`... | theirs, not ours |
| `Files.read` / `list` of `config/psychomode/` | yes, at the pin | **in** |
| `Files.write_export` to `exports/psychomode/` | **`main` only**, not at the pin | **out** |
| `Core.log` to `latest.log` | yes; 20 lines a second, 1,024 bytes a line, shared with scripts' logs | poor way out |
| `cfg_set`, `save_blob` | written about 2 s later | too slow |

`write_export` writes `.json`, `.txt`, `.csv` or `.png` atomically, refuses links, and allows 4 MiB a file, 16 writes a
second, 4,096 files and 256 MiB.

Marrow's agent is not the way: the player has to add a JVM argument, and whoever holds its token can run operator
commands, press keys and take screenshots. It gives a mod only `/config` (256 bytes a value) and the log.

## Recommendation: files

No port, no JVM argument, no native code, no process started by the mod, and no change to Marrow beyond **moving the pin
to a Marrow with `write_export`**.

```
agent <-stdio-> psychomode-mcp --writes-> config/psychomode/agent/in/<client>-<n>.json  --Files.read--> mod
                              <-reads---- exports/psychomode/agent/out/<client>-<n>.json <-write_export--
```

- **The same protocol**: a file holds the same JSON-RPC request or answer that goes over HTTP today, `events/wait`
  included. Only the carrier differs.
- **The mod** lists `in/` each tick while agents are on, holds what waits (`run`, `status`, `events/wait`) and writes
  the answer when there is one. It can't delete: the proxy removes both files once it has read the answer. The mod
  ignores requests older than its start and numbers it has seen.
- **The proxy** writes `.tmp` and renames, and looks for the answer every 10 ms while one is open. The mod writes
  `exports/psychomode/agent-tools.json` and `api.d.ts.txt` at start, so that tools and docs work with no game.
- **`native/mcp` does need a change**: `src/files.rs` for this carrier, and a `--game <dir>` argument. `agent.json`
  there means HTTP as now, otherwise files. `events.rs` stays, as it goes through `ask`.
- **Delay**: up to one tick (50 ms) in, then what the call itself takes. Not measured.

### Who can use it

Agents are **off** until the player types `/psycho agents on` (kept with `cfg_set`; the testkit starts with them on).
Only the typed command does it, never a script's `player.command`. Off, the mod reads and writes nothing.

- No web page and nothing on the network can reach it: there is no port.
- Another account on the computer can't write into a game folder inside the player's profile. In a folder outside it
  (`D:\Games`), Windows often lets every account write. The mod's switch is then all there is.
- A program that runs **as the player** can use it, as it can read Fabric's `agent.json` today, or replace the mod.

**A token is left out, and that is yours to decide.** One kept in the game folder is readable by exactly those who can
write the requests, so it stops nobody. A mod also has no secure random numbers (`rng_seed` is deterministic), so the
proxy would have to make it and the player type it in. If you want it anyway: `/psycho agents pair <code>`, where the
proxy shows the code and sends it with each request.

### What it costs

Estimates from the sizes of the files here, at 4 letters a token; nothing measured.

| | tokens |
|---|---|
| Once per session: tools and instructions | about 1,300 |
| Once, when the agent reads `docs` (42,000 letters) | about 10,500 |
| **An idle hour, host with MCP Events** | **0**: the proxy waits, not the model |
| An idle hour with `status(wait: 300)` instead | about 2,000 new (12 calls), and each call rereads the context |
| An event | 100 to 300, plus the agent's turn |

While idle the proxy and mod trade one small file each way every 15 s.

## First slice

1. **Proof** (with the new pin): the mod writes `hello.json` with `write_export` and reads one file from `in/`. It has
   to show that both work in a player's game, on a server too, and how long a round takes.
2. **Mod** (`agents.blood`, the carrier in `agent_files.blood`): `run` (code or saved script, `wait`), `status`,
   `stop`, `answer`, `events/wait` with `question`, `finished`, `failed`, `death`. Each run keeps its last log lines.
3. **Proxy**: `files.rs`, with tests in `native/mcp/tests` against a stand-in that answers files.
4. **Live test**: `dev/agent.mjs` through the proxy: run, log, question, answer, stop, and an event while nobody calls.

Left for later: `send`, `save` (needs the type check), `screenshot` (`main` can read the frame and write `.png`),
grouping of events, `stuck`.

## Not verified

- That `write_export` and `Files.read` behave this way in a game; the text above is from their source.
- Whether `ClientTick` runs while the game is paused or minimised.
- The cost of listing `in/` each tick.
- The typed `/psycho` command has not run in a game.
- Which MCP hosts wake a model from Events (the extension is a beta).

## For Marrow

Nothing is needed. If a token should be made by the mod one day, one small general addition would do (draft, not sent):
`Core.secure_random(mut out: [u8]) -> bool`, client only, from the system's generator, never the world's seed.
