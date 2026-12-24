# What Psychomode lacks on Marrow

Marrow at `17c07ac4`, read from its source, nothing run. It is about a client mod on a vanilla server.

Since the last version of this file Marrow merged: chunks to the client (#186), inventory, XP, feet, hotbar slot and
entity ids on a server (#188), chat and clipboard (#177), `cfg_set` on disk and trades in menus. Those groups are gone.

## Smallest upstream changes still missing

"Tests" is a lower bound: the largest "Tests" number among the rows of the table that the change unblocks, out of 25.

| | Change | Tests | A mod sees today | Where in the 26.4.1 client | Their `plan.md` | Kind | Text |
|---|---|---|---|---|---|---|---|
| N | A mod may carry native code: `allow_ffi` in the fused pack, the mod's extern services, C callbacks. No script runs without it | 25 | The build is refused | no game part; `cli` pack generator | nothing | design | `native-code.md` |
| P | Health, food, air, armour, flags, velocity, mode, effects, vehicle, crosshair target of the local player | 24 | None of it | `LocalPlayer`: `getHealth`, `getFoodData`, `getAirSupply`, `getArmorValue`, `onGround`, `getDeltaMovement`, `getActiveEffects`, `getVehicle`; `Minecraft.hitResult` | M2.3 names `on_ground`, `entity_health`, for the server | design | `player-vitals.md` |
| B | Block state to name and properties, shapes, hardness, fluids, vanilla tags on a server, bulk reads | 23 | A number; water stops a ray; no vanilla tags | `Block.BLOCK_STATE_REGISTRY`, `BlockStateBase`: `getCollisionShape`, `getDestroySpeed`, `getFluidState`; the adapter already has `blockNameForStateId` | M2.3 names `block_state_id/name` | design; tags and fluid bits are faults | `block-facts.md` |
| A | Press Respawn and Leave Bed; type a sign or book; set a creative slot | 23 | Nothing: these screens are no containers | `LocalPlayer.respawn()`; `InBedChatScreen`; `LocalPlayer.openTextEdit` | nothing | design | - |
| X | `close_local_screen` closes a vanilla screen | 23 | `true`, and the screen stays | `LocalPlayer.closeContainer()` | its doc comment already promises it | fault | `close-screen.md` |
| T | Client events: chat, actionbar, block change; text of title, bossbar, sidebar | 21 | No hook and no read | chat and HUD classes of the client, packet listener | M2.4 is typed event arguments, not these events | design | - |
| M | Item components in a `StackHandle` (names, enchantments, potions, books), menu title, anvil name | 18 | Item hash, count, damage | `ItemStack` data components | nothing | design | - |
| K | `InputWrite` actions for hotbar 1-9, drop, swap hands, inventory | 17 | Nine movement and click actions | `Options.keyHotbarSlots`, `keyDrop`, `keySwapOffhand`, `keyInventory`, mapped as in `actionKeyMapping` | M2.3 has the nine | fault (small PR) | - |
| E | Read an entity: type, position, box, health, name, equipment | 16 | Ids in a box; poses of players; passengers | `ClientLevel.entitiesForRendering`; #188 already mirrors type, box and health, no call reads them | M2.3 `entity_get/pos/look/health/type` (#101) | fault (the data is there) | - |
| W | Time, weather, difficulty, server, heights, sign text, player names, server answers for `settled` | 13 | None of it; player ids without names | `ClientLevel`, `SignBlockEntity`, `PlayerInfo` | nothing; names are their #193 | design | - |
| R | The client's recipes, with inputs and station | 7 | A count | the client's recipe book | M3.2 is server recipes | design | - |

## Faults found beside the list

- **`set_player_slot` and `set_carried` return `true` and change nothing in the game** (since #188 the mirror holds real
  stacks): a server mod that takes items this way duplicates them. Reported as #199, they are fixing it.
- The inventory mirror of #188 also fills the cursor slot, and the runtime draws the cursor stack on its HUD. While a
  vanilla screen is open it may be drawn twice. Needs a look in the game.
- #188 writes the single player inventory from the server thread into one buffer that the client reads, with no
  sequence count. A torn read looks possible.

The issue texts named above are in `%TEMP%\opencode\marrow\issues`.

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
| `event hurt` | 1 | - | no health | P N |
| `event death` | 3 | - | no health | P N |
| `event respawn` | 0 | - | no health | P N |
| `event item` | 0 | `WorldRead.player_slot_get`, polled | engine | N |
| `event menu` | 0 | `Ui.menu_info`, polled | engine | N |
| `event actionbar` | 1 | - | no actionbar text | T N |
| `event key` | 0 | `Input.key_down` (SDL codes), `Ui.gui_screen_open` | engine | N |
| `event block` | 1 | `WorldRead.get_block`, polled | engine | N |
| `player.state` | 24 | `player_pose(0)` (feet and view), `player_selected_slot`, `player_xp` | health, food, air, armour, flags, mode, effects, vehicle | P |
| `player.pos` | 18 | `WorldRead.player_pose(0)`: feet | engine | N |
| `player.target` | 3 | `WorldRead.raycast`: full cubes only | the crosshair hit; entities; shapes | P B E |
| `player.look` | 8 | `InputWrite.turn_view`, `Input.view_angles` | entity positions; points and blocks work | E |
| `player.goTo` | 20 | `action_set_held`, `turn_view`, feet, `get_block` | what a state is; on ground; entity targets | B P E |
| `player.scaffolding` | 4 | the mod's own list | follows goTo | B |
| `player.press` | 14 | `InputWrite.action_set_held`: all nine keys of api.d.ts | engine | N |
| `player.mine` | 16 | `action_set_held` (attack), `get_block` | hardness; holding the tool | B K |
| `player.place` | 9 | `action_click` (use), `get_block` | what a state is; holding the item | B K |
| `player.build` | 4 | `action_click` (use), `get_block` | what a state is; holding the item | B K |
| `player.interact` | 17 | `action_click`, `get_block`, `Ui.gui_screen_open` | what a state is; entities; holding | B E K |
| `player.write` | 1 | - | no typing into the sign screen | A |
| `player.attack` | 4 | `action_click` (attack) | entities; weapon charge | E P |
| `player.use` | 5 | `action_set_held/action_click` (use) | holding the item | K |
| `player.eat` | 6 | `action_set_held` (use), inventory reads | food level; holding the food | P K |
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
| `inventory.write` | 1 | - | no typing into the book screen | A |
| `inventory.create` | 0 | - | no creative slot action | A |
| `container.state` | 18 | `menu_info`, `menu_slots`, `menu_carried`, `menu_data`, `menu_offers`: type, ids, counts, damage, numbers, trades | title, names, enchantments | M |
| `container.take` | 9 | `MenuWrite.menu_click` | engine | N |
| `container.put` | 9 | `MenuWrite.menu_click` | engine | N |
| `container.rename` | 1 | - | no anvil text | M |
| `container.trade` | 1 | `menu_offers`, `menu_select_trade`, `menu_click` | engine | N |
| `container.click` | 1 | `menu_click` | engine | N |
| `container.button` | 1 | `menu_button` | engine | N |
| `container.close` | 23 | `Ui.close_local_screen` returns true and leaves a vanilla screen open | fault, see close-screen | X |
| `region` | 12 | `WorldRead.get_block`: state ids | what a state is; bulk reads | B |
| `world.block` | 8 | `get_block`: a state id | names and properties | B |
| `world.state` | 3 | `get_block`: a state id | properties | B |
| `world.is` | 23 | `Data.tag_has`: not for vanilla tags on a remote server | names, tags | B |
| `world.loaded` | 3 | `WorldRead.is_loaded` | engine | N |
| `world.light` | 12 | `WorldRead.light_at` | engine | N |
| `world.biome` | 0 | `WorldRead.biome_at`: a number | names | B |
| `world.info` | 1 | `Core.mc_code` (version only) | server, difficulty, heights | W |
| `world.height` | 1 | `get_block`, down a column | heights; a bulk read | B W |
| `world.ray` | 1 | `WorldRead.raycast`: full cubes, water too | shapes, fluids | B |
| `world.sign` | 1 | - | no block entity text | W |
| `world.time` | 1 | - | no time or weather in `WorldRead` | W |
| `world.players` | 0 | `WorldRead.player_list`: ids | names (their #193) | W |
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
| `ui.message` | 0 | own HUD lines in Hud2d; none in vanilla's chat | engine | N |
| `ui.highlight` | 1 | `Gpu.line_draw`, `Gpu.camera_pose` (drawing on 26.4.1 not verified) | engine; entity boxes | N E |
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
