// Chests: what is in them, fetching and stashing; armor, and taking down a tower.
import { arena, check, command, done, error, settled } from './test/check.ts'
import { areas, chests, clear, dress, fetch, stash, survey } from './lib.ts'

for (const k in memory.get()) if (k.startsWith('chest ')) memory.set(k)

const marked = memory.get('areas')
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
  await until(() => inventory.count('bread') === 5, 200)
  const left = await stash('*', { keep: { iron_ingot: 10 } })
  const s = await survey()
  return !Object.keys(left).length && inventory.count('iron_ingot') === 10 && inventory.count('dirt') === 0 && s.dirt.chests.length === 1 && s.dirt.count === 84 && s.bread.count === 5 || [left, s]
})
await check('and what was put in and taken out since', async () => { const all: any[] = []; for (const { x, y, z } of await chests(12, { x: 200, y: 101, z: 200 })) all.push(await scripts.call('test/known', { x, y, z })); const n = (id: string) => all.reduce((n, c) => n + (c?.items[id] ?? 0), 0); return n('dirt') === 84 && n('iron_ingot') === 60 && n('bread') === 5 || all })

await check('and nobody touched the one outside', () => !memory.get('chest overworld 200 101 196') || memory.get('chest overworld 200 101 196'))
memory.set('areas', marked)

await arena({ iron_helmet: 1, diamond_helmet: 1, leather_boots: 1 })
await check('puts on the best armor', () => { const put = dress(); return put.join() === 'diamond_helmet,leather_boots' && inventory.worn().some((i) => i.slot === 39 && i.id === 'diamond_helmet') && inventory.items().every((i) => i.slot < 36 && i.id !== 'diamond_helmet') && inventory.count('iron_helmet') === 1 || put })

// With nothing to climb with but the tower itself. The second time it climbs where it had its own blocks the first time.
for (const [name, height, arm] of [['takes down a tower with an arm', 8, 4], ['and once more in the same place', 8, 4], ['takes down a tower with its top far out of reach', 12, 0]] as [string, number, number][]) {
  await arena({ iron_pickaxe: 1 })
  const top = 100 + height
  command(`fill 203 101 203 203 ${top} 203 cobblestone`)
  if (arm) command(`fill 204 ${top} 203 ${203 + arm} ${top} 203 cobblestone`)
  await settled()
  await check(name, async () => {
    const tower = () => world.find('cobblestone', { range: 11, limit: 99, near: { x: 204, y: 106, z: 203 } })
    const all = await tower()
    const left = await clear(all)
    return all.length === height + arm && left === 0 && !(await tower()).length || [all.length, left, player.state().block, await tower()]
  })
}
await arena()
done()
