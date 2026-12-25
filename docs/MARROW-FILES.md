# Scripts, memory and agents on Marrow

A design. Read from Marrow's `edfdfcdb` and from the pin `1663bc51`. Built and seen in the game: the bundled scripts,
memory, places and store.

## Where scripts come from

- **Bundled** (the 19 of `scripts/index.txt`, `api.d.ts`): assets of the mod, read with `marrow.Assets.read_asset` (cap
  `.Assets`); `assets/psychomode/scripts/x.ts` in the mod is `psychomode:scripts/x.ts`. Seen in the game. `sources.blood`
  is the one place that knows where a script comes from. Test games get the scripts of the live tests the same way.
- **The player's own**: `marrow.Files` (Marrow #262, merged as #279; cap `.Files`), one more source behind that
  function. It reads `config/psychomode/`: `list(dir, out)` gives each entry's kind, size, change time and name, and
  `read(path, out)` a file; 1 MiB a file, 1,024 entries a folder, links are not followed, and the folder is never
  created, so the player makes it. There is no watcher: the change times are looked at now and then, sparingly. Not
  built: the pinned Marrow does not have it yet.
- **What an agent saves**: the proxy runs outside the game and writes into that folder itself, so no script has to be
  sent through the agent and kept with `cfg_set`.
- **For `pm_script`** (not my part): the mod hands it the source of each import as (path, text).

## Autostart

`autostart.blood`: `{"autostart": ["guard"]}` in `config/psychomode/psychomode.json` starts those scripts 20 ticks after a world
is entered, not while a screen is open. The Fabric mod keeps the same list in `config/psychomode.json` and changes it
in the panel; here the player writes the file.

## Memory and store

- **Memory and places** (`memory.blood`): one `save_blob` of the whole memory as JSON, at most 250,000 letters as in
  Java. Marrow keeps it with the world (`saves/<world>/data/marrow/psychomode.msav`), and for a server apart, so it is
  per world and server with no key of ours. Java's "another world had this name" can't happen.
- Read when a world is entered. A read says "nothing" while the world's storage is not there yet, so a probe blob is
  written first, and nothing is read or written over until that succeeds.
- Written at most once a second after a change, at once when a script ends, and when a menu closes during which a
  script remembered something. A blob that can't be read leaves memory unsaved; one that is no JSON is kept aside.
  The player is told in the log only: Marrow has no line of chat that a mod can show to its own player.
- **Store** (any world): `cfg_set("store.<script>", json)` in `config/psychomode.bcfg`. Over 64 KiB it fails with
  `Full` (Java has no limit). 1,024 entries in the mod.
- **The date**: Marrow gives a mod no clock of the calendar (`wall_time_ns` counts from the start of the game). The
  engine's C file has `pm_unix_seconds` for it.
- Caps `.Save` in `marrow.blood`. Fabric's memory files can't be read, so nothing moves over.
- Not ported: noting what the player sees in chests by hand (Java's `ByHand`), which needs names of blocks.
- Not verified: a remote server and a Realm.
## Agents

See [MARROW-AGENTS.md](MARROW-AGENTS.md).

## Built without waiting for an answer

`scripts.*` over the bundled scripts, `body.*` and the priorities (`pm_act`'s Turns), memory,
places and store, `agent.*` against the hello and the log lines. The player's folder comes when the pin has
`marrow.Files`.
