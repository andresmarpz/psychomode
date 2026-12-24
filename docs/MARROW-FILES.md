# Scripts, memory and agents on Marrow

A design. Read from Marrow's `edfdfcdb` and from the pin `1663bc51`; nothing of it has run yet.

## Where scripts come from

- **Bundled** (the 19 of `scripts/index.txt`, `api.d.ts`, `agent-tools.json`): assets of the mod, read with
  `marrow.Assets.read_asset` (cap `.Assets`). The build copies them into the mod's `assets/psychomode/`. To check in the
  first slice: that `fuse` puts them in the pack and under which name. If not, a generated `.blood` file of texts, as
  `names.blood` is made.
- **The player's own**: a mod has no way to a file today. `Assets` reads only the pack that was built, `Save` only its
  own blobs and config, and the config is loaded once, at the start. `.Fs` is a capability that a user's root pack can
  grant, but no service of the SDK stands behind it, and `std.sys`'s file layer is native calls (#212). Not tried, and
  not to be used.
- **Today, without a change in Marrow**: `psychomode-mcp` runs outside the game, so it can read the folder, send what
  changed through the agent (below) and write what an agent saves. The mod keeps each script it got with `cfg_set`
  (64 KiB each; `lib.ts` is 48 and `base.ts` 56) so that it is there without the proxy. It needs the agent switched on and
  a program running, so it is for agent users, not the answer for everybody.
- **What to ask for** (text below): one folder of the mod's own, read only.
- **For `pm_script`** (not my part): `Engine.load` takes a folder, which only the Rust engine can read. A pure engine
  needs the mod to hand it the source of an import, as a step or with `load`.

## Memory and store

- **Memory and places**: one `save_blob` of the whole memory as JSON, at most 250,000 letters as now. Marrow keeps it
  in the world's own folder, and for a server under `.marrow/servers/<address>-<hash>/`, so it is per world and server
  with no key of ours. Java's "another world had this name" can't happen, and a moved world takes its memory along.
- Read when a world is entered. Written in a tick after a change, at most once a second; the host puts it on disk within
  2 s and on leaving. A save after leaving is refused, so at most the last second is lost. A blob that can't be read
  leaves memory unsaved and tells the player; one that is no JSON is kept under another key, and the player is told.
- **Store** (any world): `cfg_set("store.<script>", json)`, in `config/psychomode.bcfg`. A script's store over 64 KiB
  fails with `Full` (Java has no limit). 1,024 entries in the mod.
- Cap `.Save` is new in `marrow.blood`. Fabric's memory files can't be read, so nothing moves over.
- Not verified: that the blob is bound at the first client tick of a world, on a remote server and a Realm.

## Agents

No socket, but the way in and out is there: Marrow's agent (`-Dmarrow.agent=true`, port and token in
`<game>/.marrow/control.json`). No change in Marrow is needed.

- **In**: `POST /config`, 256 bytes for a value, 256 changes waiting. A request goes in pieces to a ring of keys
  `psychomode.rpc.<n>`, then one key that names them; scripts are sent this way today.
- **Out**: the mod logs `psychomode: rpc <id> <part>/<parts> <text>`, and the proxy polls `GET /logs?since=`. A line
  holds 1,024 bytes and the ring 512 lines of the whole game, so long answers go a few lines each tick, and the proxy
  asks again for a part it missed. Events (`agent.ask`, `agent.tell`, a script's end) are such lines too.
- **`agent.ask` / `tell`**: the mod takes an agent to be there while a proxy has said hello in the last seconds; with
  none, `ask` gives `otherwise` at once, as with agents off now.
- **psychomode-mcp**: finds the game folder (an argument) and reads `control.json` instead of `agent.json`; carries
  its own `agent-tools.json`, as the mod can't write it; speaks `/config` and `/logs` instead of `POST /mcp`; reads and
  writes script files itself. The tools' work (`agent/Tools.java`) is the mod's. The player installs the proxy by hand.
- **To know**: that token can do more than Psychomode's, `POST /act` runs commands as the operator of a world of one's
  own. And the player has to add a JVM argument.

## The request to Marrow

> **[feat] A folder a client mod may read: files the player edits**
>
> A mod whose behaviour the player writes (scripts, layouts, lists) has no way to read them. `Assets` is the built pack,
> `Save.cfg_get` is loaded once before `on_init` and written over by the mod, and `.Fs` has no service.
>
> Smallest form: a client-only capability (say `.Files`) with two calls, confined to `<game_dir>/<mod_id>/`:
> `files_list(dir) -> names, sizes, change times` and `files_read(path, mut out) -> i64`. No writing, nothing outside
> the folder (no `..`, absolute paths or links that lead out), a size limit for a file, `SimHost` with files in memory.
> A mod looks at the change times once a second and reloads what changed.
>
> Serves: script mods, custom HUD layouts, waypoint or filter lists kept in a text editor or in git.

## Built without waiting for an answer

`scripts.*` over bundled scripts and those kept by the mod, `body.*` and the priorities (`pm_act`'s Turns), memory,
places and store, `agent.*` against the hello and the log lines. The player's folder comes when there is a way.
