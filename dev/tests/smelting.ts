// Smelting in several furnaces, and when somebody else takes from one.
import { arena, check, command, done } from './test/check.ts'
import { smelt } from './lib.ts'

await arena({ sand: 40, coal: 5 })
command('setblock 203 101 200 furnace', 'setblock 203 101 202 furnace', 'setblock 203 101 204 furnace')
await tick(5)
await check('smelts in several furnaces', async () => { const n = await smelt('sand', 40); return n === 40 && inventory.count('glass') === 40 || [n, inventory.count('glass')] })

await arena({ sand: 8, coal: 1 })
command('setblock 203 101 200 furnace')
await until(() => world.is({ x: 203, y: 101, z: 200 }, 'furnace'), 40)
await check('ends when some of it is gone from the furnace', async () => {
  const began = ticks(), smelted = smelt('sand', 8).catch((e) => `${e.name}: ${e.message}`)
  // Somebody else takes the first piece, while the script may still think it is there.
  const there = await until(() => container.state()?.items.some((i) => i.slot === 2), 2400)
  command('item replace block 203 101 200 container.2 with air')
  const n = await Promise.race([smelted, tick(6000).then(() => 'does not end')])
  return !!there && typeof n === 'number' && n >= 6 && n < 8 && n === inventory.count('glass') || [n, inventory.count('glass'), !!there, ticks() - began]
})

const marked = memory.get('areas')
memory.set('areas', [{ name: 'friend', use: 'keep out', dimension: 'overworld', from: { x: 202, y: 100, z: 199 }, to: { x: 204, y: 103, z: 201 } }])
await arena({ sand: 8, coal: 1 })
command('setblock 203 101 200 furnace', 'item replace block 203 101 200 container.1 with coal 5', 'setblock 203 101 205 furnace')
await until(() => world.is({ x: 203, y: 101, z: 205 }, 'furnace'), 40)
await check('smelts in no furnace it should keep out of', async () => {
  const n = await smelt('sand', 8), at = { x: 203, y: 101, z: 200 }
  await player.goTo(at, { see: true })
  await player.interact(at, { menu: true })
  const left = container.state()!.items.map((i) => `${i.slot} ${i.count} ${i.id}`).join()
  container.close()
  return n === 8 && inventory.count('glass') === 8 && left === '1 5 coal' || [n, left]
})
memory.set('areas', marked)
await arena()
done()
