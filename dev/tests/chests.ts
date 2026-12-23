// @internals
// What was seen in chests, by scripts and by the player's own hand, asked for from the memory of the world.
import { arena, check, command, done, error, settled } from './test/check.ts'
import { chests, eachChest, open } from './lib.ts'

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

// ---------- the player's own hand ----------

const mc = java.type('net.minecraft.client.Minecraft').getInstance(), KeyMapping = java.type('net.minecraft.client.KeyMapping')
const entry = (x: number) => { const c = memory.get(`chest overworld ${x} 101 204`); return c && JSON.stringify({ ...c, seen: c.seen > 0 }) }
const forget = () => { for (const k in memory.get()) if (k.startsWith('chest ')) memory.set(k) }
/** Stands before a block, presses the use key as the player does, and closes what opens. */
async function byHand(x: number) {
  command(`tp @s ${x}.5 101 202.5 0 30`)
  await settled()
  await tick(5)
  const key = java.get(mc.options.keyUse, 'key')
  KeyMapping.click(key)
  KeyMapping.set(key, true)
  await tick(2)
  KeyMapping.set(key, false)
  if (!(await until(() => container.state(), 60))) throw new Error('nothing opened')
  await tick(5)
  mc.player.closeContainer()
  await tick(5)
}
command('setblock 203 101 204 air', 'setblock 203 101 204 chest[facing=north,type=left]', 'setblock 204 101 204 chest[facing=north,type=right]', 'setblock 207 101 204 ender_chest[facing=north]',
  'item replace block 203 101 204 container.2 with filled_map 1', 'item replace block 204 101 204 container.3 with filled_map 1',
  'item replace block 198 101 204 container.5 with shulker_box[custom_name="Tools",container=[{slot:0,item:{id:"egg",count:3}},{slot:1,item:{id:"dirt",count:12}}]]',
  'item replace block 198 101 204 container.6 with splash_potion[potion_contents={potion:"long_swiftness"}]')
await settled()
memory.set('areas', [area('one', 'storage', 197), area('two', 'storage', 202)])
await tick(12)
await eachChest(await chests(), () => true)
const script = [entry(198), entry(203)]
forget()
await check('what the player opens is noted as a script would', async () => { await byHand(198); return !!script[0] && entry(198) === script[0] || [entry(198), script[0]] })
await check('a double chest at the same half, whichever they open', async () => { await byHand(204); return !!script[1] && entry(203) === script[1] && !entry(204) || [entry(203), script[1], entry(204)] })
await check('not an ender chest', async () => { forget(); await byHand(207); return !Object.keys(memory.get()).some((k) => k.startsWith('chest ')) })
await check('nor one to keep out of', async () => { memory.set('areas', [area('two', 'keep out', 204)]); await byHand(203); return !entry(203) || entry(203) })
await check('nor what a script opens, which notes for itself', async () => {
  memory.set('areas', [area('one', 'storage', 197)])
  await tick(12)
  await open({ x: 198, y: 101, z: 204 })
  await tick(5)
  container.close()
  await tick(5)
  return !entry(198) || entry(198)
})

await check('a memory that is full of other things does not end the game', async () => {
  forget()
  let n = 0
  for (let size = 250000; size >= 1; size = Math.floor(size / 2)) try { memory.set(`filler ${n++}`, 'x'.repeat(size)) } catch (e) { if (e.name !== 'Full') throw e }
  const full = await error(() => memory.set('filler more', 'x'.repeat(100)))
  await byHand(198)
  const none = entry(198)
  for (const k in memory.get()) if (k.startsWith('filler ')) memory.set(k)
  await byHand(198)
  return full.startsWith('Full') && !none && !!entry(198) || [full, none, entry(198)]
})

forget()
memory.set('areas')
for (const k in before) memory.set(k, before[k])
command('setblock 198 101 204 air', 'setblock 203 101 204 air', 'setblock 204 101 204 air', 'setblock 207 101 204 air', 'kill @e[type=item]')
done()
