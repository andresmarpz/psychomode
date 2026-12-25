// The scripts that come with the mod, the /psycho commands, and what a player sees of errors.
// @background
import { arena, check, command, done, error } from './test/check.ts'

const at = (x: number, y: number, z: number) => ({ x, y, z })
const state = (name: string) => scripts.list().find((s) => s.name === name)?.state ?? null

await arena({ cobblestone: 64 })
await player.look({ x: 201.5, y: 101, z: 203.5 })
await check('a wall', async () => {
  const from = player.target() as Pos
  const n = await scripts.call('wall', { length: 8, height: 4 })
  let there = 0
  for (let x = 185; x < 216; x++) for (let y = 101; y < 105; y++) if (world.is(at(x, y, from.z), 'cobblestone')) there++
  return n === 32 && there === 32 && player.state().health === 20 || [n, there, from]
})
await arena({ cobblestone: 64 })
command('fill 196 100 204 205 100 212 air', 'fill 195 100 203 206 100 203 stone')
await tick(5)
await player.look({ x: 200.5, y: 100.5, z: 204 })
await check('a floor over a hole', async () => {
  const from = player.target() as Pos
  const n = await scripts.call('wall', { shape: 'floor', length: 5, height: 6 })
  return from.z === 203 && n === 25 && player.pos().y >= 100 && player.state().health === 20 || [n, from, player.state().at]
})
await arena({ cobblestone: 64, dirt: 20, iron_pickaxe: 1, iron_shovel: 1 })
await player.look({ x: 201.5, y: 101, z: 203.5 })
await check('a high wall, with scaffolding that goes away', async () => {
  const n = await scripts.call('wall', { length: 5, height: 11 })
  const more = await world.find(['dirt', 'cobblestone'], { range: 14, limit: 99, near: at(200, 106, 203) })
  return n === 55 && more.length === 55 && player.state().health === 20 || [n, more.length, player.state().at, player.state().health]
})

await arena({ iron_axe: 1 })
command('fill 205 101 205 205 105 205 oak_log', 'fill 195 101 208 195 104 208 oak_log', 'setblock 205 106 205 oak_leaves[distance=1]')
await tick(5)
await check('gathers wood', async () => {
  const n = await scripts.call('gather', { count: 9, range: 14 })
  if (n === 9 && inventory.count('oak_log') === 9) return true
  // Which of two it was: a log that was left standing, or one that was mined and whose drop lies somewhere.
  const stand = await world.find('oak_log', { range: 20, limit: 20 })
  const lie = world.entities({ type: 'item', range: 24 })
  return [n, inventory.count('oak_log'), 'standing', stand.map((b) => [b.x, b.y, b.z]), 'lying', lie.map((e) => [e.item!.id, +e.x.toFixed(1), +e.y.toFixed(1), +e.z.toFixed(1)]), player.pos()]
})

await arena({ iron_axe: 1 })
command('fill 203 101 203 203 103 203 oak_log', 'fill 206 101 203 206 103 203 oak_log', 'fill 203 104 203 206 104 203 oak_planks', 'fill 192 101 208 192 104 208 oak_log')
await until(() => world.is(at(192, 104, 208), 'oak_log') && world.is(at(206, 104, 203), 'oak_planks'), 100)
await check('leaves a hut alone, and takes the tree behind it', async () => {
  const n = await scripts.call('gather', { count: 9, range: 14, builds: 'no' })
  const left = await world.find('oak_log', { range: 20, limit: 20, near: at(200, 101, 203) })
  return n === 4 && left.length === 6 && left.every((b) => b.z === 203) || [n, left.map((b) => [b.x, b.y, b.z])]
})

await arena({ iron_sword: 1, bow: 1, arrow: 16, bread: 8 })
command('difficulty normal', 'time set midnight')
await check('guards against zombies and a creeper', async () => {
  scripts.run('guard')
  command('summon zombie 206 101 206 {equipment:{head:{id:"iron_helmet"}}}', 'summon zombie 194 101 206', 'summon creeper 200 101 212')
  await tick(20)
  const gone = await until(() => !world.entities({ hostile: true, range: 30 }).length, 900)
  const s = player.state()
  const left = world.entities({ hostile: true, range: 30 }).map((e) => [e.type, e.distance])
  const running = state('guard')
  scripts.stop('guard')
  return !!gone && !s.dead && running !== null && state('guard') !== 'running' || [left, s.health, s.dead, running]
})
await arena({ iron_sword: 1, bread: 8 })
command('difficulty normal', 'time set midnight')
await check('backs off and eats when hurt', async () => {
  command('effect give @s hunger 5 200')
  await tick(104)
  command('effect clear @s', 'damage @s 11')
  await tick(5)
  const before = player.state()
  scripts.run('guard')
  command('summon zombie 203 101 203')
  await until(() => inventory.count('bread') < 8, 600)
  const s = player.state()
  const bread = inventory.count('bread')
  await until(() => !world.entities({ hostile: true, range: 30 }).length, 900)
  scripts.stop('guard')
  return bread < 8 && !player.state().dead || [before.health, before.food, s.health, s.food, bread]
})

// A player's command may have 256 characters, too few for all of him at once: the job site comes with him, so that he
// never has a profession without one.
const him = 'data merge entity @e[type=villager,sort=nearest,limit=1]'
const villager = (offers: string) => command(
  'summon villager 203.5 101 200.5 {attributes:[{id:"movement_speed",base:0}],Brain:{memories:{"minecraft:job_site":{value:{pos:[I;202,101,200],dimension:"minecraft:overworld"}}}}}',
  `${him} {VillagerData:{profession:"librarian",level:1,type:"plains"}}`,
  ...(offers ? [`${him} {${offers.slice(1)}}`] : []))
/** Until the game here knows of him: a server that stands still tells late. */
const seen = async (profession = '*') => { if (!(await until(() => world.entities({ type: 'villager', range: 10 }).some((v) => profession === '*' || v.profession === profession), 600))) throw new Error('no villager came') }
const cell = () => command('fill 202 101 199 204 103 201 glass hollow', 'fill 203 101 200 203 102 200 air', 'setblock 202 101 200 lectern', 'setblock 202 102 200 air')
await arena({ emerald: 64, book: 4, iron_axe: 1 })
cell()
await tick(5)
villager(',Offers:{Recipes:[{buy:{id:"emerald",count:9},buyB:{id:"book",count:1},sell:{id:"enchanted_book",count:1,components:{"stored_enchantments":{"mending":1}}},maxUses:12,xp:1}]}')
await seen('librarian')
await check('keeps a librarian who has the book', async () => {
  const t = await scripts.call('librarian', { rolls: 5 })
  // What was left of the payment comes back when the menu closes.
  await until(() => inventory.count('emerald') === 55, 60)
  return t?.cost.count === 9 && inventory.count('enchanted_book') === 1 && inventory.count('emerald') === 55 || [t, inventory.items()]
})
await arena({ emerald: 64, book: 4, iron_axe: 1 })
command('tick rate 60')
cell()
await tick(5)
command('summon villager 203.5 101 200.5 {attributes:[{id:"movement_speed",base:0}]}')
await seen()
await check('rolls another when he has not', async () => {
  const t = await scripts.call('librarian', { rolls: 4, price: 1 })
  await tick(10)
  return t === null && world.block(at(202, 101, 200)).startsWith('lectern') || [t, world.block(at(202, 101, 200)), inventory.items(), world.entities({ range: 10 }).map((e) => [e.type, e.profession])]
})

await arena({ emerald: 64, book: 4, iron_axe: 1 })
cell()
await tick(5)
command('summon villager 203.5 101 200.5 {attributes:[{id:"movement_speed",base:0}]}', 'gamerule block_drops false')
await seen()
await check('waits for a lectern that drops late', async () => {
  const lectern = at(202, 101, 200)
  const rolled = scripts.call('librarian', { rolls: 2, price: 1 })
  const mined = await until(() => !world.is(lectern, 'lectern'), 1200)
  await tick(60)
  command('gamerule block_drops true', 'summon item 202.5 101.2 200.5 {Item:{id:"minecraft:lectern",count:1}}')
  const t = await rolled
  return mined && t === null && world.is(lectern, 'lectern') || [mined, t, world.block(lectern), inventory.count('lectern')]
})

command('gamerule block_drops true', 'tick rate 20')
await arena()
await check('commands start, list and stop', async () => {
  command('psycho run guard')
  await tick(4)
  const on = state('guard')
  command('psycho list', 'psycho stop guard')
  await tick(4)
  return on !== null && on !== 'stopped' && state('guard') === 'stopped' || [on, state('guard')]
})
await check('one started by itself in this world', () => state('test/auto') === 'done' || state('test/auto'))
await check('highlights do not fail', async () => {
  ui.highlight([at(203, 100, 203), at(204, 100, 203)], { color: '#ff0000', seconds: 2, label: 'here' })
  await tick(5)
  return true
})
await check('an error names its line', async () => { const e = await error(() => scripts.call('nothing')); return e.startsWith('NoScript') || e })
await arena()
done()
