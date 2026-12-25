# Agents on Marrow

The first slice is built: it compiles (`marrow check`) and the proxy's tests pass against a stand-in. **Not run:**
the mod's tests and a game. Design read from `native/mcp`, `agent/*.java`, `agent-tools.json` and Marrow's source.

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
agent <-stdio-> psychomode-mcp --writes-> config/psychomode/agent/in/<client>-<session>-<n>.json    --read--> mod
                             <-reads---- exports/psychomode/agent/out/<client>-<session>-<n>.json <-write--
                             <-reads---- exports/psychomode/agent/hello.json                      <-write--
```

- **The same protocol**: a file holds the JSON-RPC that goes over HTTP on Fabric, `events/wait` included.
- **The proxy** takes `--game <folder>`; with `psychomode/agent.json` there it speaks HTTP, otherwise files. It renames a
  request into place, looks for the answer every 10 ms and removes both files. It answers `docs` itself.
- **The mod** can't delete, so it remembers the names it has seen while they are listed. It lists `in/` every tick
  after a request or with one open, else every 5th. It only starts once a proxy has made the folder.
- **Life sign**: `hello.json` every 2 s with `on`, `off` or `closed`. Older than 8 s, nothing is sent; while an answer is
  waited for, the game is given 30 s, and then the agent is told that its script may still run.
- **Limits**: 256 KiB and 32 levels a request, 8 open a client, 4 new a look, 12 writes a second.
- **Delay and the cost of listing** are not measured; the mod puts the time of a listing into `hello.json`.

### Who can use it

Agents are **off** until the player types `/psycho agents on` (test games start with them on). No script can do it,
and a request written while they were off is never run.
The player sees a notice when they turn them on, and when a new client sends its first request.

- No web page and nothing on the network can reach it: there is no port.
- Another account on the computer can't write into a game folder inside the player's profile. Outside it (`D:\Games`)
  Windows often lets every account write; the proxy says so in `status`.
- A program that runs **as the player** can use it, as it can read Fabric's `agent.json`, or replace the mod.
- There is no token: one kept in the game folder is readable by exactly those who can write the requests.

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

Built: `run`, `status`, `stop`, `answer`, `docs` (without saved scripts) and `events/wait` with `question`, `finished`,
`failed` and `death`. Protocol in `marrow/packages/pm_agent`, carrier in `marrow/psychomode/agent_files.blood`.
`dev/marrow-agent.mjs` goes through it against a test game.

Left for later: `send`, `save` (needs the type check), `screenshot`, `stuck`.

## Not verified

- That `write_export` and `Files.read` behave this way in a game, also on a server.
- Whether the mod ticks while the game is paused, minimised or at the title screen.
- The typed `/psycho` command has not run in a game.
- Which MCP hosts wake a model from Events (the extension is a beta).

## For Marrow

Nothing is needed. If a token should be made by the mod one day, one small general addition would do (draft, not sent):
`Core.secure_random(mut out: [u8]) -> bool`, client only, from the system's generator, never the world's seed.
