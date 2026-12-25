// Gathering where it is easy to come to harm or to find nothing.
import { arena, check, command, done, settled } from './test/check.ts'

let hurt = 0
on('hurt', (h) => { hurt += h.lost })
const gather = (o: Record<string, any>) => scripts.call('gather', { builds: 'yes', range: 12, ...o })
/** A pool of 9 by 9, six deep, with a rock in it that ends two below the surface. */
const pool = async () => {
  command('fill 203 95 196 211 100 204 water', 'fill 203 94 196 211 94 204 deepslate', 'fill 205 95 198 209 98 202 stone', 'fill 185 95 185 202 100 215 dirt', 'fill 212 95 185 215 100 215 dirt', 'fill 203 95 185 211 100 195 dirt', 'fill 203 95 205 211 100 215 dirt')
  await settled(); await tick(10); hurt = 0
}

await arena({ stone_pickaxe: 1 })
await pool()
await check('comes up for air when the stone is under water', async () => {
  await gather({ block: 'stone', count: 20 })
  return inventory.count('cobblestone') >= 20 && hurt === 0 && player.state().health === 20 || [inventory.count('cobblestone'), hurt, player.state().air]
})
await arena({ stone_pickaxe: 1 })
await pool()
command('fill 192 101 198 193 102 200 stone')
await settled()
await check('takes the dry stone first', async () => {
  await gather({ block: 'stone', count: 12 })
  return inventory.count('cobblestone') >= 12 && hurt === 0 && world.is({ x: 205, y: 98, z: 200 }, 'stone') && world.is({ x: 192, y: 101, z: 198 }, 'air') || [inventory.count('cobblestone'), hurt]
})
await arena({ stone_pickaxe: 1 })
command('fill 185 95 185 215 100 215 dirt', 'fill 204 101 199 205 101 201 coal_ore')
await settled()
await check('counts coal when it mines ore', async () => { await gather({ block: '*_ore', count: 4 }); return inventory.count('coal') === 4 || inventory.items() })
await arena({ stone_pickaxe: 1 })
command('fill 185 95 185 215 100 215 dirt')
await settled()
await check('finds ore that was put down in the same moment', async () => {
  command('setblock 203 101 200 coal_ore')
  await gather({ block: 'coal_ore', item: 'coal', count: 1 })
  return inventory.count('coal') === 1 || [world.block({ x: 203, y: 101, z: 200 }), inventory.items()]
})
await arena()
// A shaft of water with a lid: there is no air to be had, so it must not push against the lid for good.
command('fill 199 100 199 201 106 201 stone', 'fill 200 101 200 200 105 200 water')
await settled()
await check('lets go of the jump key under a lid', async () => {
  // An action, as a script that only waits looks after nothing.
  await player.look({ x: 201, y: 102, z: 200.5 })
  // By its air, not by the clock: a server that stands still takes none.
  await until(() => player.state().air < 150, 2000)
  const rose = await until(() => player.pos().y > 103.5, 100)
  const sank = await until(() => player.pos().y < 102.5, 140)
  return !!rose && !!sank || [!!rose, !!sank, player.pos().y, player.state().air]
})
await arena()
done()
