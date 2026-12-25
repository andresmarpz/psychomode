import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game, dice } from './game.ts'

const OPTIONS = { file: '', at: '', rotation: '0', items: '', into: '', craft: true, smelt: true, furnaces: 6, gather: true, look: 30, go: 'yes', guard: false }
const area = (name: string, use: string, from: number[], to: number[]) => ({ name, use, dimension: 'overworld', from: { x: from[0], y: from[1], z: from[2] }, to: { x: to[0], y: to[1], z: to[2] } })

/** A room with chests, two furnaces and a table, and a quarry with sand, stone and trees. */
function base(chests: Record<string, number>[], extra: { table?: boolean } = {}) {
  const g = new Game()
  g.fill({ x: -5, y: 0, z: -5 }, { x: 60, y: 0, z: 30 }, 'oak_planks')
  chests.forEach((items, i) => g.box(i * 2, 1, 0, 'chest[type=single]', items))
  g.box(14, 1, 6, 'furnace'); g.box(14, 1, 7, 'furnace')
  if (extra.table !== false) g.set(14, 1, 3, 'crafting_table')
  g.fill({ x: 30, y: 1, z: 0 }, { x: 40, y: 3, z: 8 }, 'stone')
  g.fill({ x: 30, y: 0, z: 12 }, { x: 40, y: 0, z: 20 }, 'sand')
  for (const x of [45, 48, 51]) g.fill({ x, y: 1, z: 5 }, { x, y: 5, z: 5 }, 'oak_log')
  g.memory.areas = [area('store', 'storage', [-1, 0, -1], [15, 4, 10]), area('quarry', 'gather', [28, 0, -2], [55, 8, 22])]
  g.me = { x: 6.5, y: 1, z: 5.5 }
  g.give('iron_axe', 1); g.give('bread', 12); g.give('emerald', 5); g.give('torch', 4)
  return g
}
const tail = (g: Game) => g.log.slice(-40).join('\n')
/** The player's own things are still there, nothing lies around, and nothing temporary stands. */
function clean(g: Game) {
  assert.equal(g.count('iron_axe'), 1, tail(g)); assert.equal(g.count('bread'), 12, tail(g)); assert.equal(g.count('emerald'), 5, tail(g)); assert.equal(g.count('torch'), 4, tail(g))
  assert.equal(g.inventory.filter(Boolean).length, 4, `carries ${JSON.stringify(g.inventory.filter(Boolean))}\n${tail(g)}`)
  // A block that breaks as the script is stopped is left in the quarry.
  assert.deepEqual(g.drops.filter((d) => d.x < 20), [], tail(g))
  assert.equal([...g.boxes.values()].filter((b) => b.type === 'furnace').length, 2, tail(g))
  assert.ok([...g.boxes.values()].every((b) => b.type !== 'furnace' || !b.slots[0] && !b.slots[2]), tail(g))
}

test('gets a mixed list, and leaves the place as it was', async () => {
  const g = base([{ oak_log: 40, birch_log: 20, cobblestone: 128 }, { raw_iron: 45, coal: 12, redstone: 30 }, { iron_ingot: 7, string: 20, stick: 3, stone: 20 }, { white_wool: 30, stone_pickaxe: 1 }, {}, {}])
  await g.run('materials.ts', { ...OPTIONS, items: '4 hopper, 40 glass, 30 oak_stairs, 64 smooth_stone, 10 lantern, 3 white_bed, 2 observer' })
  const s = g.stored()
  for (const [id, n] of Object.entries({ hopper: 4, glass: 40, oak_stairs: 30, smooth_stone: 64, lantern: 10, white_bed: 3 })) assert.ok(s[id] >= n, `${s[id]} ${id}\n${tail(g)}`)
  assert.equal(s.observer, undefined)
  assert.ok(g.log.some((l) => /Bring this for the rest: 2 quartz/.test(l)), tail(g))
  clean(g)
  if (process.env.SHOW) console.log(g.log.join('\n'), '\n', g.time, 'ticks', Math.round(g.walked), 'blocks', g.opened, 'opened')
})

test('gives nothing up when the server lags while it crafts', async () => {
  for (const why of ['Refused', 'Timeout']) {
    const g = base([{ oak_log: 40, cobblestone: 64 }, { raw_iron: 20, coal: 12 }, {}])
    g.late = 3
    g.lateness = why
    await g.run('materials.ts', { ...OPTIONS, items: '12 oak_stairs, 4 lantern' })
    const s = g.stored()
    assert.ok(s.oak_stairs >= 12 && s.lantern >= 4, tail(g))
    clean(g)
  }
})

test('ends when nothing can be crafted at all', async () => {
  const g = base([{ oak_log: 40 }, {}])
  g.late = Infinity
  await g.run('materials.ts', { ...OPTIONS, items: '12 oak_stairs' })
  assert.equal(g.stored().oak_stairs, undefined)
  clean(g)
})

test('leaves a marked stack where it is, and takes the plain one beside it', async () => {
  for (const plain of [true, false]) {
    const g = base([{ coal: 12, ...(plain && { oak_planks: 32, raw_iron: 8 }) }, {}, {}])
    const chest = g.boxes.get('0 1 0')!
    chest.slots[10] = { id: 'oak_planks', count: 40, kept: 'marked' }
    chest.slots[11] = { id: 'raw_iron', count: 40, kept: 'marked' }
    await g.run('materials.ts', { ...OPTIONS, items: '8 oak_stairs, 8 iron_ingot' })
    assert.deepEqual(chest.slots.filter((s) => s?.kept).map((s) => `${s!.count} ${s!.id}`).sort(), ['40 oak_planks', '40 raw_iron'], tail(g))
    const s = g.stored()
    // The planks can be had from the trees; the iron only from the plain stack, and else it says so.
    assert.ok(s.oak_stairs >= 8, tail(g))
    if (plain) assert.ok(s.iron_ingot >= 8, tail(g))
    else assert.ok(g.log.some((l) => /Bring this for the rest: 8 iron ingot/.test(l)), tail(g))
    clean(g)
  }
})

test('without a table, a pickaxe or coal it makes them', async () => {
  const g = base([{ oak_log: 30, raw_iron: 20 }, {}, {}], { table: false })
  await g.run('materials.ts', { ...OPTIONS, items: '3 hopper, 100 stone' })
  const s = g.stored()
  assert.ok(s.hopper >= 3 && s.stone >= 100, `${JSON.stringify(s)}\n${tail(g)}`)
  clean(g)
  assert.ok(![...g.blocks.values()].includes('crafting_table'), 'the table is taken along again')
})

test('makes new tools when they are worn out', async () => {
  const g = base([{ oak_log: 20, wooden_pickaxe: 1 }, {}, {}])
  await g.run('materials.ts', { ...OPTIONS, items: '250 cobblestone' })
  assert.ok(g.stored().cobblestone >= 250, `${JSON.stringify(g.stored())}\n${tail(g)}`)
  clean(g)
})

test('brings it all to one storage area', async () => {
  const g = base([{ stone: 300, glass: 10 }, { glass: 100, dirt: 64 }, {}])
  g.box(0, 1, 9, 'barrel'); g.box(2, 1, 9, 'barrel')
  g.memory.areas.push(area('site', 'storage', [0, 1, 9], [2, 1, 9]))
  await g.run('materials.ts', { ...OPTIONS, items: '250 stone, 90 glass, 8 glass_pane', into: 'site' })
  const there = [g.boxes.get('0 1 9')!, g.boxes.get('2 1 9')!].flatMap((b) => b.slots)
  assert.ok(g.count('stone', there) >= 250 && g.count('glass', there) >= 90 && g.count('glass_pane', there) >= 8, `${JSON.stringify(there.filter(Boolean))}\n${tail(g)}`)
  clean(g)
})

test('touches nothing outside of the areas, nor where it is told to keep out', async () => {
  const g = base([{ oak_log: 10 }, {}])
  g.box(-4, 1, 20, 'chest[type=single]', { iron_ingot: 64 })
  g.box(4, 1, 0, 'chest[type=single]', { iron_ingot: 64 })
  g.memory.areas.push(area('mine', 'keep out', [4, 1, 0], [4, 1, 0]), area('garden', 'keep out', [30, 0, 0], [36, 4, 30]))
  await g.run('materials.ts', { ...OPTIONS, items: '1 hopper, 60 cobblestone, 50 sand' })
  assert.equal(g.stored().iron_ingot, 128)
  assert.ok([...g.touched].every((k) => { const [x, y, z] = k.split(' ').map(Number); return x >= 37 && x <= 55 || x >= -1 && x <= 15 && z >= -1 && z <= 10 && !(x === 4 && z === 0) }), [...g.touched].join(', '))
  assert.ok(g.stored().cobblestone >= 55, tail(g))
})

test('comes back for its things after a death, also when it is cut off then', async () => {
  for (let seed = 1; seed <= +(process.env.SEEDS ?? 40); seed++) {
    const d = dice(seed), some = (n: number) => Math.floor(d() * n)
    const g = base([{ oak_log: 90, cobblestone: 100 }, { raw_iron: 40, coal: 9 }, {}, {}, {}])
    const before = g.count('iron_axe')
    let cuts = 0
    g.dies = 40 + some(2500)
    while (!(await g.run('materials.ts', { ...OPTIONS, items: '2 hopper, 30 glass, 40 smooth_stone' }, cuts < 5 ? 50 + some(900) : Infinity))) { cuts++; if (g.dies === Infinity && some(4) === 0) g.dies = g.time + some(900) }
    const s = g.stored()
    assert.ok(before === 1 && s.hopper >= 2 && s.glass >= 30 && s.smooth_stone >= 40, `seed ${seed} ${JSON.stringify(s)}\n${tail(g)}`)
    clean(g)
  }
})

test('says so when it cannot get to the chests', async () => {
  const g = base([{ oak_log: 10 }])
  g.fill({ x: 1, y: 1, z: -5 }, { x: 60, y: 6, z: 30 }, 'stone'); g.fill({ x: -5, y: 1, z: -5 }, { x: 0, y: 6, z: 30 }, 'stone')
  g.box(0, 1, 0, 'chest[type=single]', { oak_log: 10 }); g.me = { x: 0.5, y: 40, z: 0.5 }
  await assert.rejects(g.run('materials.ts', { ...OPTIONS, items: '4 oak_planks' }), { name: 'NoWay' })
})

test('can be cut off at any moment, again and again, and still gets there', async () => {
  for (let seed = 1; seed <= +(process.env.SEEDS ?? 40); seed++) {
    const d = dice(seed), some = (n: number) => Math.floor(d() * n)
    const g = base([{ oak_log: 64 + some(60), cobblestone: some(200) }, { raw_iron: 20 + some(40), coal: some(20) }, { iron_ingot: some(12), stick: some(9) }, { sand: some(30) }, {}, {}])
    const items = `${1 + some(4)} hopper, ${1 + some(50)} glass, ${1 + some(60)} smooth_stone, ${1 + some(40)} oak_stairs`
    let cuts = 0
    while (!(await g.run('materials.ts', { ...OPTIONS, items }, cuts < 12 ? 50 + some(3000) : Infinity))) cuts++
    const s = g.stored(), what = `seed ${seed}, ${cuts} cuts, ${items}\n${JSON.stringify(s)}\n${JSON.stringify(g.memory['job materials'])}\n${tail(g)}`
    for (const part of items.split(', ')) { const [n, id] = part.split(' '); assert.ok((s[id] ?? 0) >= +n, `${s[id]} ${id}; ${what}`) }
    // Not made twice: at most what the last set gives too much.
    for (const [id, set] of [['hopper', 1], ['glass', 1], ['smooth_stone', 1], ['oak_stairs', 4]] as const) assert.ok(s[id] < +items.match(new RegExp(`(\\d+) ${id}`))![1] + set, `${s[id]} ${id}; ${what}`)
    clean(g)
  }
})
