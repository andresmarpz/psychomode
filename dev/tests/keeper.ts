// The keeper on a small base of its own: wishes, a field, furnaces and an order, stopped on the way, and resting.
// @background
import { check, done } from './test/check.ts'
import { carried, findChests, plus, stock, survey } from './base.ts'

const cmd = async (c: string) => { player.command(c); await tick(1) }
const area = (name: string, use: string, from: number[], to: number[]) => ({ name, use, dimension: 'overworld', from: { x: from[0], y: from[1], z: from[2] }, to: { x: to[0], y: to[1], z: to[2] } })
const fill = async (x: number, y: number, z: number, items: Record<string, number>, first = 0) => {
  let slot = first
  for (const [id, n] of Object.entries(items)) for (let left = n; left > 0; left -= 64) await cmd(`item replace block ${x} ${y} ${z} container.${slot++} with ${id} ${Math.min(64, left)}`)
}
// ---------- a base at 600 100 600: a hall with chests, a pantry, and a field with a ditch and a fence ----------
for (const c of ['gamerule spawn_mobs false', 'gamerule advance_time false', 'gamerule random_tick_speed 0', 'time set noon', 'weather clear', 'difficulty normal', 'gamemode creative', 'tp @s 610.5 112 612.5 0 0']) await cmd(c)
if (!(await until(() => world.loaded({ x: 595, y: 100, z: 595 }) && world.loaded({ x: 630, y: 100, z: 630 }), 200))) throw new Error('the base is not loaded')
await tick(40)
await cmd('kill @e[type=!player]')
// The server refuses to fill what it has not loaded yet, and the client can't see that: again until the ground is there.
for (let i = 0; ; i++) {
  await cmd('fill 595 101 595 635 112 635 air'); await cmd('fill 595 96 595 635 99 635 stone'); await cmd('fill 595 100 595 635 100 635 grass_block'); await cmd('fill 600 100 600 612 100 608 oak_planks')
  if (await until(() => [595, 635].every((x) => [595, 635].every((z) => world.is({ x, y: 100, z }, 'grass_block') && world.is({ x, y: 96, z }, 'stone') && world.is({ x, y: 101, z }, 'air'))) && world.is({ x: 606, y: 100, z: 604 }, 'oak_planks'), 40)) break
  if (i === 30) throw new Error('the base has no ground')
}
for (const x of [600, 602, 604, 606, 608]) await cmd(`setblock ${x} 101 600 chest[facing=south]`)
await cmd('setblock 600 101 608 barrel[facing=up]')
await fill(600, 101, 600, { oak_log: 40, dirt: 30, wheat_seeds: 10 }); await fill(602, 101, 600, { coal: 40, raw_iron: 24 }); await fill(604, 101, 600, { beef: 20, porkchop: 14, torch: 20 })
await cmd('setblock 612 101 602 crafting_table'); for (const z of [604, 605]) await cmd(`setblock 612 101 ${z} furnace[facing=west]`)
await cmd('item replace block 612 101 604 container.2 with glass 12')
await cmd('fill 616 100 600 624 100 608 farmland[moisture=7]'); await cmd('fill 616 100 604 624 100 604 water')
await cmd('fill 616 101 600 624 101 603 wheat[age=7]'); await cmd('fill 616 101 605 624 101 607 carrots[age=7]'); await cmd('fill 616 101 608 624 101 608 wheat[age=3]'); await cmd('fill 620 101 601 621 101 601 air')
for (const c of ['kill @e[type=item]', 'clear @s', 'tp @s 606.5 101 604.5 180 0', 'spawnpoint @s 606 101 604', 'give @s iron_sword', 'give @s cooked_beef 16', 'give @s carrot 5', 'gamemode survival', 'effect give @s instant_health 1 10', 'effect give @s saturation 1 10']) await cmd(c)
await tick(20)
for (const k in memory.get()) if (/^(chest|furnace|ground|job|helpers|keeper|replant)/.test(k)) memory.set(k)
memory.set('areas', [area('hall', 'storage', [599, 100, 599], [613, 104, 607]), area('pantry', 'storage', [600, 101, 608], [600, 101, 608]), area('field', 'farm', [616, 101, 600], [624, 102, 608])])

const WISHES = '20 cooked food: pantry; 1 stack torches: 606 101 600; 8 iron: 608 101 600'
const state = () => scripts.list().find((s) => s.name === 'keeper')?.state ?? ''
/** By its own status: what is in memory may be from the run before. */
const rests = () => state() === 'running' && /All is well; looks/.test(scripts.list().find((s) => s.name === 'keeper')?.status ?? '')
const goes = () => ['running', 'waiting', 'paused'].includes(state())
const chest = async (x: number, z: number) => (await findChests()).find((c) => c.x === x && c.z === z)?.items ?? {}
const count = (from: Pos, to: Pos, test: (s: string) => boolean) => { const r = region(from, to); let n = 0; for (const i of r.data) if (test(r.palette[i])) n++; return n }
const field = (test: (s: string) => boolean, y = 101) => count({ x: 616, y, z: 600 }, { x: 624, y, z: 608 }, test)
const mine = JSON.stringify(Object.entries(carried()).sort())

await check('fills the wishes, stopped on the way', async () => {
  for (const after of [250, 700, 10000]) {
    scripts.run('keeper', { wishes: WISHES, once: true, go: 'yes', look: 5 })
    await until(() => !goes(), after)
    if (goes() && after < 10000) { scripts.stop('keeper'); await tick(5) }
  }
  await survey(0)
  const p = await chest(600, 608), food = (p.cooked_beef ?? 0) + (p.cooked_porkchop ?? 0) + (p.bread ?? 0), j = memory.get('job keeper')
  return j.state === 'done' && food >= 20 && (await chest(606, 600)).torch >= 64 && (await chest(608, 600)).iron_ingot >= 8 || [j, stock(), p, await chest(606, 600), await chest(608, 600)]
})
await check('harvested the field and planted the same again, the bare places too', () => {
  const all = [field((s) => s === 'wheat[age=0]'), field((s) => s === 'carrots[age=0]'), field((s) => s === 'wheat[age=3]')]
  if (`${all}` === '36,27,9') return true
  const left: string[] = []
  for (let x = 616; x <= 624; x++) for (let z = 600; z <= 608; z++) { const r = region({ x, y: 101, z }, { x, y: 101, z }), s = r.palette[r.data[0]]; if (z !== 604 && !/age=[03]/.test(s)) left.push(`${x} ${z} ${s}`) }
  return [all, left]
})
await check('trampled nothing', () => field((s) => s.startsWith('farmland'), 100) === 72 || field((s) => s.startsWith('farmland'), 100))
await check('took the glass out of the furnace', () => stock().glass === 12 || stock())
await check('kept what is the player\'s, and left nothing lying', () => JSON.stringify(Object.entries(carried()).sort()) === mine && !world.entities({ type: 'item', range: 40 }).length || [mine, carried(), world.entities({ type: 'item', range: 40 }).map((e) => e.item)])
await check('rests, and fills up again what somebody takes out', async () => {
  scripts.run('keeper', { wishes: WISHES, go: 'yes', look: 0.5 })
  await tick(3)
  const rested = await until(rests, 1200)
  await cmd('item replace block 606 101 600 container.0 with air')
  await cmd('give @s emerald 3')
  // Its last note still says that all is well until it has looked: after half a minute by the clock.
  await until(() => !rests(), 4000)
  const again = await until(rests, 2400)
  scripts.stop('keeper')
  await tick(5)
  await survey(0)
  return rested && again && (await chest(606, 600)).torch >= 64 && inventory.count('emerald') === 3 || [rested, again, memory.get('job keeper'), await chest(606, 600), carried()]
})
await check('takes new wishes while it runs, and stays with them when the next make no sense', async () => {
  scripts.run('keeper', { wishes: WISHES, go: 'yes', look: 0.5 })
  await tick(3)
  await until(rests, 1200)
  scripts.send('keeper', 'retarget', { wishes: `${WISHES}; 16 sticks: 604 101 600` })
  await until(() => !rests(), 200)
  await until(rests, 2400)
  const got = ((await chest(604, 600)).stick ?? 0) >= 16
  scripts.send('keeper', 'retarget', { wishes: 'sticks: 604 101 600' })
  await tick(60)
  const on = goes(), wishes = memory.get('job keeper')?.args?.wishes
  scripts.stop('keeper')
  await tick(5)
  return got && on && /16 sticks/.test(wishes) || [got, on, wishes, memory.get('job keeper'), await chest(604, 600)]
})
scripts.stop('guard')
await cmd('gamerule random_tick_speed 3'); await cmd('tp @s 200.5 101 200.5')
done()