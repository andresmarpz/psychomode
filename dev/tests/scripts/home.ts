// @library
// A small base to test whole jobs on: two storage areas, furnaces, and an area to gather in.
export const cmd = async (c: string) => { player.command(c); await tick(1) }
/** Builds it at 400 100 400, all as it was, and puts the player there. */
export async function home() {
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
}

export const sorted = (c: Record<string, number>) => JSON.stringify(Object.entries(c).filter(([, n]) => n > 0).sort())
/** Runs a job, stops it a few times on the way, and starts it again as it was. */
export async function job(name: string, args: Record<string, any>, stops: number[]) {
  const state = () => scripts.list().find((s) => s.name === name)?.state
  for (const after of [...stops, 1e6]) {
    scripts.run(name, { ...args, go: 'yes' })
    await until(() => !['running', 'waiting', 'paused'].includes(state() ?? ''), after)
    if (after < 1e6) { scripts.stop(name); await tick(5) }
  }
  return memory.get(`job ${name}`)
}
