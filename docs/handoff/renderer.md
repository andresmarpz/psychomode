# renderer: pictures of schematics, in Blood

`tools/render` draws a .litematic with the models and textures of the player's own jar: from a corner or side that fits the
whole build, from a point to a point, or from above, with a cut to see inside. A map can have a grid with rulers, other
views the coordinates of their corners, and all of them names at blocks. It has the light of the game, a sun with shadows,
three times of day, and marks where monsters can appear. Chests, banners, heads and the like, villagers and other entities,
and the words on signs are drawn from numbers written here, as the jar has no models for them. Its README says how to
build and use it.

## Verified

On Windows 11, a Core i5-9600K, below normal priority on a computer that others used at the same time, so times vary by
half.

| | |
|---|---|
| Tests | 88 in Blood, on a jar and schematics that they make: choice of models, turns, `uvlock`, hidden faces, regions with negative sizes, the cut, views that fit, water and glass, font, rulers, labels, options. With a mirror planted in the picture two of them fail |
| Coordinates | Tests ask in all nine views what lies at the point of a name: a block off the diagonal, one in a corner, one under another. The rulers are compared with the pixels of such a block, with an origin below zero; rulers planted one block off fail. By eye: the sample's magenta box at 13,32 of the world, and a pool of the real build at the same place as on a map that another program made |
| Water | The colour of 330 columns of a real lake: before, only the bed decided it, and one block and seven over sand were the same; now each block of depth is darker than the last over the same bed |
| Shapes | `render sample`, looked at from two corners, from above and from close by, with a 26.4.1 jar: stairs in all turns, halves and corners, slabs, logs, fences and walls with arms, gates, furnaces, doors, trapdoors, rails, ladder, torches, lanterns, carpet, leaves, plants, glass, water |
| A real build | 48 x 24 x 40 with 295 states, drawn from the eye points of an earlier renderer in three.js: every edge in the same place |
| One picture | 1600 x 900 of that build, from the start of the program to the PNG on the disk, nine runs each by its own clock: the whole 0.35 to 0.57 s, a map with grid and five labels 0.31 to 0.44 s, a lake close by 0.40 to 0.73 s. The version before was not faster in the same minutes |
| Drawing alone | 25,000 quads at 3200 x 1800: best 106 ms, median 161 ms |
| Levels of light | Reckoned by hand first, then asked: a closed room with one torch, a wall with a gap, a passage around a corner, slabs and stairs in it and over a torch, water, leaves, glass, a roof open at the sides, the shade of corners. All as expected at the first run but for glass, which the test's own jar had without holes |
| What blocks do to light | Compared with the game's own classes for all 37,840 states: 26 differ, of short piston heads (their sides), and of `resin_clump` and `sculk_vein` on no side at all, which don't occur |
| Sun and night | Tests: a post darkens the block to its north-west by day and to its east at dusk, none at night; at night the ground by a torch is more than twice as bright as far from it, and warmer. By eye: the real build by day from two corners, at dusk, at night, from a point inside at dusk, the map |
| Dark places | A test with a row of 23 blocks, among them slabs, glass, leaves and stone under water: exactly the five expected. On the real build it names 8 blocks |
| Blocks that the game draws in code | `render sample OUT.litematic drawn`, looked at from several sides with a 26.4.1 jar: chests of all kinds, shulker boxes, banners with patterns, heads, pots with sherds, conduit, bells, copper golems, signs; the kinds with a direction in all four. Tests for the sides of each; swapped halves of chests, banners turned round, signs turned the wrong way and signs with their sides swapped each fail |
| What is still a box | A schematic with one state of each of the game's 1310 blocks: `end_portal`, `end_gateway`, `moving_piston`, and the upper half of a young `pitcher_crop` |
| Entities | `render sample OUT.litematic entities`, looked at as a whole and from close by: villagers of all biomes, trades and levels, children, a trader, frames on all six sides and in all eight turns, stands, boats, carts, a painting. Tests: place with fractions, angle, cut, light, a region with a negative size, names, `--no-entities` |
| Villagers in the real build | 28, written into a copy of the file: in the same places, looking the same way as in the pictures of the three.js renderer |
| `--flat` | Three views of the real build, byte for byte as before there was light |
| Time with light | The real build, 1600 x 900, nine runs in turn with the version before, middle values: whole 412 ms before, 691 by day, 432 at night; map 350, 581, 438; from inside 382, 750, 474. `--flat` 386, 436 and 402 |
| Time with shapes | The real build, 1600 x 900, nine runs in turn with the version before them, middle values, on a processor that others kept fully busy: whole 680 ms before, 786 after, 729 with 28 villagers; map 872, 834, 1012; from inside 788, 769, 735. The spread between runs is larger than these differences |
| `info` | The same, byte for byte, as a separate reader in Node on four real files |
| `render.exe` | 2.0 MB; cold build 63 s, one line changed 8 to 9 s |

## Not verified

- A file with entities that Litematica itself wrote. The tests, the sample and the real build with villagers were all
  written by programs of this project.
- The shapes beside the game itself: their numbers come from its classes, the look was judged by eye.
- Signs as files before 1.21.5 and before 1.20 have them: only from texts made for the tests.
- Dark places against a real game: whether monsters do appear there. The rules were read from its classes; whether the box of
  a monster fits beside a block with an odd shape is taken from the middle of its place only.
- Pictures beside screenshots of the game in the same place and time.
- Very large builds with light: 6 bytes for each cell of the box around all regions, at most 134 million cells; above that
  it refuses, and `--flat` still draws.
- Other computers: Linux, macOS, processors without AVX2 (Blood's Windows target asks for it).
- Other versions of the game than 26.4.1, resource packs, blocks of other mods (they become magenta boxes).
- A region with a negative size that Litematica itself wrote; the rule is the one that the mod's own reader has.
- Very large builds: every face takes about 100 bytes, and nothing limits their number.
- Properties that a file leaves out: the usual values are a list in `state.blood`, not read from the game.
- Fonts of resource packs with finer letters: such a picture is passed over, and its letters become question marks. So do
  letters that are not in the jar, such as Chinese ones, which the game loads from elsewhere.
- Whether an agent reads the numbers without mistakes: only people-sized letters and the pixels were checked.

## What looks different from the game

- The game has no shadows of the sun. Their edges have small steps, seen from close by: the sun's picture has 2048 x 2048
  pixels for the whole build, 30 a block for one of 48 x 40.
- Under water there is no shadow of the sun.
- Dusk and night are chosen by eye: darker skies than the game's, and a floor of light in the darkest places.
- At the edge of the file the sky shines on the cut sides of the ground, down to the lowest layer, and lamps shine out there.
- With `--cut` the sky shines into what is opened; lamps above the cut still shine.
- Lamps don't flicker, and fire and lava light like any other lamp.
- End portals and gateways and moving pistons are boxes. So is the upper half of a young pitcher crop, where the game shows
  nothing: its model is empty, and the program takes that for a shape that it lacks.
- Of the entities only villagers, wandering traders, frames, armor stands, boats, minecarts and paintings have a shape. All
  others are a box of their size, those of other mods one of the size of a player.
- Nothing moves: banners hang straight, chests are shut, villagers stand still. Chests have no Christmas look.
- Player heads have the usual face. Lecterns and enchanting tables lack their book, stands what they wear and hold, boats
  and carts their riders, maps in frames their picture, and frames their shield. All but the first are named as missing,
  and the heads as not quite right.
- Minecarts look where the file says. The game turns and tilts them with the rail, so on a slope they lie wrong.
- An entity is lit as a whole from the place of its eyes, as in the game, but gets the shadow of the sun like a block.
- Colours of single words on a sign are left out, and a text that is translated shows its key.
- Plants stand in the middle of their block; the game moves some of them a little aside.
- Of several looks of a block (grass, stone turned about) one is chosen by its place, but not the same as the game's.
- Far textures are not smoothed beyond the four pixels that are mixed, so a very large build has some grain.
- Water is darker the more of it one looks through, and by its light as in the game, so the shades are not the same. It has
  no surface from below.
- Between blocks the order of glass and water is exact. Inside one block its clear faces are sorted by their middles, which
  can be wrong where they cross.
- A name counts as hidden if less than a tenth of its block's sides can be seen. Leaves hide by their pixels, not whole.

## Blood, as it was

- **Held:** `std.compress` (gzip), `std.json`, `zip`, `image` (PNG both ways), `math`, `color`. None gave a wrong result here.
- **`zip` refuses the game's jar by default**: it allows 16,384 files. `Options { max_entries }` settles it. It also
  copies every packed file when it opens the archive.
- **The program needs `VCRUNTIME140.dll`**, which Windows doesn't bring by itself. See "How agents get it".
- **Awkward:** `region` is a reserved word; `catch` can't bind an error by its type (`e: Error`); what a slice of a text
  gives has to be copied with `.clone()` wherever it is kept; `[a, b].contains(x)` works on a `Vec` only, for which
  `x is "a" | "b"` is the way out; there are no patterns for ranges; the letters of a text are a narrower type than `u32`
  and need a `let code: u32 = c` to be kept as one. The messages named the line and mostly the fix.
- `blood lint` also prints advice about the fetched packages, which hides its advice about this one.
- Blood can't install a second version by itself on Windows yet; its installer can, with a folder of its own.

## For the contract on .litematic files

What the reader showed, for whoever writes these files from the mod:

- **Position and sign of the size.** A region has a `Position` and may have negative sizes: it then reaches back from its
  position, which it includes, so its lowest corner is `Position + Size + 1`. Cells always start at the lowest corner.
  Simplest: write positive sizes.
- **Not known is not air.** A cell is an index into the palette and nothing else, so "not known" needs a palette entry
  of its own or a list beside the regions. The renderer can draw such cells as a hatched block or leave them out, if it
  can tell.
- **Origin in the world.** The reader ignores `Metadata`; `draw` counts from the lowest corner of the build unless it is
  given `--origin`. To take it from the file it needs three numbers in a fixed place, not in a text.
- **Properties:** state by name, never by their order: files differ in it. Write all of them: what is missing is guessed.
- **Width of a state:** at least 2 bits, else as few as the palette needs, packed without gaps across the longs.
- **Limits of the reader:** 256 MB unzipped, 67,108,864 blocks in a region, 512 levels of nesting.
- **Names:** NBT writes text in Java's modified UTF-8. The reader takes it as plain UTF-8, which differs only for
  characters outside the basic plane and for zero.

## Next slice

1. **A file from Litematica itself with entities**, and pictures beside screenshots of the game: both need a game.
2. **Small gaps**, by use: nothing instead of a box where a model is empty, carts on slopes, books on lecterns, armour on
   stands. Animals only if someone needs more than their size.
3. **Getting it to agents**, below.

## How agents get it

- Not in the mod's jar. A download of its own in each release, with its SHA-256, and only for agents.
- The mod could offer it to an agent as a tool, "draw this file", that runs the program if it is there and says where to
  get it if not. It should not download anything unasked.
- The jar of the player's game is given as an argument; the mod knows where it is.
- Before it is shipped: link the C runtime into it, or bring `VCRUNTIME140.dll`, and try it on a computer without the
  Build Tools. Collect the licences of Blood and its packages (Blood is MIT; its archive has a notice file).
- CI would have to install Blood 0.0.21 and Clang. Until then it is built by hand.
