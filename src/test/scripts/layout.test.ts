import { test } from 'node:test'
import assert from 'node:assert/strict'
import { group, layout, matcher, parseRules, route, type About, type Placing, type Spot } from '../../main/resources/psychomode/scripts/layout.ts'
import type { Count } from '../../main/resources/psychomode/scripts/plan.ts'
import { dice } from './game.ts'

const BLOCKS = ['dirt', 'stone', 'cobblestone', 'oak_planks', 'oak_log', 'glass', 'white_wool', 'oak_stairs', 'iron_ore', 'chest'], FOOD = ['bread', 'cooked_beef', 'apple']
const THINGS = ['iron_ingot', 'coal', 'raw_iron', 'iron_sword', 'iron_pickaxe', 'egg', 'string', 'bone', 'enchanted_book', 'redstone', 'wheat_seeds', 'water_bucket']
const about = (id: string): About | null => BLOCKS.includes(id) ? { block: id, tags: [] } : FOOD.includes(id) ? { food: 5, tags: [] } : THINGS.includes(id) ? { tags: [] } : null
const stack = (k: string) => /^(iron_sword|iron_pickaxe|enchanted_book|water_bucket)/.test(k) ? 1 : k === 'egg' ? 16 : 64
const sizes = { stack, group: (k: string) => { const id = k.split(' ')[0]; return group(id, about(id)!) } }
const spot = (n: number, items: Count = {}, size = 27): Spot => ({ key: `c${n}`, x: n * 2, y: 0, z: 0, size, items })
const rule = (what: string, spots: string[], more: Partial<Placing> = {}): Placing => ({ test: what === 'rest' ? () => true : matcher(what, about), spots, rest: what === 'rest', ...more })
const total = (all: Count[]) => { const out: Count = {}; for (const c of all) for (const k in c) if (c[k]) out[k] = (out[k] ?? 0) + c[k]; return Object.fromEntries(Object.entries(out).sort()) }
const slots = (c: Count) => Object.keys(c).reduce((n, k) => n + Math.ceil(c[k] / stack(k)), 0)
const tidy = (t: Record<string, Count>) => Object.fromEntries(Object.entries(t).map(([k, c]) => [k, total([c])]))

test('reads rules', () => {
  assert.deepEqual(parseRules('ores: mine; 2 stacks of food: 10 64 -20\n128 bread: kitchen;blocks, wood: near crafting_table; rest: overflow'), [
    { what: 'ores', where: 'mine', rest: false }, { what: 'food', where: '10 64 -20', rest: false, amount: 2, stacks: true }, { what: 'bread', where: 'kitchen', rest: false, amount: 128, stacks: false },
    { what: 'blocks, wood', where: 'near crafting_table', rest: false }, { what: 'rest', where: 'overflow', rest: true }])
  assert.throws(() => parseRules('ores'), /colon/)
  assert.throws(() => matcher('oers', about), /no item and no group/)
})

test('knows what is meant', () => {
  const is = (what: string, kind: string) => matcher(what, about)(kind)
  assert.ok(is('ores', 'raw_iron') && is('ores', 'iron_ore') && !is('ores', 'stone') && is('building blocks', 'stone') && !is('blocks', 'chest') && is('food', 'bread'))
  assert.ok(is('iron_*', 'iron_sword') && is('iron ingot', 'iron_ingot') && is('ore', 'coal') && is('dirt, bread', 'bread'))
  assert.ok(is('enchanted_book mending', 'enchanted_book mending 1') && !is('enchanted_book mending', 'enchanted_book sharpness 5') && is('enchanted_book', 'enchanted_book mending 1'))
})

test('puts things where the rules say, and leaves the rest alone', () => {
  const spots = [spot(0, { iron_ore: 10, dirt: 64, bread: 200 }), spot(1, { coal: 5, bone: 3 }), spot(2, {}), spot(3, { bone: 9 })]
  const { target, astray } = layout(spots, {}, [rule('food', ['c2'], { amount: 2, stacks: true }), rule('ores', ['c1'])], sizes)
  assert.deepEqual(astray, {})
  // Bread that is too much and dirt stay; the bone goes out of the chest for ores.
  assert.deepEqual(tidy(target), { c0: { bread: 72, dirt: 64 }, c1: { coal: 5, iron_ore: 10 }, c2: { bread: 128 }, c3: { bone: 12 } })
})

test('one kind for each chest, and what is over goes to the overflow', () => {
  const spots = [spot(0, { dirt: 500, stone: 300, glass: 20 }), spot(1), spot(2), spot(3)]
  const { target } = layout(spots, {}, [rule('blocks', ['c0', 'c1']), rule('rest', ['c3'])], sizes, true)
  assert.deepEqual(tidy(target), { c0: { dirt: 500 }, c1: { stone: 300 }, c2: {}, c3: { glass: 20 } })
})

test('the overflow is not given to one kind', () => {
  const { target } = layout([spot(0, { dirt: 64, stone: 64, coal: 5 }), spot(1)], {}, [rule('blocks', ['c0', 'c1']), rule('rest', ['c1'])], sizes, true)
  assert.deepEqual(tidy(target), { c0: { dirt: 64 }, c1: { coal: 5, stone: 64 } })
})

test('a full chest is changed in place with two free slots', () => {
  const full = (id: string) => ({ [id]: 27 * 64 })
  const spots = [spot(0, full('dirt')), spot(1, full('coal'))]
  const { target } = layout(spots, {}, [rule('ores', ['c0']), rule('dirt', ['c1'])], sizes)
  assert.deepEqual(tidy(target), { c0: full('coal'), c1: full('dirt') })
  assert.ok(route(spots, target, {}, 2, spots[0], stack).done)
  assert.ok(route(spots, target, {}, 30, spots[0], stack).stops.length <= 5)
})

test('never loses anything, always fits, always gets there, and is content with its own result', () => {
  const all = [...BLOCKS, ...FOOD, ...THINGS, 'enchanted_book mending 1', 'enchanted_book sharpness 5'], whats = ['ores', 'food', 'blocks', 'wood', 'tools', 'iron_*', 'dirt', 'enchanted_book mending', 'rest']
  let stops = 0
  for (let seed = 1; seed <= +(process.env.SEEDS ?? 40) * 50; seed++) {
    const d = dice(seed), some = (n: number) => Math.floor(d() * n), n = 1 + some(10), fill = d()
    const spots = Array.from({ length: n }, (_, i) => {
      const s = spot(i, {}, d() < 0.3 ? 54 : 27)
      s.z = some(8)
      for (let left = Math.floor(s.size * Math.min(1, fill * 1.3)); left > 0; left--) { const k = all[some(d() < 0.5 ? 6 : all.length)], c = { ...s.items, [k]: (s.items[k] ?? 0) + 1 + some(stack(k)) }; if (slots(c) <= s.size) s.items = c }
      return s
    })
    const keys = spots.map((s) => s.key)
    const rules = Array.from({ length: some(5) }, () => { const at = some(n); return rule(whats[some(whats.length)], keys.slice(at, at + 1 + some(3)), d() < 0.3 ? { amount: 1 + some(200), stacks: false } : {}) })
    const one = d() < 0.3, before = total(spots.map((s) => s.items)), what = `seed ${seed} ${JSON.stringify(spots.map((s) => s.items))}`
    const { target } = layout(spots, {}, rules, sizes, one)
    assert.deepEqual(total(Object.values(target)), before, what)
    for (const s of spots) assert.ok(slots(target[s.key]) <= s.size, what)
    const way = route(spots, target, {}, 2 + some(30), { x: some(20), y: 0, z: some(9) }, stack)
    assert.ok(way.done, what)
    stops += way.stops.length
    const after = spots.map((s) => ({ ...s, items: total([target[s.key]]) }))
    assert.deepEqual(tidy(layout(after, {}, rules, sizes, one).target), tidy(target), what)
  }
  if (process.env.SHOW) console.log(stops, 'stops')
})
