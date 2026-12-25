// Makes one folder per job for `linkspike job`: the stand-in game of src/test/scripts, in which every action that
// takes game time suspends the run, the bundled scripts, and a setup. Usage: node jobs.mjs <repo> <out>
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [repo, out] = process.argv.slice(2)
const scripts = join(repo, 'src/main/resources/psychomode/scripts')
const tests = join(repo, 'src/test/scripts')

function cut(text, from, to, put = '') {
  const a = text.indexOf(from), b = text.indexOf(to, a)
  if (a < 0 || b < 0) throw new Error(`not found: ${from} .. ${to}`)
  return text.slice(0, a) + put + text.slice(b)
}
function swap(text, from, to) {
  if (text.split(from).length !== 2) throw new Error(`not exactly once: ${from}`)
  return text.replace(from, () => to)
}

let game = readFileSync(join(tests, 'game.ts'), 'utf8').replaceAll('\r\n', '\n')
game = swap(game, "import { registerHooks } from 'node:module'\n", '')
game = cut(game, '// Each run of a script', 'const wood =')
game = cut(game, '  /** Runs a script to its end', '/** Numbers that look random', '}\n\n')
game = swap(game, '    await null\n    return fn()', '    await hostcall(this.status)\n    return fn()')
game = swap(game, 'find: async (names: string | string[], o: any = {}) => {\n', "find: async (names: string | string[], o: any = {}) => {\n          await hostcall('find')\n")
game = swap(game, '  private globals(args', '  globals(args')

const names = 'args,result,ticks,tick,until,on,region,memory,player,inventory,container,world,places,agent,schematic,scripts,ui'
const area = (name, use, from, to) => ({ name, use, dimension: 'overworld', from: { x: from[0], y: from[1], z: from[2] }, to: { x: to[0], y: to[1], z: to[2] } })

/** A room with `n` chests of mixed things, ten in a row. */
const hoard = (n, extra = '') => `
const g = new Game()
g.fill({ x: -5, y: 0, z: -5 }, { x: 30, y: 0, z: ${Math.ceil(n / 10) * 3 + 8} }, 'oak_planks')
const d = dice(7), some = (m: number) => Math.floor(d() * m)
const things = ['oak_log', 'oak_planks', 'cobblestone', 'stone', 'dirt', 'coal', 'raw_iron', 'iron_ingot', 'bread', 'torch', 'gravel', 'stick', 'glass', 'egg', 'wheat', 'carrot', 'redstone', 'string', 'beef', 'sand']
for (let i = 0; i < ${n}; i++) {
  const items: Record<string, number> = {}
  for (let k = 0; k < 12; k++) { const id = things[some(things.length)]; items[id] = (items[id] ?? 0) + 1 + some(40) }
  g.box(i % 10 * 2, 1, Math.floor(i / 10) * 3, 'chest[type=single]', items)
}
g.memory.areas = ${JSON.stringify([area('hall', 'storage', [-1, 0, -1], [20, 3, Math.ceil(n / 10) * 3])])}
g.me = { x: 3.5, y: 1, z: 1.5 }
g.give('iron_axe', 1); g.give('bread', 12)
${extra}`

const room = (chests, extra) => `
const g = new Game()
g.fill({ x: -5, y: 0, z: -5 }, { x: 60, y: 0, z: 40 }, 'oak_planks')
;(${JSON.stringify(chests)} as Record<string, number>[]).forEach((items, i) => g.box(i * 2, 1, 0, 'chest[type=single]', items))
g.box(14, 1, 6, 'furnace'); g.box(14, 1, 7, 'furnace')
g.set(14, 1, 3, 'crafting_table')
g.fill({ x: 30, y: 1, z: 0 }, { x: 40, y: 3, z: 8 }, 'stone')
g.fill({ x: 30, y: 0, z: 12 }, { x: 40, y: 0, z: 20 }, 'sand')
for (const x of [45, 48, 51]) g.fill({ x, y: 1, z: 5 }, { x, y: 5, z: 5 }, 'oak_log')
g.memory.areas = ${JSON.stringify([area('store', 'storage', [-1, 0, -1], [15, 4, 10]), area('quarry', 'gather', [28, 0, -2], [55, 8, 22])])}
g.me = { x: 6.5, y: 1, z: 5.5 }
g.give('iron_axe', 1); g.give('bread', 12)
${extra}`

const sorting = { rules: '2 stacks food: 0 1 0; ores: 2 1 0; rest: hall', one: false, from: '', look: 5, go: 'yes', guard: false }
const jobs = {
  keeper: {
    entry: 'keeper.ts',
    args: { wishes: '2 stacks cooked food: 0 1 0; 1 stack torches: 8 1 0; 1 stack iron: 6 1 0', order: '', fields: false, furnaces: true, smelt: '', gather: true, look: 10, once: true, go: 'yes', guard: false },
    setup: room([{ oak_log: 40, dirt: 30 }, { coal: 40, raw_iron: 80 }, { beef: 50, porkchop: 90, torch: 20 }, { stone: 64 }, {}], ''),
  },
  materials: {
    entry: 'materials.ts',
    args: { file: '', at: '', rotation: '0', items: '4 hopper, 40 glass, 30 oak_stairs, 64 smooth_stone, 10 lantern, 3 white_bed, 2 observer', into: '', craft: true, smelt: true, furnaces: 6, gather: true, look: 30, go: 'yes', guard: false },
    setup: room([{ oak_log: 40, birch_log: 20, cobblestone: 128 }, { raw_iron: 45, coal: 12, redstone: 30 }, { iron_ingot: 7, string: 20, stick: 3, stone: 20 }, { white_wool: 30, stone_pickaxe: 1 }, {}, {}], ''),
  },
  'organise-10': { entry: 'organise.ts', args: sorting, setup: hoard(10) },
  'organise-50': { entry: 'organise.ts', args: sorting, setup: hoard(50) },
  'organise-200': { entry: 'organise.ts', args: sorting, setup: hoard(200) },
}

for (const [job, { entry, args, setup }] of Object.entries(jobs)) {
  const dir = join(out, job)
  mkdirSync(dir, { recursive: true })
  cpSync(scripts, dir, { recursive: true })
  writeFileSync(join(dir, 'names.txt'), names)
  writeFileSync(join(dir, 'pm.js'), '')
  writeFileSync(join(dir, 'entry.txt'), entry)
  writeFileSync(join(dir, 'standin.ts'), `${game}\n${setup}\nexports.globals = g.globals(${JSON.stringify(args)})\n`)
}
console.log(Object.keys(jobs).join(' '))
