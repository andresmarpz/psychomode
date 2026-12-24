// The heaviest pure part of the scripts, over the materials of dev/schematics.mjs's house, tower and machine:
// plan() for how to get them, then layout() and route() over 120 chests. Runs where imports do (the Rust engine, Node).
// @ops 10
import { plan, type Recipe } from './plan.ts'
import { layout, route, type Spot } from './layout.ts'

const r = (id: string, count: number, at: string | null, ...takes: [string, number][]): Recipe =>
  ({ id, count, at, ingredients: takes.map(([any, count]) => ({ any: any.split('|'), count })) })
const logs = ['oak', 'spruce', 'birch', 'dark_oak']
const RECIPES: Recipe[] = [
  ...logs.map((w) => r(`${w}_planks`, 4, null, [`${w}_log`, 1])),
  ...logs.map((w) => r(`${w}_stairs`, 4, 'crafting_table', [`${w}_planks`, 6])),
  ...logs.map((w) => r(`${w}_door`, 3, 'crafting_table', [`${w}_planks`, 6])),
  ...logs.map((w) => r(`${w}_slab`, 6, 'crafting_table', [`${w}_planks`, 3])),
  r('stick', 4, null, ['oak_planks|spruce_planks|birch_planks', 2]), r('crafting_table', 1, null, ['oak_planks', 4]),
  r('chest', 1, 'crafting_table', ['oak_planks|spruce_planks', 8]), r('furnace', 1, 'crafting_table', ['cobblestone', 8]),
  r('glass', 1, 'furnace', ['sand', 1]), r('glass_pane', 16, 'crafting_table', ['glass', 6]), r('stone', 1, 'furnace', ['cobblestone', 1]),
  r('smooth_stone', 1, 'furnace', ['stone', 1]), r('smooth_stone_slab', 6, 'crafting_table', ['smooth_stone', 3]), r('stone_bricks', 4, null, ['stone', 4]),
  r('stone_brick_wall', 6, 'crafting_table', ['stone_bricks', 6]), r('polished_andesite', 4, null, ['andesite', 4]), r('ladder', 3, 'crafting_table', ['stick', 7]),
  r('torch', 4, null, ['coal|charcoal', 1], ['stick', 1]), r('charcoal', 1, 'furnace', ['oak_log|spruce_log', 1]),
  r('iron_ingot', 1, 'furnace', ['raw_iron', 1]), r('iron_nugget', 9, null, ['iron_ingot', 1]), r('lantern', 1, 'crafting_table', ['iron_nugget', 8], ['torch', 1]),
  r('hopper', 1, 'crafting_table', ['iron_ingot', 5], ['chest', 1]), r('bookshelf', 1, 'crafting_table', ['oak_planks', 6], ['book', 3]),
  r('book', 1, null, ['paper', 3], ['leather', 1]), r('paper', 3, 'crafting_table', ['sugar_cane', 3]), r('white_bed', 1, 'crafting_table', ['white_wool', 3], ['oak_planks', 3]),
  r('comparator', 1, 'crafting_table', ['redstone_torch', 3], ['quartz', 1], ['stone', 3]), r('repeater', 1, 'crafting_table', ['redstone_torch', 2], ['redstone', 1], ['stone', 3]),
  r('redstone_torch', 1, null, ['redstone', 1], ['stick', 1]), r('redstone_lamp', 1, 'crafting_table', ['redstone', 4], ['glowstone', 1]),
  r('observer', 1, 'crafting_table', ['cobblestone', 6], ['redstone', 2], ['quartz', 1]), r('piston', 1, 'crafting_table', ['oak_planks', 3], ['cobblestone', 4], ['iron_ingot', 1], ['redstone', 1]),
  r('sticky_piston', 1, null, ['piston', 1], ['slime_ball', 1]), r('dispenser', 1, 'crafting_table', ['cobblestone', 7], ['bow', 1], ['redstone', 1]),
  r('bow', 1, 'crafting_table', ['stick', 3], ['string', 3]), r('rail', 16, 'crafting_table', ['iron_ingot', 6], ['stick', 1]), r('lever', 1, null, ['stick', 1], ['cobblestone', 1]),
]
const NEEDS: Record<string, number> = { cobblestone: 171, oak_log: 32, oak_planks: 377, oak_door: 4, glass_pane: 48, glass: 24, bookshelf: 3, birch_planks: 16, birch_door: 2, oak_stairs: 4, crafting_table: 1, furnace: 1, chest: 9, torch: 5, spruce_planks: 394, white_bed: 2, lantern: 1, dark_oak_stairs: 204, dark_oak_slab: 17, stone_bricks: 823, spruce_door: 2, ladder: 24, stone_brick_wall: 16, smooth_stone: 324, polished_andesite: 196, hopper: 16, comparator: 8, redstone: 24, repeater: 8, redstone_torch: 8, redstone_lamp: 8, observer: 8, sticky_piston: 8, dispenser: 8, rail: 8, lever: 8, smooth_stone_slab: 324 }
const KINDS = ['cobblestone', 'oak_log', 'spruce_log', 'birch_log', 'dark_oak_log', 'sand', 'andesite', 'coal', 'raw_iron', 'iron_ingot', 'redstone', 'quartz', 'string', 'sugar_cane', 'leather', 'white_wool', 'slime_ball', 'glowstone', 'stick', 'dirt', 'gravel', 'oak_planks', 'bread', 'glass']

let seed = 1
const dice = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n }
const spots: Spot[] = []
for (let i = 0; i < 120; i++) {
  const items: Record<string, number> = {}
  for (let k = 0; k < 8; k++) { const id = KINDS[dice(KINDS.length)]; items[id] = (items[id] ?? 0) + 1 + dice(64) }
  spots.push({ key: `${i % 12 * 2} 1 ${Math.floor(i / 12) * 3}`, x: i % 12 * 2, y: 1, z: Math.floor(i / 12) * 3, size: 27, items })
}
const have: Record<string, number> = {}
for (const s of spots) for (const id in s.items) have[id] = (have[id] ?? 0) + s.items[id]

let steps = 0, stops = 0
for (let round = 0; round < 10; round++) {
  const p = await plan(NEEDS, have, { recipes: (id) => RECIPES.filter((x) => x.id === id), natural: (id) => id === 'leather' })
  steps = p.steps.length
}
const ids = Object.keys(have)
const target = layout(spots, {}, [{ test: (k) => k.endsWith('_log'), spots: spots.slice(0, 30).map((s) => s.key) }, { test: () => true, spots: spots.map((s) => s.key), rest: true }], { stack: () => 64, group: (k) => k })
const way = route(spots, target.target, {}, 30, { x: 0, y: 1, z: 0 }, () => 64)
stops = way.stops.length
console.log(steps, stops, way.done, ids.length)