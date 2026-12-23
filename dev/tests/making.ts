// Chests, crafting from the ground up, smelting.
import { arena, check, command, done, error } from './test/check.ts'
import { areas, chests, clear, dress, fetch, make, smelt, stash, survey } from './lib.ts'

const near = (block: string) => world.find(block, { range: 14 })
for (const k in memory.get()) if (k.startsWith('chest ')) memory.set(k)

await arena({ oak_log: 3, cobblestone: 8, raw_iron: 3, coal: 1 })
await check('a pickaxe out of logs, stone and raw iron', async () => await make('iron_pickaxe') && inventory.count('iron_pickaxe') === 1)
await check('the table and furnace are taken along', async () => !(await near('crafting_table')).length && !(await near('furnace')).length && inventory.count('crafting_table') === 1 && inventory.count('furnace') === 1 || inventory.items().map((i) => `${i.count} ${i.id}`))
await check('says what is missing', () => { const { missing } = inventory.plan({ piston: 2 }, { have: { cobblestone: 64, oak_planks: 6 } }); return missing.redstone === 2 && missing.raw_iron === 2 && Object.keys(missing).length === 2 || missing })
await check('and does not start then', async () => await make('piston', 2) === false)
await check('what the recipe book does not know is laid out by hand', async () => {
  command('recipe take @s *', 'clear @s', 'give @s oak_planks 32', 'give @s crafting_table')
  await until(() => inventory.count('oak_planks') === 32 && inventory.count('crafting_table') === 1)
  const did = await make('oak_door', 6) && await make('stick', 10)
  return did && inventory.count('oak_door') === 6 && inventory.count('stick') === 12 && inventory.count('oak_planks') === 14 || inventory.items().map((i) => `${i.count} ${i.id}`)
})
await check('nothing to craft it of', async () => { const e = await error(() => inventory.craft('diamond_block')); return e.startsWith('NoItem') || e })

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
memory.set('areas')
await arena()
await tick(12)
await check('opens no chest while no area is marked', async () => { const e = await error(() => chests(12)); return e.startsWith('NoArea') || e })
memory.set('areas', [{ name: 'test', use: 'storage', dimension: 'overworld', from: { x: 190, y: 100, z: 202 }, to: { x: 210, y: 104, z: 208 } }])
await until(() => areas('storage').length, 20)
// The last one stands outside of the area.
command('setblock 200 101 196 barrel', 'item replace block 200 101 196 container.0 with iron_ingot 64')
command('setblock 204 101 204 chest', 'setblock 196 101 204 chest[type=left]', 'setblock 197 101 204 chest[type=right]', 'setblock 200 101 206 barrel',
  'item replace block 204 101 204 container.0 with iron_ingot 40', 'item replace block 204 101 204 container.5 with stick 7', 'item replace block 197 101 204 container.3 with iron_ingot 30', 'item replace block 200 101 206 container.0 with dirt 64')
await tick(5)
await check('a double chest is one', async () => (await chests(12)).length === 3 || await chests(12))
await check('looks into all', async () => { const s = await survey(12); return s.iron_ingot.count === 70 && s.iron_ingot.chests.length === 2 && s.dirt.count === 64 || s })
await check('another script knows what is in them', async () => { const k = await scripts.call('test/known', { x: 204, y: 101, z: 204 }); return k?.items.iron_ingot === 40 && k.items.stick === 7 && k.used === 2 && k.size === 27 || k })
await check('fetches out of several', async () => { const m = await fetch({ iron_ingot: 50, stick: 9 }); return inventory.count('iron_ingot') === 50 && m.stick === 2 && Object.keys(m).length === 1 || m })
await check('stashes with their like, and keeps some', async () => {
  command('give @s dirt 20', 'give @s bread 5')
  await until(() => inventory.count('bread') === 5)
  const left = await stash('*', { keep: { iron_ingot: 10 } })
  const s = await survey()
  return !Object.keys(left).length && inventory.count('iron_ingot') === 10 && inventory.count('dirt') === 0 && s.dirt.chests.length === 1 && s.dirt.count === 84 && s.bread.count === 5 || [left, s]
})
await check('and what was put in and taken out since', async () => { const all: any[] = []; for (const { x, y, z } of await chests(12, { x: 200, y: 101, z: 200 })) all.push(await scripts.call('test/known', { x, y, z })); const n = (id: string) => all.reduce((n, c) => n + (c?.items[id] ?? 0), 0); return n('dirt') === 84 && n('iron_ingot') === 60 && n('bread') === 5 || all })

await check('and nobody touched the one outside', () => !memory.get('chest overworld 200 101 196') || memory.get('chest overworld 200 101 196'))
memory.set('areas', marked)

await arena({ iron_helmet: 1, diamond_helmet: 1, leather_boots: 1 })
await check('puts on the best armor', () => { const put = dress(); return put.join() === 'diamond_helmet,leather_boots' && inventory.items().some((i) => i.slot === 39 && i.id === 'diamond_helmet') && inventory.count('iron_helmet') === 1 || put })

await arena({ iron_pickaxe: 1 })
command('fill 203 101 203 203 108 203 cobblestone', 'fill 204 108 203 207 108 203 cobblestone')
await tick(5)
await check('takes down a tower with an arm', async () => {
  const tower = () => world.find('cobblestone', { range: 9, limit: 99, near: { x: 204, y: 104, z: 203 } })
  const all = await tower()
  const left = await clear(all)
  return all.length === 12 && left === 0 && !(await tower()).length || [all.length, left, player.state().block, await tower()]
})
await arena()
done()
