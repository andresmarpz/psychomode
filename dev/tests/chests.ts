// What was seen in chests, asked for from the memory of the world.
import { arena, check, command, done, error, settled } from './test/check.ts'
import { chests, eachChest } from './lib.ts'

await arena()
const before = Object.fromEntries(Object.entries(memory.get()).filter(([k]) => k.startsWith('chest ') || k === 'areas'))
for (const k in before) memory.set(k)
const area = (name: string, use: string, x: number) => ({ name, use, dimension: 'overworld', from: { x, y: 100, z: 203 }, to: { x: x + 2, y: 103, z: 205 } })
command('setblock 198 101 204 chest', 'item replace block 198 101 204 container.0 with oak_log 5', 'item replace block 198 101 204 container.1 with iron_pickaxe[enchantments={efficiency:2}]',
  'setblock 203 101 204 barrel', 'item replace block 203 101 204 container.4 with birch_log 7')
await settled()
memory.set('areas', [area('one', 'storage', 197), area('two', 'storage', 202)])
// The areas are read again only after a moment.
await tick(12)
const xs = (item?: string | string[]) => memory.chests({ item }).map((c) => c.x).sort()

await check('a script looks into two', async () => { const all = await chests(); await eachChest(all, () => true); return all.length === 2 || all })
await check('another way to ask gives both, with when and where', () => {
  const all = memory.chests()
  return all.length === 2 && all.every((c) => c.dimension === 'overworld' && Math.abs(Date.now() / 1000 - c.seen) < 60) || all
})
await check('by an id', () => `${xs('oak_log')}` === '198' && memory.chests({ item: 'oak_log' })[0].items.oak_log === 5 || xs('oak_log'))
await check('by a pattern, a tag and a list', () => `${xs('*_log')}` === '198,203' && `${xs('#logs')}` === '198,203' && `${xs(['birch_log', 'dirt'])}` === '203' || [xs('*_log'), xs('#logs'), xs(['birch_log', 'dirt'])])
await check('something enchanted by its id', () => `${xs('iron_pickaxe')}` === '198' || memory.chests())
await check('what nobody has', () => memory.chests({ item: 'diamond' }).length === 0)
await check('not one that is now to keep out of', () => { memory.set('areas', [area('one', 'storage', 197), area('two', 'keep out', 202)]); return `${xs()}` === '198' || xs() })
await check('a wrong option says so', async () => { const e = await error(() => memory.chests({ items: 'dirt' } as any)); return e.includes('no option "items"') || e })

for (const k in memory.get()) if (k.startsWith('chest ')) memory.set(k)
memory.set('areas')
for (const k in before) memory.set(k, before[k])
command('setblock 198 101 204 air', 'setblock 203 101 204 air', 'kill @e[type=item]')
done()
