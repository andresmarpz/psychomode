// How long it takes to harvest a field and plant it again: 9 by 18, with water in the middle.
// @background
const cmd = async (c: string) => { player.command(c); await tick(1) }
const area = (name: string, use: string, from: number[], to: number[]) => ({ name, use, dimension: 'overworld', from: { x: from[0], y: from[1], z: from[2] }, to: { x: to[0], y: to[1], z: to[2] } })
for (const c of ['gamerule spawn_mobs false', 'gamerule advance_time false', 'gamerule random_tick_speed 0', 'time set noon', 'weather clear', 'gamemode creative', 'tp @s 610.5 112 710.5 0 0']) await cmd(c)
if (!(await until(() => world.loaded({ x: 595, y: 100, z: 695 }) && world.loaded({ x: 630, y: 100, z: 725 }), 200))) throw new Error('the field is not loaded')
await tick(40)
await cmd('kill @e[type=!player]')
await cmd('fill 595 101 695 630 112 725 air'); await cmd('fill 595 96 695 630 99 725 stone'); await cmd('fill 595 100 695 630 100 725 grass_block')
for (const x of [604, 613]) {
  await cmd(`fill ${x} 100 700 ${x + 8} 100 708 farmland[moisture=7]`); await cmd(`fill ${x} 101 700 ${x + 8} 101 708 wheat[age=7]`)
  await cmd(`setblock ${x + 4} 101 704 air`); await cmd(`setblock ${x + 4} 100 704 water`)
}
await cmd('setblock 600 101 704 chest[facing=east]')
for (const c of ['kill @e[type=item]', 'clear @s', 'tp @s 602.5 101 704.5 -90 0', 'give @s iron_sword', 'gamemode survival', 'effect give @s instant_health 1 10', 'effect give @s saturation 1 10']) await cmd(c)
await tick(20)
for (const k in memory.get()) if (/^(chest|furnace|ground|job|helpers|keeper|replant)/.test(k)) memory.set(k)
memory.set('areas', [area('store', 'storage', [599, 100, 703], [601, 102, 705]), area('field', 'farm', [604, 101, 700], [621, 102, 708])])

let deaths = 0
on('death', () => { deaths++ })
const begun = ticks(), clock = Date.now()
const result = await scripts.call('keeper', { once: true, go: 'yes' }).catch((e) => ({ well: false, trouble: `${e.name}: ${e.message}` })) as { well: boolean; trouble: string }
const seconds = (ticks() - begun) / 20
const count = (y: number, test: (s: string) => boolean) => { const r = region({ x: 604, y, z: 700 }, { x: 621, y, z: 708 }); let n = 0; for (const i of r.data) if (test(r.palette[i])) n++; return n }
console.log(`BENCH fields: ${count(101, (s) => s === 'wheat[age=0]')} of 160 harvested and planted, ${count(100, (s) => s.startsWith('farmland'))} of 160 farmland left, ${world.entities({ type: 'item', range: 40 }).length} drops lying, ${seconds.toFixed(0)} s, ${deaths} deaths, clock ${(seconds * 1000 / (Date.now() - clock)).toFixed(1)}x${result.trouble ? `, ${result.trouble}` : ''}`)
await cmd('gamerule random_tick_speed 3')