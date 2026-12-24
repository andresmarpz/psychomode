# survey: reading an area

`world.survey(from, to)` tells what an area looks like from above, and its `map` is the same as text. What it does and
what it can't know is in `api.d.ts`. Delete this file when saving an area has landed; the last part goes to `docs/STATUS.md`.

| | |
|---|---|
| `api/Nature.java` | Natural, built, field, water, by the id of a block and the dimension. Knows nothing of the game |
| `api/Survey.java` | Columns, boxes of built things, what is not loaded. Asks a `Land` for blocks and knows nothing of the game |
| `api/SurveyMap.java` | The text map |
| `api/SurveyApi.java` | The game's side: the `Land` of loaded chunks, villagers, placements, what scripts get |

## For saving an area

- **Loaded or not** is asked per chunk, never by a block: `level.getChunkSource().getChunk(cx, cz, ChunkStatus.FULL, false)` is
  null when the client doesn't have it. `level.getBlockState` gives `void_air` there, which passes `isAir()`, and that is how
  something not loaded becomes air. `SurveyApi.Loaded` does it so: it asks once for each chunk and keeps the answer and the
  chunk, so an area that is walked out of meanwhile doesn't change halfway. That class can be shared as it is.
- `Survey.unloaded()` gives those columns as few boxes, cut to the area; scripts get them as `unloaded`. It is empty exactly
  when all columns are loaded. So a save that refuses half an area can say which part is missing, in the same words.
- A chunk is there from the sky to the bottom or not at all, so loaded is a question of columns only.
- Blocks are read on a worker thread (`Api.work`), as `world.find` does. Entities are read afterwards on the client thread;
  block entities should be too.
- An entity that is missing is not known to be absent: servers tell only of those near the player, less far than chunks.
  What is in a chest the client doesn't know until it is opened, and a chunk says nothing of that.
- **The survey is no source of blocks for a file.** It stops at the ground and leaves out plants, and natural blocks that a
  player placed count as ground. `region()` or the chunks have all blocks, but `region()` writes `void_air` for what is not
  loaded and takes 4,000,000 blocks at most.
- `schematic.placements()` gives `from` and `to` now, the room that a placement takes in the world. With them a test can see
  where Litematica has put a file.

## For checking a plan against the world

- With `columns: true`: `ground` is there below water and below buildings too, `water - bed` is the depth, `kinds` tells what is
  free. A plan should treat `?` and `%` as unknown, not as free.
- `built` with `cut` may go on outside of the area.

## Verified

- Unit tests on an invented land, and the live test `survey` at 1x: in the test game, and with the real jar beside the
  user's mods.
- With Litematica 0.30.2, a hut placed in each of the four rotations: `from` and `to` were the corners of its blocks each
  time, and a survey listed it only when it reached into the area. Done by hand, there is no test for it.
- A real scan of 103 x 123 columns: the height and the bed were the same in every column that both took for land, and for
  water. They differ in what counts as built: the old rule skipped whatever had "waterlogged" in its state, so chests, slabs
  and rails; it took water in caves under the land for a lake; and it took `cave_air`, sugar cane and logs for built.
- `dev/bench/survey.ts`, 100 x 120 columns with their heights, on a flat world with nothing built and a busy computer: a
  survey took 20 to 55 ms, at worst 916. The worst frame was 59 to 357 ms with surveys and 71 to 294 without, so
  what they cost the picture is lost in the noise.

## Not verified

- The Nether and the End, blocks of other mods, a Realm or another server, several parts or a mirror in a placement.
- What it costs over a large base with thousands of built blocks, in the game. Finding the boxes is on the worker too.
- Whether a model reads the map well. It counts columns by the marks above, which are 10 apart.

## Known limits

- A roof of stone or dirt is ground to it, and hides the house. Terracotta of the badlands' colours is always natural.
- What stands on land and touches is one thing: a wall round a base makes one box of all that it touches.
