# Status

The baseline of 2026-12-23: `main` with type checking of scripts merged. Update this file when a branch lands.

## In the build

| Part | State |
|---|---|
| Panel, overlay, taking over, commands, walking, digging, edges | Live tests pass in single-player |
| Guard, gather, wall, librarian roller | Live tests pass; gather and librarian know no owners |
| Materials, organise chests, areas, find, jobs | Passed live at `3cebf94`, not run again since |
| Type checking of scripts, agent proxy without Node | Live tests pass; not tried with a real agent program |
| Schematic builder | **Has never finished a schematic.** Best: 140 of 149 blocks, then it drowned |

Nothing has been tested on a server, on a Realm, with lag or with other players near.

## With other people's builds around

- `gather` breaks every matching block in range, a log house too.
- `schematic` asks before it digs, never digs away what was there and holds things, and leaves chests alone unless
  `chests` is set. It can still fall or drown, and takes water from ponds near it.
- `organise` and `materials` use every chest in a `storage` area, whoever's it is. Mark areas tightly.
- `librarian` breaks lecterns; an untraded librarian loses its offers.
- `player.chat` and `player.command` have no limit: no unattended agent on a server.

## Known failures

- `things`, "sleeps through the night": fails often, on older commits too.
- `ways`, "climbs with blocks and comes back": now and then 8 blocks stay.
- `things`: boat, fishing and elytra fail now and then; they wait fixed ticks for the server.

## Branches

| Branch | What | Before it can land |
|---|---|---|
| `safety` | Hoppers, waterfalls, swimming up while waiting, steps that get nowhere | Full live suite after a rebase, then one whole farm |
| `autopilot` | Trading hall; `Sight.java` aims away from edges | `Sight.java` alone first, with all suites. Stalls and breeding never ran |
| `agents-loop` | Scripts ask agents, `send`, results as data, history | Never ran: split it up, a test for each part |
| `speed` | Test clock at 4x, checkpoints, shared engine builds | Merge `dev/game.mjs` by hand; suites at 1x and 4x |

Details are in `docs/handoff/`.
