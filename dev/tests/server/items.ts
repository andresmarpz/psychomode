// On a server far away: whatever is placed, crafted, smelted or moved between chests, nothing gets lost or appears.
import { arena, check, command, done, settled } from './test/check.ts'
import { fetch, make, smelt, stash } from './lib.ts'

store.set('chests')
const total = async (chest: Pos | null, id: string) => {
  let n = inventory.count(id)
  if (chest) {
    await player.interact(chest, { menu: true })
    // Until what the server says has come.
    await tick(30)
    n += container.state()!.items.filter((i) => i.id === id && i.slot < container.state()!.size).reduce((sum, i) => sum + i.count, 0)
    container.close()
    await tick(5)
  }
  return n
}
const A = { x: 203, y: 101, z: 202 }, B = { x: 197, y: 101, z: 202 }
await arena({ cobblestone: 64, dirt: 40 })
command('setblock 203 101 202 chest', 'setblock 197 101 202 barrel', 'item replace block 203 101 202 container.0 with iron_ingot 64', 'item replace block 203 101 202 container.9 with iron_ingot 37')
const marked = memory.get('areas')
memory.set('areas', [{ name: 'test', use: 'storage', dimension: 'overworld', from: { x: 195, y: 100, z: 201 }, to: { x: 205, y: 104, z: 203 } }])
await settled()
await check('moves things from chest to chest, and all of it arrives', async () => {
  const went: string[] = []
  for (let i = 0; i < 4; i++) {
    const [from, to] = i % 2 ? [B, A] : [A, B]
    await player.interact(from, { menu: true })
    await container.take('iron_ingot')
    container.close()
    await player.interact(to, { menu: true })
    await container.put('iron_ingot')
    container.close()
    await settled()
    went.push(`${await total(from, 'iron_ingot')} left, ${await total(to, 'iron_ingot')} there`)
  }
  return went.every((w) => w === '0 left, 101 there') || went
})
await check('fetches and stashes', async () => {
  const missing = await fetch({ iron_ingot: 50 })
  const got = inventory.count('iron_ingot')
  const left = await stash('*', { keep: { iron_ingot: 10 } })
  await settled()
  const all = await total(A, 'iron_ingot') + await total(B, 'iron_ingot') - inventory.count('iron_ingot')
  return got === 50 && inventory.count('iron_ingot') === 10 && all === 101 && !Object.keys(left).length && !Object.keys(missing).length || [missing, got, left, inventory.count('iron_ingot'), all]
})
memory.set('areas', marked)
await arena({ cobblestone: 40 })
await check('places blocks, and as many are gone as stand there', async () => {
  // Two rows: build does not walk, and from the ground nobody sees the top of the second one, to put a third on it.
  const want = [...Array(12)].map((_, i) => ({ x: 198 + i % 6, y: 101 + Math.floor(i / 6), z: 203, state: 'cobblestone' }))
  const r = await player.build(want, { patience: 10 })
  await settled()
  await tick(20)
  const stand = want.filter((b) => world.is(b, 'cobblestone')).length
  return r.left === 0 && stand === 12 && inventory.count('cobblestone') === 28 || [r, stand, inventory.count('cobblestone')]
})
await arena({ oak_log: 3, cobblestone: 8, raw_iron: 3, coal: 1 })
await check('makes a pickaxe out of logs, stone and raw iron', async () => await make('iron_pickaxe') && (await settled(), await tick(20), inventory.count('iron_pickaxe') === 1) && inventory.count('iron_ingot') === 0 && inventory.count('furnace') === 1 && inventory.count('crafting_table') === 1 || [inventory.items().map((i) => `${i.count} ${i.id}`), world.entities({ type: 'item', range: 30 }), [...Array(11 * 3 * 11)].map((_, i) => ({ x: 195 + i % 11, y: 101 + Math.floor(i / 121), z: 195 + Math.floor(i / 11) % 11 })).filter((p) => !world.is(p, 'air')).map((p) => `${world.block(p)} at ${p.x} ${p.y} ${p.z}`)])
await arena({ sand: 20, coal: 3 })
command('setblock 203 101 200 furnace', 'setblock 203 101 202 furnace')
await settled()
await check('smelts in two furnaces', async () => { const n = await smelt('sand', 20); await settled(); return n === 20 && inventory.count('glass') === 20 && inventory.count('sand') === 0 || [n, inventory.items().map((i) => `${i.count} ${i.id}`)] })
for (const stall of [0, 3500]) {
  await arena({ sand: 40, coal: 5 })
  command('setblock 203 101 200 furnace', 'setblock 203 101 202 furnace', 'setblock 203 101 204 furnace')
  await settled()
  await check(`smelts in three furnaces${stall ? ', with the line dead for a while in the middle' : ''}`, async () => {
    const from = ticks()
    if (stall) tick(700).then(() => psychomodeDev.hold(stall))
    // 16 in the fullest take 3200 ticks.
    const n = await Promise.race([smelt('sand', 40), tick(5000).then(() => 'hangs')])
    await settled()
    console.log(`${n} after ${ticks() - from} ticks`)
    return n === 40 && inventory.count('glass') === 40 && inventory.count('sand') === 0 || [n, inventory.items().map((i) => `${i.count} ${i.id}`), container.state()]
  })
}
await check('nothing lies on the ground', () => !world.entities({ type: 'item', range: 30 }).length || world.entities({ type: 'item', range: 30 }))
await arena()
done()
