# renderer: a renderer in Blood, the spike

The question was whether Blood 0.0.21 carries a renderer on Windows. It does: all six steps work, nothing had to be
worked round in another language. The program is `tools/render`; its README says how to build it.

## Verified

On Windows 11, a Core i5-9600K, below normal priority on a computer that others used at the same time, so times vary by
half.

| Step | Result |
|---|---|
| Hello | Built, tested and run |
| .litematic | `info` prints the same, byte for byte, as a separate reader in Node on four real files (palettes of 180 to 295) |
| Jar | `block/furnace` from a 26.4.1 jar of 35,199 files; sizes and mean colours of its textures match .NET's decoder |
| PNG | 1600 x 900, looked at: faces, depth, textures and clipping are right |
| Tests | 18 in Blood: reader, jar and rasteriser |

| Measured | |
|---|---|
| Cold build, all caches empty but the packages fetched | 63 s |
| Build with nothing changed, one line changed | 6.5 s, 8 to 9 s |
| `render.exe` | 1.6 MB |
| 25,000 textured quads, 1600 x 900, one core, near ones first | best 38 ms, median 54 to 61 ms |
| The same, far ones first (the worst order) | best 42 ms, median 51 to 65 ms |
| The same at 3200 x 1800, for smooth edges | best 102 ms (near first), medians 122 to 250 ms; shrinking 38 to 54 ms more |
| Writing the PNG | 71 to 394 ms |
| Reading and opening the jar | 60 and 50 ms |

So drawing on the processor is fast enough: a picture with smooth edges is well under a second, on one core and without
SIMD.

## Not verified

- Other computers: Linux, macOS, processors without AVX2 (Blood's Windows target asks for it).
- Light, shadows, half-transparent blocks and models with a shape: not written. Shadows add a second drawing pass.
- Files from other programs than the four at hand; files with several regions, for which only the reading is written.
- Regions with a negative size: tested only on a file that the tests make, not on one that Litematica wrote.

## Blood, as it was

- **Held:** `std.compress` (gzip), `zip`, `image` (PNG both ways), `math`, `color`. None gave a wrong result here.
- **`zip` refuses the game's jar by default**: it allows 16,384 files. `Options { max_entries }` settles it. It also
  copies every packed file when it opens the archive.
- **The program needs `VCRUNTIME140.dll`**, which Windows doesn't bring by itself. See "How agents get it".
- **Awkward:** `region` is a reserved word; `catch` can't bind an error by its type (`e: Error`) nor pass on one named
  error, only `_ => ?`; `.to_owned()` works on a view but not on a slice of a `str`. The messages named the line and
  mostly the fix.
- `blood lint` also prints advice about the fetched packages, which hides its advice about this one.
- Blood can't install a second version by itself on Windows yet; its installer can, with a folder of its own.

## For the contract on .litematic files

What the reader showed, for whoever writes these files from the mod:

- **Position and sign of the size.** A region has a `Position` and may have negative sizes. The reader takes the size
  without its sign and doesn't use the position yet. The contract has to say which corner `Position` is then, and that
  cells always start at the lowest corner; check it against a file that Litematica wrote. Simplest: write positive
  sizes.
- **Not known is not air.** A cell is an index into the palette and nothing else, so "not known" needs a palette entry
  of its own or a list beside the regions. The renderer can draw such cells as a hatched block or leave them out, if it
  can tell.
- **Origin in the world.** The reader ignores `Metadata`. For a grid with real coordinates it needs the origin as three
  numbers in a fixed place, not in a text.
- **Properties:** state by name, never by their order: files differ in it.
- **Width of a state:** at least 2 bits, else as few as the palette needs, packed without gaps across the longs.
- **Limits of the reader:** 256 MB unzipped, 67,108,864 blocks in a region, 512 levels of nesting.
- **Names:** NBT writes text in Java's modified UTF-8. The reader takes it as plain UTF-8, which differs only for
  characters outside the basic plane and for zero.

## Next slices, in this order

1. **Blocks to quads.** Blockstate files (variants, multipart), models with their parents, elements, turns and `uvlock`;
   hide faces between full blocks. Regions at their positions. Done when a schematic with stairs, fences and a furnace
   is recognisable, and a list says which blocks have no model. Models newer than expected are reported, never guessed.
2. **Cameras.** `render draw FILE OUT.png` with a view from a corner that fits the whole build by itself, from a side,
   from a point to a point, straight from above, and a cut at a height that leaves out all above it. Draw at twice the
   size and shrink. This is already of use to an agent, so it comes before light.
3. **Light.** The game's shade by direction, soft corners (ambient occlusion), light from lamps spread through the
   blocks; then the sun's shadow with a depth picture from the sun. Colours of grass, leaves and water.
4. **Grid and labels.** Coordinates along the edges of the views from above, and names at places that the caller gives.
   Needs a font: the player's jar has the game's own as PNG.
5. **What is no block model.** Water, then block entities that the game draws in code: chests, signs, beds, banners with
   their patterns. Then villagers and other entities, whose shapes are not in the jar as data and have to be written
   here.
6. **Half-transparent blocks** (glass, ice, water): after all others, far ones first.

## How agents get it

- Not in the mod's jar. A download of its own in each release, with its SHA-256, and only for agents.
- The mod could offer it to an agent as a tool, "draw this file", that runs the program if it is there and says where to
  get it if not. It should not download anything unasked.
- The jar of the player's game is given as an argument; the mod knows where it is.
- Before it is shipped: link the C runtime into it, or bring `VCRUNTIME140.dll`, and try it on a computer without the
  Build Tools. Collect the licences of Blood and its packages (Blood is MIT; its archive has a notice file).
- CI would have to install Blood 0.0.21 and Clang. Until then it is built by hand.
