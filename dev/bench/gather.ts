// What a new player tries first: 12 cobblestone in six places on land, as the world made them, with a record of each
// tick before the character was hurt. Every place is put back as it was.
// @param block text stone What to gather
// @param item text cobblestone The item it gives; empty when not named
// @param count number 12 How many
// @param dig boolean false May dig its way there
// @param places number 6 In how many places
// @param seconds number 120 How long it may take in each
// @param label text now What to call this run
// @background
import { command } from './test/check.ts'

// On land all of them, and always from the same block.
const spots = [[3011, 94, 2993], [-3990, 127, 2507], [2501, 70, -5005], [6005, 68, 505], [-3988, 136, 2510], [6000, 68, 497]].slice(0, args.places)
const ends: string[] = []
let changed: (Pos & { before: string })[] = [], record: string[] = [], recording = false, hurt = 0, falls = 0
on('block', (b) => { if (recording) changed.push({ x: b.x, y: b.y, z: b.z, before: b.before.state }) })
const job = () => scripts.list().find((s) => s.name === 'gather')
on('hurt', (h) => {
  if (!recording) return
  hurt += h.lost
  const near = world.entities({ hostile: true, range: 12 }).map((e) => `${e.type} ${e.distance.toFixed(1)}`).join(', ')
  console.log(`HURT ${h.lost} to ${h.health}; hostile: ${near || 'none'}\n${record.slice(-25).join('\n')}`)
})
every(1, () => {
  if (!recording) return
  const s = player.state(), b = s.at, at = (y: number) => world.block({ ...b, y: b.y + y })
  record.push(`${ticks()} ${s.x.toFixed(2)} ${s.y.toFixed(2)} ${s.z.toFixed(2)} vy ${s.motion.y.toFixed(2)}${s.onGround ? ' ground' : ''}${s.inWater ? ` water ${s.air}` : ''} hp ${s.health} food ${s.food} | ${at(-1)} ${at(0)} ${at(1)} ${at(2)}`)
  if (record.length > 60) record.shift()
})
const have = () => args.item ? inventory.count(args.item) : inventory.items().filter((i) => !/_pickaxe|_axe|_shovel|bread|_sapling|stick/.test(i.id)).reduce((n, i) => n + i.count, 0)
const firsts: number[] = [], alls: number[] = []
for (const [x, y, z] of spots) {
  container.close()
  if (player.state().dead) { player.respawn(); await tick(20) }
  command('gamemode spectator', `tp @s ${x} 150 ${z}`, 'difficulty peaceful', 'time set noon', 'weather clear', 'gamerule advance_time false', 'clear @s', 'effect clear @s')
  await until(() => [-48, 0, 48].every((a) => [-48, 0, 48].every((b) => world.loaded({ x: x + a, y: 60, z: z + b }))), 600)
  await tick(60)
  command(`tp @s ${x}.5 ${y} ${z}.5`, 'gamemode survival', 'effect give @s instant_health 1 10', 'effect give @s saturation 1 10', 'give @s stone_pickaxe', 'give @s bread 8', 'difficulty normal')
  await until(() => player.state().onGround && inventory.count('bread') === 8 && player.state().health === 20, 200)
  await tick(20)
  changed = []; record = []; hurt = 0
  const from = player.state().at, begun = ticks()
  recording = true
  scripts.run('gather', { block: args.block, item: args.item, count: args.count, dig: args.dig, builds: 'no' })
  let first = 0, all = 0
  await until(() => {
    const n = have()
    if (n && !first) first = ticks() - begun
    if (n >= args.count && !all) all = ticks() - begun
    return all || player.state().dead || !['running', 'waiting', 'paused'].includes(job()?.state ?? '')
  }, args.seconds * 20)
  recording = false
  const j = job(), got = have(), s = player.state()
  const how = ['running', 'waiting', 'paused'].includes(j?.state ?? '') && !all ? 'out of time' : j?.state
  scripts.stop('gather')
  firsts.push(first ? first / 20 : args.seconds); alls.push(all ? all / 20 : args.seconds)
  ends.push(`${x} ${y} ${z}: ${got} of ${args.count}, first ${first ? (first / 20).toFixed(0) : '-'} s, all ${all ? (all / 20).toFixed(0) : '-'} s, ended after ${((ticks() - begun) / 20).toFixed(0)} s ${how}, hurt ${hurt}${s.dead ? ', died' : ''}, from ${from.x} ${from.y} ${from.z} (${world.biome(from)}) status "${j?.status ?? ''}"`)
  // Everything back as it was, so that another run finds the same.
  command('gamemode spectator')
  await tick(5)
  for (const [i, b] of changed.reverse().entries()) { command(`setblock ${b.x} ${b.y} ${b.z} ${b.before}`); if (i % 40 === 39) await tick(2) }
  await tick(10)
  command('kill @e[type=item,distance=..80]')
  await tick(10)
}
for (const e of ends) console.log(`GATHER ${args.label} ${e}`)
const mean = (l: number[]) => (l.reduce((a, b) => a + b, 0) / l.length).toFixed(0)
console.log(`BENCH gather ${args.label}: ${args.block}${args.dig ? ', dig' : ''}: ${alls.filter((a) => a < args.seconds).length} of ${spots.length} places, first after ${mean(firsts)} s, all after ${mean(alls)} s on average (${args.seconds} when never)`)