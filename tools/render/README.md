# render

A command-line program, beside the mod and not in its jar, that will turn a .litematic into pictures, so that an agent
sees what it designs. It draws on the processor: no GPU, browser or window. It is written in
[Blood](https://github.com/anomalyco/blood) and so far a spike: it reads schematics, reads models and textures from the
player's own Minecraft jar, and draws textured quads. It doesn't draw a schematic yet.

    render info FILE.litematic          size, palette and number of blocks of each kind
    render asset GAME.jar MODEL [OUT]   a block model, such as block/furnace, and its textures; OUT.png gets a cube
    render bench OUT.png [SCALE]        draws 25,000 invented quads at 1600 x 900 and says how long it took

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

## Files

| | |
|---|---|
| `nbt.blood`, `litematic.blood` | NBT, and the regions, palettes and packed block states of a .litematic |
| `assets.blood` | Models and textures from a Minecraft jar. Never commit or ship one of them: they are Mojang's |
| `raster.blood` | Clipping, depth buffer, perspective-correct textures, shrinking for smooth edges |
| `bench.blood` | The invented landscape that the drawing is measured with |
| `*_tests.blood` | Tests, on a schematic and a jar that they make themselves |
