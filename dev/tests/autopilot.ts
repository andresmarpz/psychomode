// Jobs on a small base of their own: getting materials and sorting chests, stopped on the way, and nothing lost.
// @background
import { check, done } from './test/check.ts'
import { carried, findChests, plus, stock, survey } from './base.ts'

// ---------- a base at 400 100 400 with two storage areas, a sand pit, a rock and trees ----------
const cmd = async (c: string) => { player.command(c); await tick(1) }
await cmd('gamerule spawn_mobs false'); await cmd('gamerule advance_time false'); await cmd('time set noon'); await cmd('weather clear'); await cmd('difficulty normal'); await cmd('gamemode creative')
await cmd('tp @s 410.5 102 410.5 0 0'); await tick(60)
await cmd('kill @e[type=!player]')
for (const y of [90, 101]) await cmd(`fill 395 ${y} 395 450 ${y + 10} 430 air`)
await cmd('fill 395 112 395 450 122 430 air'); await cmd('fill 395 88 395 450 99 430 stone'); await cmd('fill 395 100 395 450 100 430 grass_block')
// storage: 400..412
await cmd('fill 400 100 400 412 100 412 oak_planks')
const chest = async (x: number, y: number, z: number, block: string, items: Record<string, number>) => {
  await cmd(`setblock ${x} ${y} ${z} ${block}`)
  let slot = 0
  for (const [id, n] of Object.entries(items)) for (let left = n; left > 0; left -= 64) await cmd(`item replace block ${x} ${y} ${z} container.${slot++} with ${id} ${Math.min(64, left)}`)
}
await chest(400, 101, 402, 'chest[facing=east]', { oak_log: 40, birch_log: 20, cobblestone: 128, dirt: 100 })
await chest(400, 101, 404, 'chest[facing=east]', { raw_iron: 45, coal: 12, redstone: 30, bread: 10 })
await chest(400, 101, 406, 'barrel[facing=east]', { iron_ingot: 7, string: 20, wheat_seeds: 30, stick: 3, stone: 20 })
await chest(400, 102, 406, 'barrel[facing=east]', { cobblestone: 64, gravel: 40, oak_planks: 5 })
await cmd('setblock 404 101 400 chest[facing=south,type=right]'); await chest(405, 101, 400, 'chest[facing=south,type=left]', { white_wool: 30, stone_pickaxe: 1 })
await chest(408, 101, 400, 'chest[facing=south]', {}); await chest(410, 101, 400, 'chest[facing=south]', {})
await cmd('setblock 412 101 404 crafting_table'); for (const z of [406, 407, 408]) await cmd(`setblock 412 101 ${z} furnace[facing=west]`)
// a second storage area
await cmd('fill 402 100 416 408 100 420 spruce_planks'); await chest(403, 101, 419, 'barrel[facing=north]', {}); await chest(405, 101, 419, 'barrel[facing=north]', {})
// gather: 420..445
await cmd('fill 420 98 402 428 100 410 sand'); await cmd('fill 432 101 400 442 104 408 stone')
for (const [x, z] of [[422, 420], [428, 422], [434, 419], [440, 423]]) await cmd(`place feature oak ${x} 101 ${z}`)
await cmd('kill @e[type=item]'); await cmd('clear @s'); await cmd('tp @s 406.5 101 409.5 180 0')
for (const i of ['iron_sword', 'cooked_beef 16', 'torch 5', 'iron_axe']) await cmd('give @s ' + i)
await cmd('spawnpoint @s 406 101 409'); await cmd('item replace entity @s armor.chest with iron_chestplate'); await cmd('item replace entity @s weapon.offhand with shield'); await cmd('gamemode survival'); await cmd('effect give @s saturation 1 10'); await tick(20)
for (const k in memory.get()) if (/^(chest|furnace|ground|job|areas|helpers)/.test(k)) memory.set(k)
memory.set('areas', [{ name: 'store', use: 'storage', dimension: 'overworld', from: { x: 399, y: 100, z: 399 }, to: { x: 413, y: 104, z: 413 } }, { name: 'vault', use: 'storage', dimension: 'overworld', from: { x: 402, y: 100, z: 415 }, to: { x: 408, y: 104, z: 420 } }, { name: 'quarry', use: 'gather', dimension: 'overworld', from: { x: 418, y: 98, z: 398 }, to: { x: 445, y: 112, z: 428 } }])

const sorted = (c: Record<string, number>) => JSON.stringify(Object.entries(c).filter(([, n]) => n > 0).sort())
/** Runs a job, stops it a few times on the way, and starts it again as it was. */
async function job(name: string, args: Record<string, any>, stops: number[]) {
  const state = () => scripts.list().find((s) => s.name === name)?.state
  for (const after of [...stops, 1e6]) {
    scripts.run(name, { ...args, go: 'yes' })
    await until(() => !['running', 'waiting', 'paused'].includes(state() ?? ''), after)
    if (after < 1e6) { scripts.stop(name); await tick(5) }
  }
  return memory.get(`job ${name}`)
}

await check('gets materials: crafts, smelts and digs, and keeps what is the player\'s', async () => {
  const mine = sorted(carried()), j = await job('materials', { items: '1 hopper, 16 glass, 12 oak_stairs, 4 lantern, 1 white_bed', into: 'vault' }, [300, 500])
  await survey(0)
  const s = stock('vault')
  return s.hopper === 1 && s.glass === 16 && s.oak_stairs === 12 && s.lantern === 4 && s.white_bed === 1 && j.state === 'done' && sorted(carried()) === mine || [j, s, carried()]
})
await check('takes its own furnaces away again', async () => (await world.find('furnace', { range: 60, limit: 30 })).length === 3 && !world.entities({ type: 'item', range: 60 }).length)

// ---------- a mess: like next to special ones, loose stacks, a full chest ----------
player.command('gamemode creative')
await tick(5)
const put = (p: string, slot: number, what: string) => cmd(`item replace block ${p} container.${slot} with ${what}`)
const A = '408 101 400', B = '410 101 400', C = '405 101 400', D = '403 101 419'
const junk = ['dirt 7', 'gravel 33', 'raw_iron 12', 'bread 5', 'diamond 3', 'oak_planks 40', 'redstone 9', 'dirt 11', 'gravel 20', 'bread 13', 'cobblestone 64', 'dirt 64', 'string 3', 'bone 8', 'egg 9', 'dirt 1', 'iron_ingot 17', 'glass 30', 'white_wool 12', 'wheat_seeds 40', 'dirt 2', 'coal 21', 'gold_ingot 4', 'cooked_beef 31', 'rotten_flesh 9', 'gravel 1', 'dirt 3']
for (let i = 0; i < 27; i++) await put(A, i, junk[i])
const odd = ['enchanted_book[stored_enchantments={mending:1}]', 'enchanted_book[stored_enchantments={sharpness:5}]', 'enchanted_book[stored_enchantments={mending:1}]', 'iron_sword', 'iron_sword[enchantments={sharpness:3}]', 'iron_sword[custom_name="Old Tom",damage=40]', 'potion[potion_contents={potion:"strong_healing"}] 1', 'potion[potion_contents={potion:"swiftness"}] 1', 'shulker_box[container=[{slot:0,item:{id:"diamond",count:5}}]]', 'white_shulker_box', 'filled_map[map_id=1]', 'filled_map[map_id=2]', 'iron_pickaxe[damage=100]', 'iron_pickaxe', 'ender_pearl 16', 'ender_pearl 7']
for (let i = 0; i < odd.length; i++) await put(B, i, odd[i])
for (let i = 0; i < 30; i += 3) await put(C, i, 'dirt 5')
await put(D, 4, 'iron_ore 20'); await put(D, 9, 'bread 40')
player.command('gamemode survival')
await tick(5)
await survey(0)
await check('sorts chests by rules and loses nothing', async () => {
  const all = sorted(plus(stock(), carried())), j = await job('organise', { rules: '2 stacks food: 410 101 400; enchanted_book mending: 410 101 400; ores: vault; blocks: near crafting_table; tools, weapons: 400 101 404; rest: store' }, [100, 160])
  await survey(0)
  const after = sorted(plus(stock(), carried())), ores = Object.keys(stock('vault')), at = (x: number, z: number) => (findChestsNow.find((c) => c.x === x && c.z === z)?.items ?? {}) as Record<string, number>
  const findChestsNow = await findChests()
  return after === all && ores.includes('raw_iron') && !ores.includes('hopper') && at(410, 400)['enchanted_book mending 1'] === 2 && at(400, 404)['iron_sword "Old Tom"'] === 1 && j.note === 'All is where it should be' || [j, all, after, ores]
})
await check('gives its result to who called it', async () => { const r = await scripts.call('organise', { rules: 'rest: store, vault', go: 'show' }); return Object.keys(r?.chests ?? {}).length > 0 || r })
await check('leaves no guard behind', () => !['running', 'waiting'].includes(scripts.list().find((s) => s.name === 'guard')?.state ?? ''))
player.command('tp @s 200.5 101 200.5')
done()
