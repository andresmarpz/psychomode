# The file: .litematic

Buildings go between the mod, agents and other programs as `.litematic`, the format of the mod
[Litematica](https://github.com/maruohon/litematica). `schematic.save` writes it, `schematic.open` reads it, and
Litematica opens it. This page is all that a reader or writer in another language needs. It describes version 7, as
Litematica 0.30.2 writes it for Minecraft 26.4.1, and what we add. In the mod it is `api/Litematic.java`.

The file is NBT, big-endian, packed with gzip, with a root compound without a name.

## Root

| Key | Type | |
|---|---|---|
| `MinecraftDataVersion` | int | The version of the game whose names of blocks these are, such as 5141 |
| `Version`, `SubVersion` | int | 7 and 1. Litematica refuses a file without `Version` |
| `Metadata` | compound | For people, see below |
| `Regions` | compound | One compound for each region, by its name. The mod writes one region |
| `Psychomode` | compound | Ours: where it stood, see below. It may be missing |

`Metadata` has `Name`, `Author` and `Description` (strings), `RegionCount`, `TotalVolume` and `TotalBlocks` (ints; the
last without air), `TimeCreated` and `TimeModified` (longs, milliseconds since 1970) and `EnclosingSize` (compound of
ints `x`, `y`, `z`). Nothing in it is needed to read the blocks. Never read a place out of `Description`.

## Region

| Key | Type | |
|---|---|---|
| `Position` | compound of ints `x`, `y`, `z` | Where the region lies, counted from the origin of the file |
| `Size` | the same | Along each axis. **It may be negative**: the region then reaches back from its position, which it includes |
| `BlockStatePalette` | list of compounds | The block states that occur |
| `BlockStates` | long array | For each cell an index into the palette, packed |
| `TileEntities` | list of compounds | Block entities |
| `Entities` | list of compounds | |
| `PendingBlockTicks`, `PendingFluidTicks` | lists | Only a server knows these. The mod writes them empty |

**The lowest corner** of a region is, along each axis, `Position` when `Size` is positive, else `Position + Size + 1`.
Cells always count from there, whatever the signs. Writers should use positive sizes; the mod does, with a
`Position` of zeros.

**Cells** go along x first, then z, then y: `index = (y * depth + z) * width + x`, with width, height and depth being
the sizes without their signs.

**Bits**: a cell takes as many as the largest index of the palette needs, `ceil(log2(length of the palette))`, and 2 at
least. Cell `i` begins at bit `i * bits`, counted from the lowest bit of the first long. There are no gaps: a cell may
begin in the high bits of one long and end in the low bits of the next. The array has `ceil(cells * bits / 64)` longs.

**A palette entry** has `Name`, "minecraft:oak_stairs", and `Properties`, a compound of strings, if the block has any.

- **The first entry must be `minecraft:air`**, also when no cell is air, and no entry may occur twice. Litematica puts
  air first by itself: with another block there, all blocks of the file shift by one, without a warning.
- Write all properties. Readers take the usual value for one that is missing, and not every reader knows it.
- Read properties by their names. Their order says nothing.
- Newer versions of the game write `id` and `properties` for block states elsewhere. Readers may accept these too;
  writers use the names above.

## Where it stood

```
Psychomode: { Origin: { x: int, y: int, z: int }, Dimension: "minecraft:overworld" }
```

`Origin` is the place in the world where position 0 0 0 of the file was. So a cell stood at

    Origin + lowest corner of its region + (x, y, z) in the region

and placing the file there in Litematica, not turned or mirrored, puts every block where it was.

- When `Psychomode` or `Origin` is missing, the file doesn't say where it stood. Ask; never take 0 0 0 or the text in
  `Description` for it. The mod writes the place there too, for a person who places the file by hand.
- **Litematica drops it** when it saves the file again, as it does with all keys that it doesn't know. That is wanted:
  whoever changed the file there may have moved it.
- Other programs may write `Psychomode` as well. More keys may come; pass over those that you don't know.
- It tells whoever gets the file where a base is. Take `Psychomode` and the description out before sharing it.

## Air, and nothing said

These are two things, and a reader must not mix them up:

- `minecraft:air`, `cave_air` and `void_air`: **there is to be nothing here**. A block found there is one too many.
- `minecraft:structure_void`: **the file says nothing of this cell.** Whatever is there may stay. Someone who plans a
  building fills the plain ground around it with this, not with air.

It is the game's own block for that purpose. Litematica passes over it when it places a file, and so does
`schematic.open`: `schematic.state` gives null there and `schematic.todo` never names it. Only the verifier of
Litematica doesn't know the difference, and lists blocks found in such cells as extra.

A region doesn't have to be one box around everything: several regions, each around one part, say nothing of what is
between them, and every reader understands that.

`schematic.save` never writes `structure_void` for something that is not loaded. It fails instead and names the missing
part: half an area looks like a whole one to people and to programs that draw it. A block `structure_void` that really
stands in the world is saved as what it is, and so becomes a cell of which nothing is said.

## Block entities and entities

**A block entity** is a compound with `id`, such as "minecraft:sign", ints `x`, `y`, `z` counted from the lowest corner
of the region, and its data as the game saves it. The mod writes only what a server tells every client: the text of
signs, the patterns of banners, the owners of heads, what lies on a shelf or a campfire.

**`Items`** is what a chest, barrel or shulker box holds: a list of `{ Slot: byte, id, count, components }`.

- No `Items`: **not known.** That is the usual case, as a client doesn't know it before the chest is opened.
- An empty list: known to be empty.
- The mod writes it only when asked to, and as it was when the chest was last open. A double chest is two block entities
  with 27 slots each.

**An entity** is a compound with `id`, `Pos` (list of three doubles) and its data as the game saves it. `Pos`, and the
int arrays `block_pos`, `leash` and `home_pos`, are counted from `Position` of the region, which in files of the mod is
its lowest corner. Who rides on an entity is in its `Passengers`, with a `Pos` counted the same way. Players are never
in a file.

A client isn't told everything of an entity either, and the game then saves its usual value. Rely on what can be seen,
such as the place, the kind, a name, the equipment, and `VillagerData` of a villager. Trades, experience, stock and
gossip in such a file mean nothing.

## Limits

The mod writes 4,000,000 cells at most and reads what fits in memory. A reader should check that `BlockStates` is long
enough before it unpacks, that no index is outside of the palette, and that the three sizes multiplied don't overflow.
