# render

A command-line program, beside the mod and not in its jar, that turns a .litematic into pictures, so that an agent sees
what it designs. It draws on the processor: no GPU, browser or window. It is written in
[Blood](https://github.com/anomalyco/blood) and takes blockstates, models and textures from the player's own Minecraft jar.

    render draw GAME.jar FILE.litematic OUT.png                       from above the south-east corner, all of it
    render draw GAME.jar FILE.litematic OUT.png --view top --cut 3 --grid    as a map with coordinates, without what is
                                                                      above layer 3
    render draw GAME.jar FILE.litematic OUT.png --from 2.5,2.6,9.5 --to 8,2,3    from a point to a point

    render draw GAME.jar FILE.litematic OUT.png --time night --dark    by the light of its lamps, with red stripes where
                                                                      monsters can appear

`render help` has the rest: sides and corners, the angle, the size, coordinates of the world (`--origin`), names at blocks
(`--label`), and commands to look into files. All that it says about a picture, such as where the eye is and which names
are hidden, it writes to its output.

What it draws and what not:

- Block models as the game has them, with its fixed shade by the direction of a face.
- Light by the rules of the game: 0 to 15 for each block, from the sky and from lamps, stopped by full blocks and by the
  closed sides of slabs and stairs, with soft corners. `--time` chooses the colours. The shadows of the sun are not the
  game's, which has none; `--flat` leaves all of it out.
- What a block gives off and stops is in the game's code, not in its data. `glow.blood` derives it from the model and has
  lists for the rest, for 26.4.1. Unknown blocks count as full ones without light, and the output names them.
- The darkest places are brighter than in the game, and the night is darker than there: one has to see the plan, and to
  see by its lamps.
- Blocks that the game draws with code have no model in its jar. `shapes.blood` has shapes for chests of all kinds,
  shulker boxes, banners with their patterns, heads, decorated pots with their sherds, conduits, bells and statues of
  copper golems, with the numbers of 26.4.1. The few others, such as end portals, become a box with a cross on each side,
  and the output names them. Blocks that the jar doesn't know become a magenta one.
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
Then, in this folder:

    blood test
    blood build render.main -o render.exe

The first build fetches Blood's packages `color`, `image`, `math` and `zip` from GitHub, at the commits in
`package.lock`.

After a change to models or cameras, look at the result: `render sample OUT.litematic` writes a schematic with stairs,
fences, doors, rails and the like in a known order (`sample.blood` lists it). In its north-west corner five red blocks run
east, two blue ones south and two green ones up, so a mirrored picture shows at once. `render sample OUT.litematic drawn`
writes one with what the game draws in code, and `render sample OUT.litematic entities` one with entities: in each row of
four they look north, east, south and west.

For a new version of the game, `States.java` asks the game itself about every block state, and
`render states GAME.jar LIST.tsv` says where `glow.blood` differs. The list is not to be committed.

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
