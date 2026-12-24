# render

A command-line program, beside the mod and not in its jar, that turns a .litematic into pictures, so that an agent sees
what it designs. It draws on the processor: no GPU, browser or window. It is written in
[Blood](https://github.com/anomalyco/blood) and takes blockstates, models and textures from the player's own Minecraft
jar.

The one command to draw all of a build, from above its south-east corner:

    render draw GAME.jar FILE.litematic OUT.png

`GAME.jar` is `.minecraft/versions/26.4.1/26.4.1.jar`. More of what it can do:

    render draw GAME.jar FILE.litematic OUT.png --view top --cut 3 --grid    as a map with coordinates, without what is
                                                                      above layer 3
    render draw GAME.jar FILE.litematic OUT.png --from 2.5,2.6,9.5 --to 8,2,3    from a point to a point

    render draw GAME.jar FILE.litematic OUT.png --time night --dark    by the light of its lamps, with red stripes where
                                                                      monsters can appear

`render help` has the rest: sides and corners, the angle, the size, names at blocks (`--label`), and commands to look
into files. All that it says about a picture, such as where the eye is and which names are hidden, it writes to its
output.

**Coordinates** are those of the world if the file says where it stood, in `Psychomode.Origin` as `docs/LITEMATIC.md`
has it: files saved by the mod do. `--origin X,Y,Z` names the place of the lowest north-west corner instead and wins.
With neither they count from that corner. The first lines of the output say which it is. Cells of `structure_void`, of
which a file says nothing, are left out.

What it draws and what not:

- Block models as the game has them, with its fixed shade by the direction of a face.
- Light by the rules of the game: 0 to 15 for each block, from the sky and from lamps, stopped by full blocks and by the
  closed sides of slabs and stairs, with soft corners. `--time` chooses the colours. The shadows of the sun are not the
  game's, which has none; `--flat` leaves all of it out.
- What a block gives off and stops is in the game's code, not in its data. `glow.blood` derives it from the model and
  has lists for the rest, for 26.4.1. Unknown blocks count as full ones without light, and the output names them.
- The darkest places are brighter than in the game, and the night is darker than there: one has to see the plan, and to
  see by its lamps.
- Blocks that the game draws with code have no model in its jar. `shapes.blood` has shapes for chests of all kinds,
  shulker boxes, banners with their patterns, heads, decorated pots with their sherds, conduits, bells and statues of
  copper golems, with the numbers of 26.4.1. The few others, such as end portals, become a box with a cross on each
  side, and the output names them. Blocks that the jar doesn't know become a magenta one.
- What is written on signs, on both sides, in the colour of the side; colours of single words are left out.
- Entities in the file: villagers with the clothes of their biome, trade and level, wandering traders, frames with their
  item, armor stands in their pose, boats, minecarts with their load, paintings. All others are a box of their size, and
  the output names them. `--no-entities` leaves all of them out.
- Properties that a file leaves out are taken as the game most likely has them, and the output names those too.
- Grass, leaves and water have the colours of plains, whatever the biome will be.
- Water and lava are flat in their block; the game slopes them where they flow.
- Glass and water are drawn last, far ones first, each mixed with what is behind it. Water takes away more of it the
  longer the way through the water is, so a map shows where a lake is deep.

## Build

It needs Blood **0.0.21** exactly (`toolchain` in `package.blood`): the language changes with every release. On Windows
it also needs Clang 16 or newer with `lld-link.exe`, the Visual Studio Build Tools with C++, and a Windows SDK. Install
Blood from its [release](https://github.com/anomalyco/blood/releases/tag/v0.0.21) with `install.ps1 -Version 0.0.21`;
`-InstallRoot` and `-NoPathUpdate` keep it apart from another version. Name Clang in `BLOOD_CC` if it isn't on the PATH.
Then, in this folder, in PowerShell:

    $env:LINK='libcmt.lib libvcruntime.lib /NODEFAULTLIB:libucrt.lib'; blood build render.main -o render.exe

`LINK` is read by the linker itself. It puts the part of Microsoft's C runtime into the program that Windows doesn't
bring, `VCRUNTIME140.dll`; Blood has no setting for it and refuses such flags in `package.blood`. All else that the
program loads is part of Windows 10 and 11. Without `LINK` the build works too, but its program runs only where that DLL
is installed, so look before you hand one out: `llvm-readobj --coff-imports render.exe` must not name it. The variable
reaches every linker started from the same window, so close it afterwards.

`blood test` runs the tests. Hand out `THIRD-PARTY.md` together with the program: it has the licences of all that is in
it.

The first build fetches Blood's packages `color`, `image`, `math` and `zip` from GitHub, at the commits in
`package.lock`.

After a change to models or cameras, look at the result: `render sample OUT.litematic` writes a schematic with stairs,
fences, doors, rails and the like in a known order (`sample.blood` lists it). In its north-west corner five red blocks
run east, two blue ones south and two green ones up, so a mirrored picture shows at once. `render sample OUT.litematic
drawn` writes one with what the game draws in code, and `render sample OUT.litematic entities` one with entities: in
each row of four they look north, east, south and west.

For a new version of the game, `States.java` asks the game itself about every block state, and
`render states GAME.jar LIST.tsv` says where `glow.blood` differs. The list is not to be committed.

## What was tried, and what wasn't

- **Tests**: 93 in Blood, on a jar and schematics that they make themselves. Planted faults make them fail: a mirrored
  picture, rulers one block off, swapped halves of chests, signs turned the wrong way, a wrong or ignored origin.
- **By eye**, with the jar of 26.4.1: the three samples from several sides, and a real build of 295 states beside the
  pictures of an earlier renderer: every edge and all villagers in the same places.
- **Files that the mod saved** in its live test: drawn at the place that they name, with their villager and frame.
- **Light** against the game's own classes for all 37,840 states: 26 differ, none that matters.
- **Shapes**: of the game's 1310 blocks only `end_portal`, `end_gateway`, `moving_piston` and the upper half of a young
  `pitcher_crop` are still boxes.
- **Time**: a build of some 45,000 cells at 1600 x 900 takes about 0.4 s without light and 0.7 s by day, on a Core
  i5-9600K.
- **Limits**: 256 MB unzipped, 67,108,864 blocks in a region, and 134 million cells in the box around all regions with
  light.

Not verified:

- **A computer without the Visual Studio Build Tools.** Only the list of DLLs was checked. Processors without AVX2 can't
  run it: Blood builds for x86-64-v3. Linux and macOS were not tried.
- Files with entities that Litematica itself wrote, or with regions of a negative size.
- Pictures beside screenshots of the game, and whether monsters do appear on the places that `--dark` marks.
- Other versions of the game, resource packs, and blocks of other mods, which become magenta boxes.
- Signs as before 1.21.5 and before 1.20: only with texts made for the tests.

## What looks different from the game

- Dusk and night are chosen by eye. The shadows of the sun have small steps from close by, and there are none under
  water.
- At the edge of the file, and with `--cut`, the sky shines into what is opened.
- Nothing moves: banners hang straight, chests are shut. Minecarts don't tilt with a rail on a slope.
- Player heads have the usual face. Books on lecterns, what stands wear, who rides in a boat and the pictures of maps
  are missing; the output names them.
- Which of its several looks a stone or a patch of grass has is not the same as in the game, and plants stand in the
  middle of their block.
- Letters that the game's jar doesn't have, such as Chinese ones, are question marks.
- Inside one block, clear faces that cross may be drawn in the wrong order.

## Files

| | |
|---|---|
| `nbt.blood`, `litematic.blood` | NBT, and the regions, palettes and packed block states of a .litematic |
| `state.blood` | Block states, and which models a blockstate file chooses for them |
| `assets.blood` | Models and textures from a Minecraft jar. Never commit or ship one of them: they are Mojang's |
| `bake.blood` | A block state as faces: elements, turns, `uvlock`, tints, and the sides that it covers |
| `rig.blood`, `shapes.blood` | The boxes that the game's code is built of, and with them the blocks without a model |
| `beings.blood` | Entities, and the sizes of those without a shape |
| `signs.blood` | What is written on signs |
| `glow.blood`, `light.blood` | What a block does to light and whether monsters can stand on it; the levels in each cell, soft corners, dark places |
| `hour.blood` | The colours of light at a time of day, and the sun |
| `scene.blood` | All regions at their places, without the faces that nobody can see; water; the cut |
| `camera.blood`, `draw.blood` | Views, and the `draw` command with its options and what it says |
| `raster.blood` | Clipping, depth buffer, perspective-correct textures, glass and water, shrinking for smooth edges |
| `font.blood` | The game's own letters from the jar, each with its width, and rectangles painted over a picture |
| `grid.blood`, `label.blood` | Lines and rulers on a map; names at blocks, and whether a block can be seen |
| `sample.blood`, `bench.blood` | The schematic to look at, and the invented landscape that the drawing is measured with |
| `*_tests.blood` | Tests, on schematics and a jar that they make themselves |
| `THIRD-PARTY.md` | Licences of all that is in the program |
