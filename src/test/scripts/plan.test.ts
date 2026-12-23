// node --test src/test/scripts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { load, plan, stops, type Count, type Recipe, type Sources } from '../../main/resources/psychomode/scripts/plan.ts'

const r = (id: string, count: number, how: 'crafting' | 'smelting', ...ingredients: [string | string[], number][]): Recipe =>
  ({ id, count, at: how === 'smelting' ? 'furnace' : ingredients.reduce((n, i) => n + i[1], 0) > 4 ? 'crafting_table' : null, ingredients: ingredients.map(([any, count]) => ({ any: [any].flat(), count })) })
const PLANKS = ['oak_planks', 'birch_planks']
const DYES = ['red', 'blue', 'green', 'black']
const RECIPES: Recipe[] = [
  r('oak_planks', 4, 'crafting', ['oak_log', 1]), r('birch_planks', 4, 'crafting', ['birch_log', 1]),
  r('stick', 4, 'crafting', [PLANKS, 2]), r('chest', 1, 'crafting', [PLANKS, 8]), r('crafting_table', 1, 'crafting', [PLANKS, 4]),
  r('iron_ingot', 9, 'crafting', ['iron_block', 1]), r('iron_ingot', 1, 'crafting', ['iron_nugget', 9]), r('iron_ingot', 1, 'smelting', [['raw_iron', 'iron_ore'], 1]),
  r('iron_block', 1, 'crafting', ['iron_ingot', 9]), r('iron_nugget', 9, 'crafting', ['iron_ingot', 1]), r('iron_nugget', 1, 'smelting', [['iron_pickaxe', 'iron_sword'], 1]),
  r('hopper', 1, 'crafting', ['iron_ingot', 5], ['chest', 1]), r('lantern', 1, 'crafting', ['iron_nugget', 8], ['torch', 1]),
  r('torch', 4, 'crafting', [['coal', 'charcoal'], 1], ['stick', 1]), r('coal', 9, 'crafting', ['coal_block', 1]), r('coal_block', 1, 'crafting', ['coal', 9]),
  r('charcoal', 1, 'smelting', [['oak_log', 'birch_log'], 1]), r('glass', 1, 'smelting', ['sand', 1]), r('glass_pane', 16, 'crafting', ['glass', 6]),
  r('stone', 1, 'smelting', ['cobblestone', 1]), r('smooth_stone', 1, 'smelting', ['stone', 1]), r('stone_slab', 6, 'crafting', ['stone', 3]),
  r('white_wool', 1, 'crafting', ['string', 4]),
  ...DYES.map((d) => r(`${d}_wool`, 1, 'crafting', [`${d}_dye`, 1], [['white_wool', ...DYES.map((o) => `${o}_wool`)], 1])),
]
const sources = (more: Partial<Sources> = {}): Sources => ({ recipes: (id) => RECIPES.filter((x) => x.id === id), usable: (id) => !/_(pickaxe|sword)$/.test(id), ...more })
const names = (p: { steps: { do: string; id: string; count: number }[] }) => p.steps.map((s) => `${s.do} ${s.count} ${s.id}`)

/** Does the steps one after the other and fails when something is not there; returns what is there in the end. */
function follow(have: Count, p: Awaited<ReturnType<typeof plan>>) {
  const now = { ...p.take }
  for (const id in p.take) assert.ok(p.take[id] <= (have[id] ?? 0), `takes ${p.take[id]} ${id}`)
  for (const s of p.steps) {
    for (const id in s.uses) {
      assert.ok((now[id] ?? 0) >= s.uses[id], `${s.do} ${s.id} uses ${s.uses[id]} ${id} of ${now[id] ?? 0}`)
      now[id] -= s.uses[id]
    }
    now[s.id] = (now[s.id] ?? 0) + s.count
  }
  return now
}

test('takes what is there', async () => {
  const p = await plan({ stone: 10 }, { stone: 64 }, sources())
  assert.deepEqual(p, { take: { stone: 10 }, steps: [], missing: {}, short: {} })
})

test('goes down the whole tree of a hopper, and burns wood when there is no coal', async () => {
  const have = { oak_log: 40, raw_iron: 30 }
  const p = await plan({ hopper: 4 }, have, sources())
  assert.deepEqual(p.missing, {})
  assert.ok(names(p).includes('smelt 20 iron_ingot') && names(p).includes('craft 4 chest'), names(p).join())
  assert.equal(follow(have, p).hopper, 4)
})

test('mixes kinds of wood when one is not enough', async () => {
  const have = { oak_log: 3, birch_planks: 6, birch_log: 9 }
  const p = await plan({ chest: 5 }, have, sources())
  assert.deepEqual(p.missing, {})
  assert.equal(follow(have, p).chest, 5)
})

test('starts only what it can finish, and names what the player would bring', async () => {
  const have = { iron_ingot: 17, oak_planks: 200 }
  const p = await plan({ hopper: 10 }, have, sources())
  assert.deepEqual(p.missing, { iron_ingot: 33 })
  assert.deepEqual(p.short, { hopper: 7 })
  assert.deepEqual(names(p), ['craft 3 chest', 'craft 3 hopper'])
})

test('does not melt tools for nuggets, nor use up what is needed itself', async () => {
  const have = { iron_pickaxe: 5, iron_ingot: 5, torch: 1, oak_planks: 8 }
  const p = await plan({ lantern: 1, iron_ingot: 5, chest: 1, oak_planks: 4 }, have, sources())
  assert.deepEqual(p.missing, { iron_ingot: 1, oak_log: 1 })
  assert.equal(p.take.iron_pickaxe, undefined)
  assert.deepEqual(p.take, { iron_ingot: 5, oak_planks: 4 })
})

test('gathers what an area gives, up to what is there', async () => {
  const s = sources({ gather: (id) => id === 'sand' ? { most: 40, work: 2 } : id === 'oak_log' ? { most: 100, work: 4 } : null, natural: (id) => id === 'sand' })
  const p = await plan({ glass_pane: 160 }, {}, s)
  // 60 sand for 160 panes; 40 are enough for 96, with charcoal from logs.
  assert.deepEqual(p.short, { glass_pane: 64 })
  assert.equal(follow({}, p).glass_pane, 96)
  assert.equal(p.steps[0].do, 'gather')
})

test('buys when that is all there is, and counts the emeralds', async () => {
  const s = sources({ buy: (id) => id === 'glass' ? { cost: { emerald: 1 }, count: 4, most: 12 } : null })
  const p = await plan({ glass: 30 }, { emerald: 64 }, s)
  assert.deepEqual(names(p), ['buy 32 glass'])
  assert.deepEqual(p.take, { emerald: 8 })
})

test('does not go round in circles with blocks, ingots and dyes', async () => {
  const p = await plan({ red_wool: 3, iron_block: 2, coal: 5 }, { blue_wool: 1, red_dye: 9, coal_block: 1, iron_nugget: 81 }, sources())
  assert.deepEqual(p.missing, { red_wool: 2, iron_ingot: 9 })
  assert.deepEqual(names(p).sort(), ['craft 1 iron_block', 'craft 1 red_wool', 'craft 9 coal', 'craft 9 iron_ingot'])
})

test('things that do not stack can be made, but are not used up', async () => {
  const s = sources({ usable: (id) => !/_(pickaxe|sword|bed)$/.test(id), recipes: (id) => id === 'white_bed' ? [r('white_bed', 1, 'crafting', ['white_wool', 3], [PLANKS, 3])] : RECIPES.filter((x) => x.id === id) })
  const p = await plan({ white_bed: 3 }, { white_wool: 7, oak_planks: 64 }, s)
  assert.deepEqual([p.short, p.missing, names(p)], [{ white_bed: 1 }, { white_wool: 2 }, ['craft 2 white_bed']])
})

test('one nugget does not make nine of them cheap', async () => {
  const have = { iron_nugget: 1, raw_iron: 33, oak_log: 14, oak_planks: 3 }
  const p = await plan({ hopper: 2 }, have, sources())
  assert.deepEqual([p.missing, p.steps.find((s) => s.do === 'smelt')?.count], [{}, 10])
  assert.equal(follow(have, p).hopper, 2)
})

test('two needs share a step', async () => {
  const have = { cobblestone: 100, coal: 20 }
  const p = await plan({ smooth_stone: 10, stone_slab: 12, stone: 5 }, have, sources())
  assert.deepEqual(names(p), ['smelt 21 stone', 'smelt 10 smooth_stone', 'craft 12 stone_slab'])
  const end = follow(have, p)
  assert.deepEqual([end.stone, end.smooth_stone, end.stone_slab], [5, 10, 12])
})

test('fills a load and picks few chests', () => {
  const stack = (id: string) => id === 'egg' ? 16 : 64
  assert.deepEqual(load({ egg: 40, stone: 200 }, 5, stack), { egg: 40, stone: 128 })
  const box = (x: number, items: Count) => ({ x, y: 0, z: 0, items })
  const { stops: s, left } = stops({ stone: 100, dirt: 5 }, [box(1, { stone: 10 }), box(3, { stone: 100, dirt: 64 }), box(2, { dirt: 2 })], { x: 0, y: 0, z: 0 })
  assert.deepEqual(s.map((o) => o.box.x), [3])
  assert.deepEqual(left, {})
})
