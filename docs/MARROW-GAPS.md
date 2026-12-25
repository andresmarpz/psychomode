# What Psychomode lacks on Marrow

Marrow at `ad37ec95`, read from its source, nothing run. It is about a client mod on a vanilla server.

Merged since the last version of this file: player vitals and effects (#207), inventory writes (#205), closing a
vanilla container (#209). Those groups are gone. In review: the key actions (#221) and the entity read (#227).

## Fields of `player.state()` without a source

At the pinned Marrow these fields of `api.d.ts` are not in the object at all, so a script reads `undefined`:

- `using`: nothing tells whether the player is using an item.
- `fishing`: Marrow tells neither whose a float is nor whether a fish bites. Only the float of a script's own cast is
  told: the one that appears by the eyes, the way they look, and none when two do. One cast by hand is not told. The bite
  is read from the float's motion. Upstream it would need the float's owner and its biting flag.
- `gliding`, `onFire`: absent while the player is not among the mirrored entities. There is no flag for gliding:
  it is worked out from a body 0.6 high in the air under an elytra.

## `player.state().attack` is reckoned

Nothing tells how charged the weapon is. It is worked out from the last click of a script's `player.attack` and the
item's attack speed: a hit by hand, haste and mining fatigue are not seen, and a weapon just taken in hand counts as
charged. A test that reads it measures whether a script leaves unused what the mod takes to be charged.

## `world.settled` is partly a guess

The server confirms what is done to blocks by number (`WorldRead.block_acks`), so a mined or placed block is settled
within a tick or two. For all else Marrow passes nothing on: menus, attacks, a use (which may be on an entity), lines of
chat and commands are taken to be answered 40 ticks after the last of them. A server that lags longer than 2 seconds has
not answered then, and the script is told it has. Unlike the Java version, a block mined while the server stood still,
which it confirms and breaks later, is not waited for.

## Schematics

- `marrow.Files` reads only under `config/psychomode/`, whole files of at most 1 MiB, with no offset to read a part, and
  writes none. So the schematics folder is `config/psychomode/schematics/` and `schematic.save` is `NotThere`.
- `schematic.todo` goes over all cells in one call, and that call is one frame. In a test game: a hut of 174 blocks
  0.2 to 0.5 ms (1.4 to 2.8 ms with `ready`), a schematic of 400,000 blocks 0.35 to 0.45 s, far over the 50 ms wanted.
  Left to try: read the world by sections (`get_blocks`), order only as many candidates as `limit` takes, and, for
  `near` with `limit`, walk the cells nearest first and stop early (`left` and the item counts still need all cells).
  Keeping counts between calls can't be trusted: no mod hears of a client chunk that is loaded anew.
- Nothing asks a block whether it would stay (`canSurvive`): `supports` of `schematic.open` is empty, and `ready`
  only asks for something to place against.

## Smallest upstream changes still missing

"Tests" is a lower bound: the largest "Tests" number among the rows of the table that the change unblocks, out of 25.

| | Change | Tests | A mod sees today | Where in the 26.4.1 client | Their `plan.md` | State | Text |
|---|---|---|---|---|---|---|---|
| N | The script engine. Marrow allows no native code in a mod (#212, closed), so it is ours, in pure Blood | 25 | - | no game part | - | our work | - |
| B | Block state to name and properties, shapes, hardness, fluids, vanilla tags on a server, bulk reads | 23 | A number; water stops a ray; no vanilla tags | `Block.BLOCK_STATE_REGISTRY`, `BlockStateBase` | M2.3 names `block_state_id/name` | issue #228 | `block-facts.md` |
| A | Press Respawn and Leave Bed; type a sign or book; set a creative slot | 23 | Nothing: these screens are no containers | `LocalPlayer.respawn()`, `InBedChatScreen`, the sign and book screens, `handleCreativeModeItemAdd` | nothing | text ready; respawn and bed are a small PR | `respawn-and-text.md` |
| T | Chat, actionbar, titles, boss bars, sidebar as the client has them; block changes | 21 | No hook and no read | `ChatListener`, `Hud`, `BossHealthOverlay`, `Scoreboard` | M2.4 is typed event arguments, not these | text ready | `client-events.md` |
| M | Item components (names, enchantments, durability, potions, books), menu title, anvil name | 18 | Item hash, count, damage | `ItemStack` data components, `AnvilMenu.setItemName` | nothing | text ready; title and anvil name are a small PR | `item-components.md` |
| K | `InputWrite` actions for hotbar 1-9, drop, swap hands, inventory | 17 | Nine movement and click actions | `Options.keyHotbarSlots` and others | M2.3 has the nine | PR #221 | - |
| E | Read an entity: type, position, box, health | 16 | Ids in a box; poses of players; passengers | the mirror of #188 | M2.3 `entity_get` (#101) | PR #227; name and equipment are not in it | - |
| W | Time, weather, difficulty, heights, server address, sign text | 13 | None of it (`Admin` only writes time and weather) | `ClientLevel`, `SignBlockEntity`, `ServerData` | nothing | text ready | `world-info.md` |
| R | The client's recipes, with inputs and station | 7 | A count of pack recipes | `ClientRecipeBook` | M3.2 is server recipes | text ready | `client-recipes.md` |

## Small pull requests named, not built

- A: `InputWrite.respawn()` and `InputWrite.leave_bed()`, only while dead or asleep.
- M: `Ui.menu_title` and `MenuWrite.menu_rename` (the anvil's text field, 50 characters).
- W, a plain fault: the runtime reads `HF_WORLD_TIME_TICKS` and the 26.4.1 host never writes it. No mod call shows
  the value, so what it costs a mod is not verified.

## Faults found beside the list

- `MenuWrite.menu_place_recipe` takes a recipe id that no mod call hands out (part of R).
- `menu_slots` drops whether a stack has components (part of M).
- Seen at `17c07ac4`, not looked at since: while a vanilla screen is open the cursor stack may be drawn twice, and the
  single player inventory is written by the server thread into one buffer the client reads, with no sequence count.
- Still in no group: the weapon charge (`player.attack`) and the server's answer for `world.settled`.

The issue texts named above are in `%TEMP%\opencode\marrow\issues`.

## Named stacks in the bundled scripts

`inventory.count(item, { plain: true })` counts what `put` by name takes. `smelt`, `make`, `cook` and the keeper's
smelting plan with it. Not verified with named stacks, and counting them: `stash.ts`, `schematic.ts`, the tables in
`lib.ts` and `guard.ts`.

## Per call


| api.d.ts | Tests | Today, client mod on a vanilla server | Missing | Group |
|---|---|---|---|---|
| `tick` | 25 | ClientTick hook | engine to run it | N |
| `frame` | 0 | FrameBegin hook (`.Render`) | engine | N |
| `sleep` | 0 | ClientTick hook, `Core.monotonic_ns` | engine | N |
| `forever` | 3 | The engine; hooks and `Core` as named | engine | N |
| `ticks` | 17 | ClientTick hook | engine | N |
| `until` | 24 | ClientTick hook | engine | N |
| `every` | 0 | ClientTick hook | engine | N |
| `on` | 9 | The engine; hooks and `Core` as named | engine; each event below | N |
| `next` | 12 | The engine; hooks and `Core` as named | engine; each event below | N |
| `event chat` | 0 | - | no chat hook | T N |
| `event hurt` | 1 | `player_vitals`, polled | engine | N |
| `event death` | 3 | `player_vitals`, polled | engine | N |
| `event respawn` | 0 | `player_vitals`, polled | engine | N |
| `event item` | 0 | `WorldRead.player_slot_get`, polled | engine | N |
| `event menu` | 0 | `Ui.menu_info`, polled | engine | N |
| `event actionbar` | 1 | - | no actionbar text | T N |
| `event key` | 0 | `Input.key_down` (SDL codes), `Ui.gui_screen_open` | engine | N |
| `event block` | 1 | `WorldRead.get_block`, polled | engine | N |
| `player.state` | 24 | `player_pose`, `player_vitals`, `player_effects`, `player_selected_slot`, `player_xp` | engine | N |
| `player.pos` | 18 | `WorldRead.player_pose(0)`: feet | engine | N |
| `player.target` | 3 | `player_vitals`: the crosshair hit | entity reads (#227); shapes | B E |
| `player.look` | 8 | `InputWrite.turn_view`, `Input.view_angles` | entity positions; points and blocks work | E |
| `player.goTo` | 20 | `action_set_held`, `turn_view`, feet, `get_block`, `player_vitals` (on ground) | what a state is; entity targets | B E |
| `player.scaffolding` | 4 | the mod's own list | follows goTo | B |
| `player.press` | 14 | `InputWrite.action_set_held`: all nine keys of api.d.ts | engine | N |
| `player.mine` | 16 | `action_set_held` (attack), `get_block` | hardness; holding the tool | B K |
| `player.place` | 9 | `action_click` (use), `get_block` | what a state is; holding the item | B K |
| `player.build` | 4 | `action_click` (use), `get_block` | what a state is; holding the item | B K |
| `player.interact` | 17 | `action_click`, `get_block`, `Ui.gui_screen_open` | what a state is; entities; holding | B E K |
| `player.write` | 1 | - | no typing into the sign screen; asked for in Marrow's #344 | A |
| `player.attack` | 4 | `action_click` (attack) | entity reads (#227); weapon charge | E |
| `player.use` | 5 | `action_set_held/action_click` (use) | holding the item | K |
| `player.eat` | 6 | `action_set_held` (use), inventory reads, `player_vitals` (food) | holding the food (#221) | K |
| `player.hold` | 8 | `menu_click` SWAP, only while a container screen is open | no hotbar key | K |
| `player.chat` | 0 | `Ui.send_chat`, delivered (#177) | engine | N |
| `player.command` | 7 | `Ui.send_chat` with `/` | engine | N |
| `player.respawn` | 23 | - | no way to press the death screen | A |
| `player.wake` | 0 | - | no way to press "Leave Bed" | A |
| `body.take` | 0 | the mod's own | engine | N |
| `body.free` | 0 | the mod's own | engine | N |
| `withBody` | 5 | the mod's own | engine | N |
| `inventory.items` | 13 | `player_slot_get(0, 0..40)`: item hash, count, damage | names, enchantments, potions | M N |
| `inventory.worn` | 5 | `player_slot_get`, slots 36-40 | engine | N |
| `inventory.count` | 23 | `player_slot_get` | engine | N |
| `inventory.free` | 13 | `player_slot_get` | engine | N |
| `inventory.swap` | 3 | `menu_click` SWAP, screen open only | no inventory key | K |
| `inventory.wear` | 5 | `menu_click`, screen open only | no inventory key | K |
| `inventory.drop` | 0 | `menu_click` THROW, screen open only | no drop key | K |
| `inventory.craft` | 7 | `menu_click`, `menu_place_recipe` (at a table) | the recipes; opening the inventory | R K |
| `inventory.recipes` | 1 | `Data.recipe_count`: a number | the recipes | R |
| `inventory.plan` | 6 | inventory reads; `pm_act` has the planning | the recipes | R |
| `inventory.about` | 8 | `Data.tag_has` (not for vanilla tags on a remote server), `Assets.localize` (vanilla not verified) | stack size, durability, food, fuel, block, worn slot; tags | M B R |
| `inventory.read` | 1 | - | no book text (an item component) | M |
| `inventory.write` | 1 | - | no typing into the book screen; asked for in Marrow's #344 | A |
| `inventory.create` | 0 | - | no creative slot action | A |
| `container.state` | 18 | `menu_info`, `menu_slots`, `menu_carried`, `menu_data`, `menu_offers`: type, ids, counts, damage, numbers, trades | title, names, enchantments | M |
| `container.take` | 9 | `MenuWrite.menu_click` | engine | N |
| `container.put` | 9 | `MenuWrite.menu_click` | engine | N |
| `container.rename` | 1 | - | no anvil text; asked for in Marrow's #344 | M |
| `container.trade` | 1 | `menu_offers`, `menu_select_trade`, `menu_click` | engine | N |
| `container.click` | 1 | `menu_click` | engine | N |
| `container.button` | 1 | `menu_button` | engine | N |
| `container.close` | 23 | `Ui.close_local_screen` | engine | N |
| `region` | 12 | `WorldRead.get_block`: state ids | what a state is; bulk reads | B |
| `world.block` | 8 | `get_block`: a state id | names and properties | B |
| `world.state` | 3 | `get_block`: a state id | properties | B |
| `world.is` | 23 | `Data.tag_has`: not for vanilla tags on a remote server | names, tags | B |
| `world.loaded` | 3 | `WorldRead.is_loaded` | engine | N |
| `world.light` | 12 | `WorldRead.light_at` | engine | N |
| `world.biome` | 0 | `WorldRead.biome_at`: a number | names | B |
| `world.info` | 1 | `Core.mc_code` (version only) | server address, difficulty, heights | W |
| `world.height` | 1 | `get_block`, down a column | heights; a bulk read | B W |
| `world.ray` | 1 | `WorldRead.raycast`: full cubes, water too | shapes, fluids | B |
| `world.sign` | 1 | - | no block entity text | W |
| `world.time` | 1 | - | no time or weather in `WorldRead` | W |
| `world.players` | 0 | `player_list`, `player_name` | engine | N |
| `world.sees` | 13 | `WorldRead.raycast`: full cubes, water too | shapes, fluids | B |
| `world.find` | 15 | `get_block` over the chunks | names; a bulk read | B |
| `world.entities` | 16 | `WorldRead.entity_query_box`: ids | type, position, health, name | E |
| `world.entity` | 14 | same; `player_pose` for players | the same | E |
| `world.survey` | 1 | `get_block`, `sees_sky` | names; a bulk read | B N |
| `world.settled` | 13 | - | no sign of the server's answer | W |
| `schematic.files` | 0 | - | the engine can read the folder | N |
| `schematic.placements` | 1 | - | Litematica is a Fabric mod: empty by design, open by file | N |
| `schematic.open` | 1 | - | files and NBT in the engine; block names | N B |
| `schematic.state` | 1 | - | the same | N B |
| `schematic.todo` | 1 | `get_block` | the same | N B |
| `schematic.save` | 1 | `get_block` | names and properties; block entity contents, entities | B E N |
| `ui.status` | 9 | `Ui.surface`, `Ui.glyph_run` in Hud2d | engine | N |
| `ui.toast` | 5 | `Ui.surface`, `Ui.glyph_run` in Hud2d | engine | N |
| `ui.message` | 0 | a notice as `ui.toast` shows it: Marrow has no chat line that only the player sees | such a line (vanilla `ChatComponent.addClientSystemMessage`) | engine | N |
| `ui.highlight` | 1 | outlines with `Gpu.line_draw`; a wall hides them, `through` or not; no fill and no label | lines without a depth test (`BEAM_XRAY_DASH`: drawn on Marrow `main` since #468, not at the pin); text in the world, or the view and projection matrices | engine; entity boxes | N E |
| `ui.clear` | 0 | the mod's own | engine | N |
| `ui.hud` | 21 | - | no title, actionbar, bossbar, sidebar | T |
| `ui.ask` | 6 | `Ui.sense`, `Ui.text_edit`, `Ui.capture_mouse` (a screen of its own not verified) | engine | N |
| `agent.ask` | 1 | - | no socket or channel to an agent: the engine or the proxy has to | N |
| `agent.tell` | 2 | - | same | N |
| `console` | 25 | `Core.log` | engine | N |
| `scripts.list` | 8 | The engine; hooks and `Core` as named | engine reads the folder | N |
| `scripts.run` | 9 | The engine; hooks and `Core` as named | engine | N |
| `scripts.call` | 6 | The engine; hooks and `Core` as named | engine | N |
| `scripts.stop` | 9 | The engine; hooks and `Core` as named | engine | N |
| `scripts.send` | 3 | The engine; hooks and `Core` as named | engine | N |
| `args` | 10 | `Core.cfg_get_str` | engine | N |
| `memory.get` | 13 | `Save.cfg_set/cfg_get`, written to `config/<mod_id>.bcfg` (#154) | engine | N |
| `memory.set` | 8 | `Save.cfg_set/cfg_get`, written to `config/<mod_id>.bcfg` (#154) | engine | N |
| `memory.chests` | 2 | `Save.cfg_set/cfg_get`, written to `config/<mod_id>.bcfg` (#154) | engine; names of what is in a chest | N M |
| `memory.failed` | 1 | `Save.cfg_set/cfg_get`, written to `config/<mod_id>.bcfg` (#154) | engine | N |
| `memory.failure` | 1 | `Save.cfg_set/cfg_get`, written to `config/<mod_id>.bcfg` (#154) | engine | N |
| `memory.worked` | 1 | `Save.cfg_set/cfg_get`, written to `config/<mod_id>.bcfg` (#154) | engine | N |
| `places.set` | 1 | `Save.cfg_set/cfg_get`, written to `config/<mod_id>.bcfg` (#154) | engine | N |
| `places.get` | 1 | `Save.cfg_set/cfg_get`, written to `config/<mod_id>.bcfg` (#154) | engine | N |
| `places.list` | 1 | `Save.cfg_set/cfg_get`, written to `config/<mod_id>.bcfg` (#154) | engine | N |
| `places.forget` | 1 | `Save.cfg_set/cfg_get`, written to `config/<mod_id>.bcfg` (#154) | engine | N |
| `places.allows` | 7 | `Save.cfg_set/cfg_get`, written to `config/<mod_id>.bcfg` (#154) | engine | N |
| `store.get` | 1 | `Save.cfg_set/cfg_get`, written to `config/<mod_id>.bcfg` (#154) | engine | N |
| `store.set` | 1 | `Save.cfg_set/cfg_get`, written to `config/<mod_id>.bcfg` (#154) | engine | N |
| `structuredClone` | 0 | the engine's own | engine | N |
| `atob` | 0 | the engine's own | engine | N |
| `btoa` | 0 | the engine's own | engine | N |
| `crypto` | 0 | the engine's own | engine | N |
