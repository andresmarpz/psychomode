# pm_schematic

Schematics without the game: what `schematic.*` of the Java mod does, as pure Blood. The mod gives it the file's
bytes, a way to ask the game for a block state by name, and what is at a place in the world.

| File | |
|---|---|
| `file.blood` | `read_file`: .litematic and vanilla structure, through Marrow's `nbt` |
| `state.blood`, `turn.blood` | A palette entry as a state of this game; mirrored and turned; what a builder decides |
| `grid.blood` | `Loader` puts the cells in their places, a step at a time; `Grid.next` walks them as Java sorts them |
| `todo.blood` | What is still to do |

Limits, as files come from others: 32 MiB unpacked, 64 deep, 1.5 million tags, 4,000,000 cells, 1,024 regions,
65,000 palette entries, no place further out than 30,000,000.

Not as Java:

- A schematic of an older version of the game is not upgraded (no DataFixers): blocks whose names have changed are
  listed as `unknown` and left out.
- Where regions overlap, a block beats air and of two blocks the later one stands. Java keeps both, and then no
  build can finish.
- Only .litematic with `Regions` and vanilla structures, as Java.

`supports` and whether a block `stays` (`todo` with `ready`) are not here: Java asks each block `canSurvive`.

Tests: `marrow mod` runs them. The golden file is made by `marrow/golden/SchematicGolden.java`.
