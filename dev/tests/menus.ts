// @internals
// Whose a menu is: a script's own is closed when its hands are needed, and one that the player opened never is.
// Menus that come late are tested with a server far away, in server/menus.ts.
import { arena, check, command, done } from './test/check.ts'

const at = (x: number, y: number, z: number) => ({ x, y, z })
const chest = at(200, 101, 203)
const mc = java.type('net.minecraft.client.Minecraft').getInstance(), KeyMapping = java.type('net.minecraft.client.KeyMapping')
/** The player's own finger on the use button, as the game gets it. */
async function press() {
  const key = java.get(mc.options.keyUse, 'key')
  KeyMapping.click(key)
  KeyMapping.set(key, true)
  await tick(3)
  KeyMapping.set(key, false)
}
const within = (action: Promise<unknown>, ticks: number) => Promise.race([action.then(() => 'done', (e) => `${e.name}: ${e.message}`), tick(ticks).then(() => 'waits')])

await arena({ diamond_pickaxe: 1 })
command('setblock 200 101 203 chest', 'setblock 202 101 201 dirt', 'setblock 198 101 201 dirt')
await until(() => world.is(chest, 'chest') && world.is(at(198, 101, 201), 'dirt'), 60)

await check('closes a menu of its own when the hands are needed', async () => {
  await player.interact(chest, { menu: true })
  const said = await within(player.mine(at(202, 101, 201)), 60)
  return said === 'done' && !container.state() || [said, container.state()?.title]
})
await check('leaves one alone that the player opened, right after its own', async () => {
  await player.interact(chest, { menu: true })
  container.close()
  await player.look({ x: 200.5, y: 101.5, z: 203.5 })
  await press()
  if (!(await until(() => container.state(), 40))) return 'the player could not open it'
  const mining = player.mine(at(198, 101, 201)), said = await within(mining, 100), open = container.state()?.title
  container.close()
  await mining.catch(() => {})
  return said === 'waits' && open === 'Chest' || [said, open]
})
await arena()
done()
