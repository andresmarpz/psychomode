# save-area: an area of the world as a .litematic

`schematic.save(file, from, to, options?)` writes a loaded area, and `schematic.open({ file })` without a place puts it back where
it stood. The contract for other programs is `docs/LITEMATIC.md`; it stays when this file goes. The branch is cut from
`survey` and lands after it.

| | |
|---|---|
| `api/Litematic.java` | Cells, bits, origin, names of files, writing. Knows nothing of blocks. The one reader of regions, for `open` too |
| `api/SaveApi.java` | The game's side: chunks, palette, block entities, entities |
| `api/ByHand.java` | Now also keeps the stacks of every chest that was opened, by scripts too, until the world is left or the block changes |
| `dev/tests/saving.ts` | Live test; with Litematica installed it has that read the file as well |

## Decided, and why

- **Where it stood** is in a compound `Psychomode` at the root. Litematica 0.30.2 drops every key that it doesn't know when it
  saves a file again. So the origin is then missing, never wrong, and `open` asks for a place.
- **Not loaded** is refused with `NotLoaded`, which names the missing part. Half an area would look like a whole one.
- **Nothing said** is `structure_void`, in files that others write. Litematica and our reader both pass over it. Its verifier
  counts blocks found there as extra.
- **Air is the first entry of the palette, always.** Litematica puts it there by itself, and all blocks shift otherwise.
- **Block entities** have what the server tells every client (`getUpdateTag`), not what the client's copy holds: that says
  "empty" of every chest nobody has opened.

## Verified, on `84ef9c8`

- Build with all Java tests, and the node tests. `LitematicTest` writes and reads random areas with palettes around each
  power of two up to 4097, at negative coordinates too; one packed array was reckoned by hand.
- `saving` at 1x in the test game, and twice in a row with the real jar beside the user's mods. Litematica 0.30.2 read every
  block with all properties, 6 block entities and 2 entities, and its placement covered the area. `chests` passed in both games,
  `survey` in the test game.
- The renderer drew a file that the test had saved, from a build shortly before that commit; seen by eye: water, waterlogged
  stairs and fence, chests, sign, banner, bed, lever, a farmer, a frame with a clock.
- 100 x 100 x 384 blocks, once, from the same earlier build, with the user's mods: saved in 0.6 s with no frame above 61 ms
  (58 without). **Opening that file took 14.9 s** on the worker, with one frame of 244 ms.

## Not verified

- A server, a Realm, the Nether and the End, blocks of other mods, leashes, riders, Linux and macOS.
- Pasting a saved file into a world with Litematica, and its verifier.
- `structure_void` in a file, live: read from the code of Litematica and of our reader only.
- `open` refusing a file from another dimension.

## Beside it

- `builder` fails now and then at the hut, with 3 blocks missing and 2 of dirt left: 2 of 4 runs on this commit. On `5405d6f`
  one of 3 passed, one failed at the same place and one broke off, but the server stood still in both of those.
- `open` makes an object for each cell, air too, and looks at each for what holds it. That is where to begin for large files.
- The renderer could read `Psychomode.Origin` instead of `--origin`, and has to leave out `structure_void`.
