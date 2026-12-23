// How long it takes to put a mess in eight chests in order, and that nothing is lost.
// @background
const RULES = '2 stacks food: near furnace; ores: vault; wood, blocks: near crafting_table; rest: store'
const cmd = async (c: string) => { player.command(c); await tick(1) }
const area = (name: string, from: number[], to: number[]) => ({ name, use: 'storage', dimension: 'overworld', from: { x: from[0], y: from[1], z: from[2] }, to: { x: to[0], y: to[1], z: to[2] } })
/** The same numbers each time. */
let seed = 7
const some = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n }

// ---------- two rooms with chests, at 600 100 500 ----------
for (const c of ['gamerule spawn_mobs false', 'gamerule advance_time false', 'time set noon', 'weather clear', 'gamemode creative', 'tp @s 606.5 112 510.5 0 0']) await cmd(c)
if (!(await until(() => world.loaded({ x: 595, y: 100, z: 495 }) && world.loaded({ x: 620, y: 100, z: 525 }), 200))) throw new Error('the arena is not loaded')
await tick(40)
await cmd('fill 595 101 495 620 112 525 air'); await cmd('fill 595 96 495 620 100 525 oak_planks')
const spots = [[600, 500], [602, 500], [604, 500], [606, 500], [608, 500], [610, 500], [602, 519], [605, 519]]
for (const [x, z] of spots) await cmd(`setblock ${x} 101 ${z} ${z === 500 ? 'chest[facing=south]' : 'barrel[facing=north]'}`)
await cmd('setblock 612 101 500 crafting_table'); await cmd('setblock 598 101 500 furnace[facing=south]')
const KINDS = ['dirt', 'gravel', 'cobblestone', 'oak_planks', 'oak_log', 'glass', 'raw_iron', 'coal', 'iron_ingot', 'gold_ingot', 'diamond', 'bread', 'cooked_beef', 'carrot', 'string', 'bone', 'rotten_flesh', 'wheat_seeds', 'egg', 'white_wool']
let all = 0
for (const [x, z] of spots) for (let slot = 0; slot < 9; slot++) {
  const n = 1 + some(16)
  all += n
  await cmd(`item replace block ${x} 101 ${z} container.${slot * 2} with ${KINDS[some(KINDS.length)]} ${n}`)
}
for (const c of ['kill @e[type=!player]', 'clear @s', 'tp @s 606.5 101 509.5 180 0', 'spawnpoint @s 606 101 509', 'give @s iron_sword', 'gamemode survival', 'effect give @s instant_health 1 10', 'effect give @s saturation 1 10']) await cmd(c)
await tick(20)
for (const k in memory.get()) if (/^(chest|furnace|ground|job|helpers|organise)/.test(k)) memory.set(k)
memory.set('areas', [area('store', [597, 100, 499], [613, 104, 503]), area('vault', [600, 100, 516], [608, 104, 520])])

// ---------- the job ----------
let opened = 0, deaths = 0
on('menu', (m) => { if (m.open) opened++ })
on('death', () => { deaths++ })
const begun = ticks(), clock = Date.now()
const error = await scripts.call('organise', { rules: RULES, go: 'yes' }).then(() => '', (e) => `, ${e.name}: ${e.message}`)
const seconds = (ticks() - begun) / 20, clocked = (ticks() - begun) * 50 / (Date.now() - clock)
let left = 0
for (const c of Object.values(memory.get()).filter((v) => v?.seen && v.items)) for (const n of Object.values(c.items as Record<string, number>)) left += n
console.log(`BENCH organise: ${memory.get('job organise')?.note}; ${left} of ${all} items there, ${seconds.toFixed(0)} s, ${deaths} deaths, ${opened} menus opened, clock ${clocked.toFixed(1)}x${error}`)
