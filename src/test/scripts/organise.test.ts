import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game, dice, stackSize } from './game.ts'

const OPTIONS = { rules: '', one: false, from: '', look: 5, go: 'yes', guard: false }
const area = (name: string, from: number[], to: number[]) => ({ name, use: 'storage', dimension: 'overworld', from: { x: from[0], y: from[1], z: from[2] }, to: { x: to[0], y: to[1], z: to[2] } })
/** Three rooms with chests in a row: hall, mine and overflow. */
function base(chests: Record<string, number>[], own: Record<string, number> = { iron_axe: 1, bread: 12 }) {
  const g = new Game()
  g.fill({ x: -5, y: 0, z: -5 }, { x: 40, y: 0, z: 30 }, 'oak_planks')
  chests.forEach((items, i) => g.box(i % 4 * 2, 1, Math.floor(i / 4) * 5, 'chest[type=single]', items))
  g.memory.areas = [area('hall', [0, 0, 0], [8, 3, 1]), area('mine', [0, 0, 5], [8, 3, 6]), area('overflow', [0, 0, 10], [8, 3, 40])]
  g.me = { x: 3.5, y: 1, z: 3.5 }
  for (const id in own) g.give(id, own[id])
  return g
}
const at = (g: Game, x: number, z: number) => { const out: Record<string, number> = {}; for (const s of g.boxes.get(`${x} 1 ${z}`)!.slots) if (s) out[s.id] = (out[s.id] ?? 0) + s.count; return out }
const tail = (g: Game) => g.log.slice(-40).join('\n')

test('sorts by rules, and keeps an amount in one chest', async () => {
  const g = base([{ raw_iron: 30, dirt: 64, bread: 200 }, { coal: 9, stone: 70 }, {}, {}, { gravel: 10 }, { coal: 5 }, {}, {}, {}, {}])
  const before = g.all()
  await g.run('organise.ts', { ...OPTIONS, rules: '2 stacks food: 4 1 0; ores: mine; rest: overflow' })
  assert.deepEqual(at(g, 4, 0), { bread: 128 }, tail(g))
  assert.deepEqual({ ...at(g, 0, 5), ...at(g, 2, 5), ...at(g, 4, 5), ...at(g, 6, 5) }, { raw_iron: 30, coal: 14 }, tail(g))
  assert.deepEqual([at(g, 0, 0), at(g, 2, 0), at(g, 6, 0)], [{}, {}, {}])
  assert.deepEqual(g.all(), before)
  assert.deepEqual([g.count('iron_axe'), g.count('bread'), g.inventory.filter(Boolean).length], [1, 12, 2], tail(g))
  const opened = g.opened
  await g.run('organise.ts', { ...OPTIONS, rules: '2 stacks food: 4 1 0; ores: mine; rest: overflow' })
  assert.equal(g.opened, opened, 'there is nothing left to do')
})

test('says what is wrong with the rules', async () => {
  const g = base([{ dirt: 1 }])
  for (const [rules, text] of [['', /what goes where/], ['ores: nowhere', /no storage area "nowhere"/], ['oers: mine', /no item and no group/], ['ores: 9 9 9', /no chest/]] as const) await assert.rejects(g.run('organise.ts', { ...OPTIONS, rules }), text)
  assert.deepEqual(at(g, 0, 0), { dirt: 1 })
})

test('loses nothing, however often it is stopped, and whoever dies', async () => {
  const items = ['dirt', 'gravel', 'stone', 'cobblestone', 'raw_iron', 'coal', 'iron_ingot', 'bread', 'rotten_flesh', 'oak_planks', 'oak_log', 'glass', 'egg', 'iron_pickaxe', 'torch', 'string', 'redstone', 'stick', 'quartz', 'emerald', 'white_bed']
  for (let seed = 1; seed <= +(process.env.SEEDS ?? 40); seed++) {
    const d = dice(seed), some = (n: number) => Math.floor(d() * n), full = d()
    const g = base(Array.from({ length: 4 + some(12) }, () => {
      const c: Record<string, number> = {}
      for (let n = Math.floor(27 * full); n > 0; n--) { const id = items[some(items.length)]; c[id] = (c[id] ?? 0) + 1 + some(stackSize(id)) }
      let used = 0
      return Object.fromEntries(Object.entries(c).filter(([id, n]) => (used += Math.ceil(n / stackSize(id))) <= 27))
    }))
    const before = g.all(), rules = ['ores: mine; blocks: hall; rest: overflow', '100 food: 0 1 0; wood: 2 1 0; ores: mine', 'dirt, gravel: 0 1 0; *_log: hall; rest: mine', 'rest: hall'][some(4)]
    let cuts = 0, deaths = 0
    if (d() < 0.4) g.dies = 40 + some(1500)
    while (!(await g.run('organise.ts', { ...OPTIONS, rules, one: d() < 0.3 }, cuts < 10 ? 30 + some(1200) : Infinity))) { cuts++; if (g.dies === Infinity && deaths < 2 && some(6) === 0) { deaths++; g.dies = g.time + some(600) } }
    const what = `seed ${seed}, ${cuts} cuts, ${rules}\n${JSON.stringify(g.drops)}\n${tail(g)}`
    assert.deepEqual(g.all(), before, what)
    assert.deepEqual(g.drops, [], what)
    assert.deepEqual([g.count('iron_axe'), g.count('bread'), g.inventory.filter(Boolean).length], [1, 12, 2], what)
    assert.match(g.memory['job organise'].note, /where it should be/, what)
  }
})

test('comes back when it dies while it looks around', async () => {
  const g = base([{ raw_iron: 30 }, { dirt: 5 }, { coal: 9 }, {}, {}, {}, {}, {}, {}]), before = g.all()
  g.dies = 40
  await g.run('organise.ts', { ...OPTIONS, rules: 'ores: mine; rest: overflow' })
  assert.deepEqual(g.all(), before, tail(g))
  assert.deepEqual([g.count('iron_axe'), g.count('bread'), at(g, 0, 0)], [1, 12, {}], tail(g))
})
