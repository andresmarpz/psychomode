// Surveys of a land that it builds: a pond, a house, a bridge, a villager, and what lies under the ground.
import { arena, check, command, done, error, settled } from './test/check.ts'

await arena()
const from = { x: 186, z: 186 }, to = { x: 214, z: 214 }
command(
  'fill 185 101 185 215 103 215 dirt', 'fill 185 104 185 215 104 215 grass_block',
  // A pond with a deeper middle, a slab and a rail in the water, and a bridge over it.
  'fill 188 104 188 196 104 196 water', 'fill 190 102 190 194 103 194 water', 'setblock 188 104 188 stone_slab[type=bottom,waterlogged=true]', 'setblock 194 102 194 rail[waterlogged=true]',
  'fill 192 106 186 192 106 198 oak_planks',
  // A house with a chest, a cave with another, and one in the rock.
  'fill 202 105 190 206 108 194 cobblestone hollow', 'setblock 203 106 191 chest[facing=south]', 'setblock 205 106 193 crafting_table',
  'fill 202 105 202 208 109 208 stone', 'fill 203 105 202 207 107 206 air', 'setblock 205 105 206 barrel', 'setblock 198 98 198 diamond_block',
  'fill 190 105 206 190 109 206 oak_log', 'fill 188 108 204 192 110 208 oak_leaves[persistent=true] keep',
  'summon villager 210.5 105 190.5 {NoAI:1b,VillagerData:{profession:"minecraft:farmer",level:2,type:"minecraft:plains"}}',
  'tp @s 200.5 105 200.5',
)
await settled()
await until(() => world.is([205, 105, 206], 'barrel') && world.entities({ type: 'villager' }).length === 1, 100)

const s = await world.survey(from, to, { columns: true }), c = s.columns!
const at = (x: number, z: number) => { const i = (z - s.from.z) * c.width + x - s.from.x; return [c.kinds[i], c.ground[i], c.water[i], c.bed[i], c.built[i]].join(' ') }
const is = (x: number, z: number, wanted: string) => at(x, z) === wanted || at(x, z)
const no = -9999

await check('land', () => is(200, 187, `. 105 ${no} ${no} ${no}`))
await check('water and its bed', () => { const got = [at(189, 193), at(191, 191)]; return got.join() === `~ 104 105 104 ${no},~ 102 105 102 ${no}` || got })
await check('a slab and a rail in the water', () => { const got = [at(188, 188), at(194, 194)]; return got.join() === '= 104 105 104 105,= 102 105 102 103' || got })
await check('a bridge, and the water below', () => { const got = [at(192, 192), at(192, 197)]; return got.join() === `= 102 105 102 107,# 105 ${no} ${no} 107` || got })
await check('a tree is no ground and not built', () => is(190, 206, `. 105 ${no} ${no} ${no}`))
await check('a house with what is in it', () => {
  const house = s.built.find((b) => b.main.cobblestone)!
  return JSON.stringify([house.from, house.size, house.has, house.cut]) === JSON.stringify([{ x: 202, y: 105, z: 190 }, { x: 5, y: 4, z: 5 }, { chest: 1, crafting_table: 1 }, undefined]) || house
})
await check('nothing of what is under the ground', () => { const all = JSON.stringify(s.built); return !/barrel|diamond/.test(all) && is(205, 206, `. 110 ${no} ${no} ${no}`) })
await check('the villager', () => {
  const [v] = s.villagers
  return s.villagers.length === 1 && v.profession === 'farmer' && v.level === 2 && v.x === 210 && v.y === 105 && v.z === 190 && world.entity(v.id)?.type === 'villager' || s.villagers
})
await check('the map shows it', () => {
  const rows = s.map.trimEnd().split('\n').slice(-29), on = (x: number, z: number) => rows[z - 186].slice(-29)[x - 186]
  const got = [on(200, 187), on(189, 193), on(191, 191), on(192, 192), on(202, 190), on(205, 206)].join('')
  return got === '0,-=#5' || [got, s.map]
})
await check('all of it is loaded', () => s.unloaded.length === 0 || s.unloaded)
await check('columns only when asked for, and corners in any order', async () => {
  const again = await world.survey([214, 120, 214], [186, 90, 186])
  return again.columns === undefined && again.from.x === 186 && again.from.y === 90 && again.to.z === 214 && JSON.stringify(again.built) === JSON.stringify(s.built) || again
})
await check('far away nothing is loaded, and it says so', async () => {
  const far = await world.survey({ x: 100200, z: 200 }, { x: 100231, z: 215 }, { columns: true })
  return JSON.stringify(far.unloaded) === '[{"from":{"x":100200,"z":200},"to":{"x":100231,"z":215}}]' && /^\?+$/.test(far.columns!.kinds) && far.built.length === 0 || far
})
await check('mistakes are told', async () => {
  const got = [await error(() => world.survey({ x: 0, y: 50, z: 0 }, { x: 9, z: 9 })), await error(() => world.survey({ x: 0, z: 0 }, { x: 5000, z: 5000 })), await error(() => world.survey({ x: 0, z: 0 }, 5 as any))]
  return got[0].includes('both corners') && got[1].startsWith('RangeError') && got[2].includes('corner such as') || got
})
await arena()
done()
