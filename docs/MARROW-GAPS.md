# What Psychomode lacks on Marrow

| | Smallest upstream change | Tests of 25 that need it | #123 (`94cef117`) |
|---|---|---|---|
| N | A mod may carry native code: the fused pack allows ffi, provides the mod's extern services and gives C callbacks (marrow/packages/pm_engine/README.md, tried at 76347e50). No script runs without it | 25 | - |
| B | The 26.4.1 host writes the client's chunks into its chunk ring (`ChunkIngestBridge.writeSection`, no caller today), and a mod can turn a state id into name and properties, and ask for shape and tags | 24 | - |
| P | The host publishes the local player each tick: feet, motion, health, food, air, armour, xp, flags, mode, selected slot, effects, what it rides, what the crosshair is on | 24 | - |
| I | The host publishes the player's inventory with no screen open (`HF_PLAYER_INV_ADDR` is read by the runtime and never written) | 24 | Only while a container screen is open |
| M | Menus, after #123: title, item components (names, enchantments, potions, contents), anvil name, villager offers and buying, close the menu | 23 | Most: slots, clicks, buttons, recipe placing |
| A | Actions on vanilla screens that are no container: respawn, leave the bed, type a sign or a book, set a creative slot | 23 | - |
| E | The entity mirror is fed from the client's level, not only `onServerTick`, and a mod can read type, health, box, flags, name, equipment | 22 | - |
| K | `InputWrite` actions for the other keys: hotbar 1-9, drop, swap hands, open inventory | 21 | Clicks stand in while a screen is open |
| T | Client events for a mod: chat line, block change, actionbar, and the text of title, bossbar and sidebar | 21 | - |
| S | A client mod's saved data reaches the disk, per world or server, with no server of ours (`Save.save_blob` needs `world_dir`, `cfg_set` stays in memory) | 14 | - |
| W | Client reads of the world: time and weather, difficulty, server address, height limits, player names, sign and book text, server answers for `settled` | 14 | - |
| R | The client's recipes, with what goes in and where it is made | 13 | Placing a known recipe only |
| C | The client delivers `CMD_CHAT`: `Ui.send_chat` returns true, then the client drops it as an unhandled command | 7 | - |

| api.d.ts | Tests | Today at `2f062542` (read, not run), client mod on a vanilla server | Missing | Group | #123 brings |
|---|---|---|---|---|---|
| `tick` | 25 | ClientTick hook | engine to run it | N |  |
| `frame` | 0 | FrameBegin hook (`.Render`) | engine | N |  |
| `sleep` | 0 | ClientTick hook, `Core.monotonic_ns` | engine | N |  |
| `forever` | 3 | The engine; hooks and `Core` as named | engine | N |  |
| `ticks` | 17 | ClientTick hook | engine | N |  |
| `until` | 24 | ClientTick hook | engine | N |  |
| `every` | 0 | ClientTick hook | engine | N |  |
| `on` | 9 | The engine; hooks and `Core` as named | engine; each event below | N |  |
| `next` | 12 | The engine; hooks and `Core` as named | engine; each event below | N |  |
| `event chat` | 0 | - | no chat hook | T N |  |
| `event hurt` | 1 | - | no health | P N |  |
| `event death` | 3 | - | no health | P N |  |
| `event respawn` | 0 | - | no health | P N |  |
| `event item` | 0 | - | no inventory | I N |  |
| `event menu` | 0 | `Ui.gui_screen_open` (`.Hud`), polled | engine | N | `Ui.menu_info`: which menu |
| `event actionbar` | 1 | - | no actionbar text | T N |  |
| `event key` | 0 | `Input.key_down` (SDL codes), `Ui.gui_screen_open` | engine | N |  |
| `event block` | 1 | - | block hooks are server only, no blocks to compare | B T N |  |
| `player.state` | 24 | `Input.view_angles`; `WorldRead.player_pos` gives the camera | all else | P I |  |
| `player.pos` | 18 | `WorldRead.player_pos`: the camera, so first person only (feet only with an integrated server) | feet | P |  |
| `player.target` | 3 | - | no crosshair hit, and `WorldRead.raycast` sees no blocks | P B E |  |
| `player.look` | 8 | `InputWrite.turn_view`, `Input.view_angles` | entity targets; blocks and points work | E |  |
| `player.goTo` | 20 | `InputWrite.action_set_held`, `turn_view` | blocks, feet, on ground; entity targets | B P E |  |
| `player.scaffolding` | 4 | the mod's own list | follows goTo | B |  |
| `player.press` | 14 | `InputWrite.action_set_held`: all nine keys of api.d.ts | engine | N |  |
| `player.mine` | 16 | `InputWrite.action_set_held` (attack) | blocks; picking the tool | B I K |  |
| `player.place` | 9 | `InputWrite.action_click` (use) | blocks; holding the item | B I K |  |
| `player.build` | 4 | `InputWrite.action_click` | blocks; holding the item | B I K |  |
| `player.interact` | 17 | `InputWrite.action_click`, `Ui.gui_screen_open` | blocks, entities, holding | B E K | `menu_info` for `menu: true` |
| `player.write` | 1 | - | no typing into the sign screen | A |  |
| `player.attack` | 4 | `InputWrite.action_click` (attack) | entities, weapon charge | E P |  |
| `player.use` | 5 | `InputWrite.action_set_held/action_click` (use) | holding the item | I K |  |
| `player.eat` | 6 | `InputWrite.action_set_held` (use) | food level; holding the food | P I K |  |
| `player.hold` | 8 | - | no hotbar key, no inventory | I K | `menu_click` SWAP, only with the inventory screen open |
| `player.chat` | 0 | `Ui.send_chat`: accepted and lost | delivery | C |  |
| `player.command` | 7 | `Ui.send_chat`: accepted and lost | delivery | C |  |
| `player.respawn` | 23 | - | no way to press the death screen | A |  |
| `player.wake` | 0 | - | no way to press "Leave Bed" | A |  |
| `body.take` | 0 | the mod's own | engine | N |  |
| `body.free` | 0 | the mod's own | engine | N |  |
| `withBody` | 5 | the mod's own | engine | N |  |
| `inventory.items` | 13 | - | `WorldRead.player_slot_get` is never filled | I | `menu_slots`, only while a container screen is open |
| `inventory.worn` | 5 | - | same | I | `menu_slots` of the inventory screen |
| `inventory.count` | 23 | - | same | I | `menu_slots`, screen open only |
| `inventory.free` | 13 | - | same | I | `menu_slots`, screen open only |
| `inventory.swap` | 3 | - | no click, no inventory key | K I | `menu_click` SWAP, screen open |
| `inventory.wear` | 5 | - | same | K I | `menu_click`, screen open |
| `inventory.drop` | 0 | - | no drop key | K I | `menu_click` THROW, screen open |
| `inventory.craft` | 7 | - | recipes; opening the inventory | R I K | `menu_click`, `menu_place_recipe` (at a table) |
| `inventory.recipes` | 1 | `Data.recipe_count`: a number | the recipes | R |  |
| `inventory.plan` | 6 | `pm_act` has the planning | recipes, inventory | R I |  |
| `inventory.about` | 8 | `Data.tag_has`, `Assets.localize` (compiled packs; vanilla not verified) | stack, durability, food, fuel, block, worn | R B |  |
| `inventory.read` | 1 | - | no book text | W |  |
| `inventory.write` | 1 | - | no typing into the book screen | A |  |
| `inventory.create` | 0 | - | no creative slot action | A |  |
| `container.state` | 18 | `Ui.gui_screen_open`: open or not | its contents | M | `menu_info/menu_slots/menu_carried/menu_data`: type, ids, counts, damage, numbers; no title, names, enchantments, trades |
| `container.take` | 9 | - | no click | M | `menu_click` |
| `container.put` | 9 | - | no click | M I | `menu_click` |
| `container.rename` | 1 | - | no anvil text | M | no |
| `container.trade` | 1 | - | no offers | M | no, said so in its docs |
| `container.click` | 1 | - | no click | M | `menu_click` |
| `container.button` | 1 | - | no button | M | `menu_button` |
| `container.close` | 23 | - | `Ui.close_local_screen` closes only Marrow's own flag, not a vanilla screen | M | no |
| `region` | 12 | - | `WorldRead.get_block` reads a chunk mirror that nothing fills on 26.4.1, in single player too | B |  |
| `world.block` | 8 | `WorldRead.get_block`: empty | same; names | B |  |
| `world.state` | 3 | `WorldRead.get_block`: empty | same; properties | B |  |
| `world.is` | 23 | `Data.tag_has` for tags | blocks | B |  |
| `world.loaded` | 3 | `WorldRead.is_loaded`: false | chunks | B |  |
| `world.light` | 12 | `WorldRead.light_at`: empty | chunks | B |  |
| `world.biome` | 0 | `WorldRead.biome_at`: empty | chunks; names | B |  |
| `world.info` | 1 | `Core.mc_code` (version only) | server, difficulty, heights | W |  |
| `world.height` | 1 | - | chunks | B |  |
| `world.ray` | 1 | `WorldRead.raycast`: empty | chunks, shapes | B |  |
| `world.sign` | 1 | - | no block entity text | W |  |
| `world.time` | 1 | - | no time or weather in `WorldRead` | W |  |
| `world.players` | 0 | `WorldRead.player_list`: integrated server only | names | W E |  |
| `world.sees` | 13 | `WorldRead.raycast`: empty | chunks | B P |  |
| `world.find` | 15 | `WorldRead.get_block`: empty | chunks | B |  |
| `world.entities` | 16 | `WorldRead.entity_query_box`: ids, integrated server only | entities on a server; what they are | E |  |
| `world.entity` | 14 | same | same | E |  |
| `world.settled` | 13 | - | no sign of the server's answer | W |  |
| `schematic.files` | 0 | - | the engine can read the folder | N |  |
| `schematic.placements` | 1 | - | Litematica is a Fabric mod: empty by design, open by file | N |  |
| `schematic.open` | 1 | - | files and NBT in the engine; block names | N B |  |
| `schematic.state` | 1 | - | same | N B |  |
| `schematic.todo` | 1 | - | same, and the world | N B |  |
| `ui.status` | 9 | `Ui.surface`, `Ui.glyph_run` in Hud2d | engine | N |  |
| `ui.toast` | 5 | `Ui.surface`, `Ui.glyph_run` in Hud2d | engine | N |  |
| `ui.message` | 0 | own HUD lines in Hud2d; none in vanilla's chat | engine | N |  |
| `ui.highlight` | 1 | `Gpu.line_draw`, `Gpu.camera_pose` (drawing on 26.4.1 not verified) | engine; entity boxes | N E |  |
| `ui.clear` | 0 | the mod's own | engine | N |  |
| `ui.hud` | 21 | - | no title, actionbar, bossbar, sidebar | T |  |
| `ui.ask` | 6 | `Ui.sense`, `Ui.text_edit`, `Ui.capture_mouse` (a screen of its own not verified) | engine | N |  |
| `agent.ask` | 1 | - | no socket or channel to an agent: the engine or the proxy has to | N |  |
| `agent.tell` | 2 | - | same | N |  |
| `console` | 25 | `Core.log` | engine | N |  |
| `scripts.list` | 8 | The engine; hooks and `Core` as named | engine reads the folder | N |  |
| `scripts.run` | 9 | The engine; hooks and `Core` as named | engine | N |  |
| `scripts.call` | 6 | The engine; hooks and `Core` as named | engine | N |  |
| `scripts.stop` | 9 | The engine; hooks and `Core` as named | engine | N |  |
| `scripts.send` | 3 | The engine; hooks and `Core` as named | engine | N |  |
| `args` | 10 | `Core.cfg_get_str` | engine | N |  |
| `memory.get` | 13 | `Save.cfg_get`: until the game ends | disk | S |  |
| `memory.set` | 8 | `Save.cfg_set`: same | disk | S |  |
| `memory.chests` | 2 | - | disk; what is in a menu, and where | S M B | `menu_slots` for the contents |
| `memory.failed` | 1 | `Save.cfg_set`: in memory | disk | S |  |
| `memory.failure` | 1 | `Save.cfg_get` | disk | S |  |
| `memory.worked` | 1 | `Save.cfg_set` | disk | S |  |
| `places.set` | 1 | `Save.cfg_set` | disk; feet | S P |  |
| `places.get` | 1 | `Save.cfg_get` | disk | S |  |
| `places.list` | 1 | `Save.cfg_get` | disk | S |  |
| `places.forget` | 1 | `Save.cfg_set` | disk | S |  |
| `places.allows` | 7 | `Save.cfg_get` | disk | S |  |
| `store.get` | 1 | `Save.cfg_get` | disk | S |  |
| `store.set` | 1 | `Save.cfg_set` | disk | S |  |
| `structuredClone` | 0 | the engine's own | engine | N |  |
| `atob` | 0 | the engine's own | engine | N |  |
| `btoa` | 0 | the engine's own | engine | N |  |
| `crypto` | 0 | the engine's own | engine | N |  |
