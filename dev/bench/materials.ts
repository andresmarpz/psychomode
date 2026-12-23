// How long it takes to get a mixed list from chests, by crafting, smelting and digging.
// @background
const LIST = '2 hopper, 32 glass, 24 oak_stairs, 48 smooth_stone, 8 lantern, 2 white_bed'
const cmd = async (c: string) => { player.command(c); await tick(1) }
const area = (name: string, use: string, from: number[], to: number[]) => ({ name, use, dimension: 'overworld', from: { x: from[0], y: from[1], z: from[2] }, to: { x: to[0], y: to[1], z: to[2] } })
const chest = async (x: number, z: number, items: Record<string, number>) => {
  await cmd(`setblock ${x} 101 ${z} chest[facing=south]`)
  let slot = 0
  for (const [id, n] of Object.entries(items)) for (let left = n; left > 0; left -= 64) await cmd(`item replace block ${x} 101 ${z} container.${slot++} with ${id} ${Math.min(64, left)}`)
}

// ---------- a room with chests, a table and three furnaces; a sand pit, a rock and trees, at 600 100 400 ----------
for (const c of ['gamerule spawn_mobs false', 'gamerule advance_time false', 'time set noon', 'weather clear', 'gamemode creative', 'tp @s 620.5 112 410.5 0 0']) await cmd(c)
if (!(await until(() => world.loaded({ x: 595, y: 100, z: 395 }) && world.loaded({ x: 650, y: 100, z: 430 }), 200))) throw new Error('the arena is not loaded')
await tick(40)
for (const y of [101, 112]) await cmd(`fill 595 ${y} 395 650 ${y + 10} 430 air`)
await cmd('fill 595 94 395 650 99 430 stone'); await cmd('fill 595 100 395 650 100 430 grass_block'); await cmd('fill 600 100 400 612 100 412 oak_planks')
const stock: Record<string, number>[] = [{ oak_log: 40, birch_log: 20, dirt: 100 }, { raw_iron: 45, coal: 24 }, { iron_ingot: 7, string: 20, stick: 3 }, { white_wool: 30, gravel: 64 }, {}, {}]
for (const [i, items] of stock.entries()) await chest(600 + i * 2, 400, items)
await cmd('setblock 612 101 404 crafting_table')
for (const z of [406, 407, 408]) await cmd(`setblock 612 101 ${z} furnace[facing=west]`)
await cmd('fill 620 98 402 628 100 410 sand'); await cmd('fill 632 101 400 642 104 408 stone')
for (const [x, z] of [[622, 420], [628, 422], [634, 419], [640, 423]]) await cmd(`place feature oak ${x} 101 ${z}`)
for (const c of ['kill @e[type=!player]', 'clear @s', 'tp @s 606.5 101 408.5 180 0', 'spawnpoint @s 606 101 408', 'give @s iron_sword', 'give @s iron_axe', 'give @s cooked_beef 16', 'gamemode survival', 'effect give @s instant_health 1 10', 'effect give @s saturation 1 10']) await cmd(c)
await tick(20)
for (const k in memory.get()) if (/^(chest|furnace|ground|job|helpers)/.test(k)) memory.set(k)
memory.set('areas', [area('store', 'storage', [599, 100, 399], [613, 104, 413]), area('quarry', 'gather', [618, 98, 398], [645, 112, 428])])

// ---------- the job ----------
let opened = 0, deaths = 0
on('menu', (m) => { if (m.open) opened++ })
on('death', () => { deaths++ })
const begun = ticks(), clock = Date.now()
const error = await scripts.call('materials', { items: LIST, go: 'yes' }).then(() => '', (e) => `, ${e.name}: ${e.message}`)
const seconds = (ticks() - begun) / 20, clocked = (ticks() - begun) * 50 / (Date.now() - clock)
let got = 0, needed = 0
const chests = Object.values(memory.get()).filter((v) => v?.seen && v.items)
for (const part of LIST.split(', ')) {
  const [n, id] = part.split(' ')
  needed += +n
  got += Math.min(+n, chests.reduce((sum, c) => sum + (c.items[id] ?? 0), 0))
}
console.log(`BENCH materials: ${got} of ${needed}, ${seconds.toFixed(0)} s, ${deaths} deaths, ${opened} menus opened, clock ${clocked.toFixed(1)}x${error}`)
