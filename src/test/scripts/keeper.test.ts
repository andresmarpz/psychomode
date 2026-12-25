import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claim, parseWishes, type Asked } from '../../main/resources/psychomode/scripts/wishes.ts'
import { Game, dice, stackSize } from './game.ts'

const OPTIONS = { wishes: '', order: '', fields: true, furnaces: true, smelt: '', gather: true, look: 10, once: true, go: 'yes', guard: false }
const area = (name: string, use: string, from: number[], to: number[]) => ({ name, use, dimension: 'overworld', from: { x: from[0], y: from[1], z: from[2] }, to: { x: to[0], y: to[1], z: to[2] } })
/** A pantry and a store with chests in a row, two furnaces, a table, a quarry and a field of wheat. */
function base(chests: Record<string, number>[]) {
  const g = new Game()
  g.fill({ x: -5, y: 0, z: -5 }, { x: 60, y: 0, z: 40 }, 'oak_planks')
  chests.forEach((items, i) => g.box(i * 2, 1, 0, 'chest[type=single]', items))
  g.box(0, 1, 9, 'chest[type=single]')
  g.box(14, 1, 6, 'furnace'); g.box(14, 1, 7, 'furnace')
  g.set(14, 1, 3, 'crafting_table')
  g.fill({ x: 30, y: 1, z: 0 }, { x: 36, y: 3, z: 6 }, 'stone')
  for (const x of [45, 48, 51]) g.fill({ x, y: 1, z: 5 }, { x, y: 5, z: 5 }, 'oak_log')
  g.fill({ x: 0, y: 0, z: 20 }, { x: 7, y: 0, z: 25 }, 'farmland')
  g.memory.areas = [area('store', 'storage', [-1, 0, -1], [15, 4, 8]), area('pantry', 'storage', [0, 1, 9], [0, 1, 9]), area('quarry', 'gather', [28, 0, -2], [55, 8, 12]), area('field', 'farm', [0, 1, 20], [7, 1, 25])]
  g.me = { x: 6.5, y: 1, z: 4.5 }
  g.give('iron_axe', 1); g.give('bread', 12)
  return g
}
const at = (g: Game, x: number, z: number) => { const out: Record<string, number> = {}; for (const s of g.boxes.get(`${x} 1 ${z}`)!.slots) if (s) out[s.id] = (out[s.id] ?? 0) + s.count; return out }
const tail = (g: Game) => g.log.slice(-50).join('\n')
const own = (g: Game) => assert.deepEqual([g.count('iron_axe'), g.count('bread'), g.inventory.filter(Boolean).length], [1, 12, 2], tail(g))

test('reads wishes, and says what one lacks', () => {
  assert.deepEqual(parseWishes('2 stacks of cooked food: pantry; 100 arrow: 1 2 3'), [{ what: 'cooked food', where: 'pantry', amount: 2, stacks: true }, { what: 'arrow', where: '1 2 3', amount: 100, stacks: false }])
  assert.throws(() => parseWishes('torch: pantry'), /how many/)
  assert.throws(() => parseWishes('rest: pantry'), /how many/)
})

test('claims lose nothing, fit, and stay as they are once they are met', () => {
  const items = ['torch', 'bread', 'coal', 'egg', 'iron_ingot', 'iron_pickaxe']
  for (let seed = 1; seed <= 500; seed++) {
    const d = dice(seed), some = (n: number) => Math.floor(d() * n), stack = (id: string) => stackSize(id)
    const pile = (n: number) => { const c: Record<string, number> = {}; for (let i = 0; i < n; i++) { const id = items[some(items.length)]; c[id] = (c[id] ?? 0) + 1 + some(stack(id)) } return c }
    const used = (c: Record<string, number>) => Object.keys(c).reduce((n, k) => n + Math.ceil(c[k] / stack(k)), 0)
    const spots = Array.from({ length: 1 + some(5) }, (_, i) => ({ key: `${i}`, x: i, y: 0, z: 0, size: 9, items: pile(some(7)) })), loose = pile(some(4))
    const wishes: Asked[] = Array.from({ length: 1 + some(4) }, () => { const id = items[some(items.length)]; return { test: (k: string) => k === id || id === 'bread' && k === 'coal', spots: [`${some(spots.length)}`], amount: 1 + some(3), stacks: d() < 0.7 } })
    const c = claim(spots, loose, wishes, stack), sum = (all: Record<string, number>[]) => { const out: Record<string, number> = {}; for (const a of all) for (const k in a) out[k] = (out[k] ?? 0) + a[k]; return Object.fromEntries(Object.entries(out).filter(([, n]) => n).sort()) }
    assert.deepEqual(sum([...Object.values(c.target), c.over]), sum([loose, ...spots.map((s) => s.items)]), `seed ${seed}`)
    for (const s of spots) assert.ok(used(c.target[s.key]) <= Math.max(9, used(s.items)), `seed ${seed}: ${JSON.stringify(c.target[s.key])}`)
    const again = claim(spots.map((s) => ({ ...s, items: c.target[s.key] })), {}, wishes, stack)
    assert.deepEqual(sum(Object.values(again.target)), sum(Object.values(c.target)))
    for (const s of spots) assert.deepEqual(sum([again.target[s.key]]), sum([c.target[s.key]]), `seed ${seed} is not content with its own result`)
  }
})

test('fills wishes by bringing, crafting and cooking, and leaves the other things where they are', async () => {
  const g = base([{ oak_log: 40, dirt: 30 }, { coal: 40, raw_iron: 80 }, { beef: 50, porkchop: 90, torch: 20 }, { stone: 64 }, {}])
  await g.run('keeper.ts', { ...OPTIONS, wishes: '2 stacks cooked food: pantry; 1 stack torches: 8 1 0; 1 stack iron: 6 1 0' })
  const p = at(g, 0, 9), cooked = (p.cooked_beef ?? 0) + (p.cooked_porkchop ?? 0) + (p.bread ?? 0)
  assert.ok(cooked >= 128, `${JSON.stringify(p)}\n${tail(g)}`)
  assert.ok(at(g, 8, 0).torch >= 64 && at(g, 6, 0).iron_ingot >= 64, tail(g))
  assert.equal(at(g, 0, 0).dirt, 30)
  assert.equal(at(g, 6, 0).stone, 64)
  own(g)
  const { opened } = g
  await g.run('keeper.ts', { ...OPTIONS, furnaces: false, wishes: '2 stacks cooked food: pantry; 1 stack torches: 8 1 0; 1 stack iron: 6 1 0' })
  assert.equal(g.opened, opened, `there is nothing left to do\n${tail(g)}`)
})

test('says what it lacks, and does the rest', async () => {
  const g = base([{ torch: 10 }, {}])
  g.memory.areas = g.memory.areas.filter((a: any) => a.use !== 'gather')
  await g.run('keeper.ts', { ...OPTIONS, wishes: '64 torches: 2 1 0; 5 diamond: pantry; 10 torches: pantry' })
  assert.equal(at(g, 2, 0).torch, 10, tail(g))
  assert.match(g.memory['job keeper'].note, /lacks 54 torches for 2 1 0; bring .*coal.*lacks 5 diamond for pantry/, tail(g))
  own(g)
})

test('takes new wishes at any moment, and loses nothing on the way', async () => {
  for (const after of [30, 90, 200, 350, 600, 1000]) {
    const g = base([{ oak_log: 40, dirt: 30 }, { coal: 40, raw_iron: 80 }, { torch: 20 }, {}, {}])
    const iron = 80
    g.order = { when: () => g.time > after, to: { wishes: '10 torches: 6 1 0; 1 stack iron: 8 1 0' } }
    await g.run('keeper.ts', { ...OPTIONS, wishes: '2 stacks torches: 6 1 0' })
    if (g.order) continue
    assert.ok(at(g, 6, 0).torch >= 10 && at(g, 8, 0).iron_ingot >= 64, `after ${after}\n${tail(g)}`)
    assert.equal((g.all().raw_iron ?? 0) + (g.all().iron_ingot ?? 0), iron)
    assert.equal(g.memory['job keeper'].args.wishes, '10 torches: 6 1 0; 1 stack iron: 8 1 0')
    own(g)
  }
})

test('goes on as before when a new wish makes no sense', async () => {
  const g = base([{ torch: 40 }, {}, {}, {}, {}])
  g.order = { when: () => g.time > 40, to: { wishes: 'torches: 6 1 0' } }
  await g.run('keeper.ts', { ...OPTIONS, wishes: '10 torches: 6 1 0' })
  assert.equal(g.order, null, 'the order never came')
  assert.ok(at(g, 6, 0).torch >= 10, tail(g))
  assert.equal(g.memory['job keeper'].args.wishes, '10 torches: 6 1 0')
  assert.match(g.told.join(), /wishes from before.*how many/)
  own(g)
})

test('harvests and plants the same again, bare places too', async () => {
  const g = base([{ wheat_seeds: 20 }, {}, {}])
  g.fill({ x: 0, y: 1, z: 20 }, { x: 7, y: 1, z: 22 }, 'wheat[age=7]'); g.fill({ x: 0, y: 1, z: 23 }, { x: 5, y: 1, z: 25 }, 'carrots[age=7]')
  g.give('carrot', 5)
  await g.run('keeper.ts', { ...OPTIONS })
  for (let x = 0; x < 8; x++) for (let z = 20; z < 26; z++) assert.equal(g.at({ x, y: 1, z }), z < 23 ? 'wheat[age=0]' : 'carrots[age=0]', `${x} ${z}\n${tail(g)}`)
  assert.equal(g.stored().wheat, 24, tail(g))
  assert.equal(g.stored().carrot, 18 * 3 - 24, tail(g))
  assert.equal(g.count('carrot'), 5, 'its own are not planted')
})

test('empties furnaces that others filled, and fills them', async () => {
  const g = base([{ raw_iron: 50, coal: 10 }, {}, {}])
  g.boxes.get('14 1 6')!.slots[2] = { id: 'glass', count: 12 }
  await g.run('keeper.ts', { ...OPTIONS, smelt: 'raw iron' })
  const s = g.stored()
  assert.deepEqual([s.glass, s.iron_ingot, s.raw_iron], [12, 48, 2], tail(g))
  own(g)
})

test('wishes and an order do not pull against each other', async () => {
  const g = base([{ torch: 200, dirt: 64, raw_iron: 10 }, { bread: 30, gravel: 70 }, { torch: 5 }, {}, {}, {}])
  const before = g.all(), how = { ...OPTIONS, furnaces: false, wishes: '1 stack torches: 6 1 0; 20 bread: 8 1 0', order: 'tools: 0 1 0; ores: 2 1 0; rest: 4 1 0, 10 1 0' }
  await g.run('keeper.ts', how)
  assert.equal(at(g, 6, 0).torch, 64, tail(g)); assert.equal(at(g, 8, 0).bread, 20, tail(g)); assert.equal(at(g, 0, 0).torch, 141, tail(g)); assert.equal(at(g, 2, 0).raw_iron, 10, tail(g))
  assert.deepEqual(g.all(), before)
  const { opened } = g
  await g.run('keeper.ts', how)
  assert.equal(g.opened, opened, tail(g))
})

test('rests, wakes when something is ripe or taken out, and leaves alone what the player picks up', async () => {
  const g = base([{ torch: 64, coal: 64, stick: 64 }, {}])
  g.fill({ x: 0, y: 1, z: 20 }, { x: 7, y: 1, z: 25 }, 'wheat[age=0]')
  const how = { ...OPTIONS, once: false, look: 2, wishes: '1 stack torches: 2 1 0' }
  assert.equal(await g.run('keeper.ts', how, 2500), false)
  assert.equal(at(g, 2, 0).torch, 64, tail(g))
  g.grow()
  g.boxes.get('2 1 0')!.slots[0] = null
  g.give('emerald', 7)
  assert.equal(await g.run('keeper.ts', how, 9000), false)
  assert.equal(at(g, 2, 0).torch, 64, tail(g))
  assert.equal(g.stored().wheat, 48, tail(g))
  assert.equal(g.count('emerald'), 7, tail(g))
  assert.match(g.status, /All is well/, tail(g))
})

test('leaves alone what the player had before it began, also when that shows only at the first chest', async () => {
  const g = base([{ torch: 64 }, {}])
  g.unseen = { emerald: 3 }
  await g.run('keeper.ts', { ...OPTIONS, wishes: '1 stack torches: 2 1 0' })
  assert.equal(at(g, 2, 0).torch, 64, tail(g))
  assert.deepEqual([g.count('emerald'), g.stored().emerald], [3, undefined], tail(g))
})

test('leaves alone what the player got while it rested, also when that shows only at the next chest', async () => {
  const g = base([{ torch: 64, coal: 64, stick: 64 }, {}]), how = { ...OPTIONS, once: false, look: 2, wishes: '1 stack torches: 2 1 0' }
  let rested = ''
  // While it rests, so not at a start, when it counts anew; the order wakes it.
  g.order = { when: () => { if (g.time < 1500) return false; rested = g.status; g.boxes.get('2 1 0')!.slots[0] = null; g.unseen = { emerald: 3 }; return true }, to: {} }
  assert.equal(await g.run('keeper.ts', how, 9000), false)
  assert.match(rested, /All is well; looks/, tail(g))
  assert.equal(at(g, 2, 0).torch, 64, tail(g))
  assert.deepEqual([g.count('emerald'), g.stored().emerald], [3, undefined], tail(g))
})

test("one reading that lacks the player's carrots does not make them its own", async () => {
  const g = base([{ torch: 64 }, {}])
  g.give('carrot', 5)
  g.flicker = { id: 'carrot', when: () => g.opened >= 1 }
  await g.run('keeper.ts', { ...OPTIONS, wishes: '1 stack torches: 2 1 0' })
  assert.equal(g.flicker, null, 'the reading was made')
  assert.deepEqual([g.count('carrot'), g.stored().carrot], [5, undefined], tail(g))
})

test('gets there however often it is stopped, and whoever dies', async () => {
  for (let seed = 1; seed <= +(process.env.SEEDS ?? 40); seed++) {
    const d = dice(seed), some = (n: number) => Math.floor(d() * n)
    const g = base([{ oak_log: 30 + some(40), dirt: some(60) }, { coal: 30 + some(30), raw_iron: 64 + some(30) }, { beef: 64 + some(60), torch: some(60) }, { wheat_seeds: 48 }, {}, {}])
    g.fill({ x: 0, y: 1, z: 20 }, { x: 7, y: 1, z: 25 }, 'wheat[age=7]')
    const how = { ...OPTIONS, wishes: '1 stack cooked beef: pantry; 100 torches: 8 1 0; 1 stack iron: 10 1 0', order: d() < 0.5 ? 'wood: 0 1 0; rest: 2 1 0, 4 1 0, 6 1 0' : '' }
    let cuts = 0, deaths = 0
    if (d() < 0.4) g.dies = 40 + some(2500)
    while (!(await g.run('keeper.ts', how, cuts < 10 ? 50 + some(1500) : Infinity))) { cuts++; if (g.dies === Infinity && deaths < 2 && some(5) === 0) { deaths++; g.dies = g.time + some(900) } }
    const what = `seed ${seed}, ${cuts} cuts\n${JSON.stringify(g.drops)}\n${tail(g)}`
    assert.ok(at(g, 0, 9).cooked_beef >= 64 && at(g, 8, 0).torch >= 100 && at(g, 10, 0).iron_ingot >= 64, `${JSON.stringify([at(g, 0, 9), at(g, 8, 0), at(g, 10, 0)])} ${what}`)
    assert.equal(g.all().cooked_beef, 64, what); assert.ok(g.all().iron_ingot === 64 && g.all().torch < 104, what)
    for (let x = 0; x < 8; x++) for (let z = 20; z < 26; z++) assert.equal(g.at({ x, y: 1, z }), 'wheat[age=0]', what)
    assert.equal(g.all().wheat, 48, what)
    // Also what fell just before it was stopped.
    assert.deepEqual(g.drops.filter((d) => d.z >= 18), [], what)
    assert.deepEqual([g.count('iron_axe'), g.count('bread'), g.inventory.filter(Boolean).length], [1, 12, 2], what)
  }
})
test('does not take what the player carries for what should be in the chests', async () => {
  const g = base([{ beef: 40, coal: 10 }, {}, {}, {}, {}])
  g.give('cooked_beef', 16)
  await g.run('keeper.ts', { ...OPTIONS, wishes: '32 cooked food: 6 1 0' })
  assert.deepEqual([at(g, 6, 0).cooked_beef, g.count('cooked_beef')], [32, 16], tail(g))
})

test('counts of a storage area far away only chests that it may open', async () => {
  const g = base([{ coal: 5 }]), c = (x: number, block: string) => ({ x, y: 1, z: 0, block, size: 27, used: 1, items: { coal: 9 }, seen: 1 })
  g.away = true
  g.memory.areas.push(area('friend', 'keep out', [4, 1, 0], [4, 1, 0]))
  for (const x of [2, 4, 6]) g.memory[`chest overworld ${x} 1 0`] = c(x, x === 6 ? 'shulker_box' : 'chest')
  await g.run('find.ts', { item: 'coal', look: false })
  assert.match(g.status, /in 1 chests/, tail(g))
})

test('picks up what was left lying in the field, and nothing else', async () => {
  const g = base([{}, {}])
  g.fill({ x: 0, y: 1, z: 20 }, { x: 7, y: 1, z: 25 }, 'wheat[age=2]')
  g.drops.push({ x: 7, y: 1, z: 25, id: 9001, item: { id: 'wheat', count: 3 } }, { x: 1, y: 1, z: 20, id: 9002, item: { id: 'emerald', count: 1 } })
  await g.run('keeper.ts', { ...OPTIONS, wishes: '' })
  assert.equal(g.stored().wheat, 3, tail(g))
  assert.ok(g.drops.every((d) => d.item.id === 'emerald'), tail(g))
})

test('puts no fuel in for raw iron that is somebody\'s', async () => {
  const g = base([{ raw_iron: 8, coal: 4 }])
  g.stays = 'raw_iron'
  g.named('raw_iron', 8)
  await g.run('keeper.ts', { ...OPTIONS, smelt: 'raw iron', fields: false, gather: false }, 6000)
  const burnt = [...g.boxes.values()].filter((b) => b.type === 'furnace').map((b) => b.slots[1])
  assert.deepEqual([burnt, g.count('raw_iron')], [[null, null], 8], tail(g))
})
