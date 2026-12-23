// @name Builder benchmark
// @description Builds a whole schematic from nothing in survival, then compares it block by block.
// @param file text house.nbt File in the schematics folder
// @param cold boolean false In a biome where water freezes
// @param stall number 60 Seconds without a new block that count as stuck
// @param keep boolean true Checkpoints on the way: bench0 to bench3 in turn, and benchstuck where it stops
// @param resume boolean false Go on in a checkpoint that was loaded, instead of from nothing
// @background
import { command } from './test/check.ts'

const file: string = args.file ?? 'house.nbt', patience = (args.stall ?? 60) * 20
const FLOOR = 100, M = 200, R = 24
const FLUID = ['water', 'lava', 'bubble_column']
const each = (n: number, fn: (x: number, z: number) => void) => { for (let x = -n; x < n; x += 16) for (let z = -n; z < n; z += 16) fn(M + x, M + z) }

// ---------- a floor of stone with a pool and chests in it, and nothing else ----------
container.close()
scripts.stop('schematic')
await tick(3)
if (player.state().dead) { player.respawn(); await tick(20) }
// What is not loaded can't be cleared, and after a death it is somewhere else.
if (!args.resume) command('gamemode spectator', `tp @s ${M}.5 ${FLOOR + 1} ${M}.5`)
await until(() => (!!args.resume || Math.abs(player.pos().x - M) < 2) && world.loaded({ x: M - R, y: FLOOR, z: M - R }) && world.loaded({ x: M + R, y: FLOOR, z: M + R }), 400)
await tick(40)
if (!args.resume) command('difficulty peaceful', 'gamerule advance_time false', 'gamerule spawn_mobs false', 'time set noon', 'weather clear', 'gamemode spectator', `tp @s ${M}.5 ${FLOOR + 1} ${M}.5`, 'effect clear @s', 'clear @s')
const corners = [-R, 0, R - 1].flatMap((x) => [-R, 0, R - 1].map((z) => ({ x: M + x, y: FLOOR, z: M + z })))
for (let i = 0; !args.resume; i++) {
  each(R, (x, z) => {
    for (let y = FLOOR + 1; y < FLOOR + 65; y += 32) command(`fill ${x} ${y} ${z} ${x + 15} ${y + 31} ${z + 15} air`)
    for (let y = FLOOR - 8; y < FLOOR + 65; y += 32) command(`fillbiome ${x} ${y} ${z} ${x + 15} ${y + 31} ${z + 15} ${args.cold ? 'snowy_plains' : 'plains'}`)
    command(`fill ${x} ${FLOOR - 5} ${z} ${x + 15} ${FLOOR} ${z + 15} stone`)
  })
  if (await until(() => corners.every((p) => world.is(p, 'stone') && world.is({ ...p, y: FLOOR + 1 }, 'air')), 60)) break
  if (i === 30) throw new Error('there is no floor')
}
const sized = await schematic.open({ file, at: { x: 0, y: 0, z: 0 } })
const wide = (k: 'x' | 'z') => Math.floor((sized.from[k] + sized.to[k]) / 2)
const at = { x: M - wide('x'), y: FLOOR + 1 - sized.from.y, z: M - wide('z') }
const plan = await schematic.open({ file, at })
const sources = new Set(schematic.todo(plan, { limit: 100000, extra: false, fluid: true }).blocks.map((b) => `${b.x} ${b.y} ${b.z}`))
const edge = M - R + 2
if (!args.resume) command(`fill ${edge} ${FLOOR} ${edge} ${edge + 2} ${FLOOR} ${edge + 2} water`)

// ---------- what it takes, in chests, and only tools and food at hand ----------
const chests: Pos[] = []
let slot = 27
function store(id: string, count: number) {
  const stack = inventory.about(id).stack
  for (let left = count; left > 0; left -= stack, slot++) {
    if (slot === 27) {
      const c = { x: edge + 6 + 2 * chests.length, y: FLOOR + 1, z: edge }
      chests.push(c)
      if (!args.resume) command(`setblock ${c.x} ${c.y} ${c.z} barrel[facing=up]`)
      slot = 0
    }
    const c = chests[chests.length - 1]
    if (!args.resume) command(`item replace block ${c.x} ${c.y} ${c.z} container.${slot} with ${id} ${Math.min(stack, left)}`)
  }
}
for (const [id, n] of Object.entries(plan.materials)) if (id !== 'water_bucket') store(id, n)
if (plan.materials.water_bucket) store('bucket', 4)
store('dirt', 320)
const row = { from: { x: edge + 5, y: FLOOR, z: edge - 1 }, to: { x: edge + 7 + 2 * chests.length, y: FLOOR + 3, z: edge + 1 } }
memory.set('areas', [...memory.get('areas', []).filter((a: any) => a.name !== 'bench'), { name: 'bench', use: 'storage', dimension: 'overworld', ...row }])
await tick(20)
if (!args.resume) {
  command('kill @e[type=item]', `tp @s ${M}.5 ${FLOOR + 1} ${edge + 4}.5 0 0`, 'effect give @s instant_health 1 10', 'effect give @s saturation 1 10', 'gamemode survival')
  for (const i of ['diamond_pickaxe', 'diamond_shovel', 'diamond_axe', 'shears', 'cooked_beef 32']) command(`give @s ${i}`)
  await until(() => player.state().onGround && inventory.count('cooked_beef') === 32, 100)
}
await tick(20)

// ---------- the job, with a record of its last ticks ----------
let deaths = 0
const record: string[] = []
const near = (n: number) => n.toFixed(2)
function look() {
  const s = player.state(), b = s.block
  const around = [-1, 0, 1, 2].map((y) => world.state({ ...b, y: b.y + y }).replace('minecraft:', ''))
  record.push(`${ticks()} ${near(s.x)} ${near(s.y)} ${near(s.z)} v ${near(s.motion.x)} ${near(s.motion.y)} ${near(s.motion.z)}${s.onGround ? ' ground' : ''}${s.inWater ? ` water, air ${s.air}` : ''}${s.sneaking ? ' sneaks' : ''} hp ${s.health} | ${around.join(' ')} | ${job()?.status ?? ''}`)
  if (record.length > 300) record.shift()
}
const job = () => scripts.list().find((s) => s.name === 'schematic')
const tell = (why: string, every: number) => {
  console.log(`--- ${why}`)
  console.log(`has ${inventory.items().map((i) => `${i.slot}: ${i.count} ${i.id}`).join(', ')}`)
  console.log(`on the ground ${world.entities({ type: 'item', range: 32 }).map((e) => `${e.item!.count} ${e.item!.id} at ${e.x.toFixed(1)} ${e.y.toFixed(1)} ${e.z.toFixed(1)}`).join(', ')}`)
  for (const [i, l] of record.entries()) if (i % every === record.length % every) console.log(l)
}
on('death', () => { deaths++; tell('died', 5) })

// Loaded once more, as handles belong to the script that opened them.
scripts.run('schematic', { file, at, clear: 'yes', chests: 48, craft: false })
const begun = ticks()
/** The last checkpoints and when they were made: one from before the stop is what to try a repair from. */
const kept: { name: string; at: number }[] = []
function keep(name: string) {
  if (!args.keep) return
  player.command(`dev save ${name}`)
  kept.push({ name, at: ticks() })
}
/** Own blocks still standing where the schematic has none. */
const extras = () => schematic.todo(plan, { limit: 1 }).left - schematic.todo(plan, { limit: 1, extra: false }).left
let turn = 0, saved = begun, over = Infinity
let most = 0, since = begun, trips = 0, before = '', ended = '', hurt = 0, health = player.state().health
while (true) {
  await tick()
  look()
  const s = job(), doing = /fetching \w+/.exec(s?.status ?? '')?.[0] ?? ''
  if (doing && doing !== before) trips++
  before = doing
  const now = player.state().health
  if (now < health) { hurt += health - now; console.log(`${ticks() - begun}: hurt to ${now}: ${record[record.length - 1]}`) }
  health = now
  if (!['running', 'waiting', 'paused'].includes(s?.state ?? '')) { ended = s?.state ?? 'gone'; break }
  if (deaths) { ended = 'died'; break }
  if (ticks() % 20) continue
  const done = plan.blocks - schematic.todo(plan, { limit: 1, extra: false }).left
  if (done > most) { most = done; since = ticks() }
  // Taking the scaffolding down adds no block, but gets on.
  if (/removing scaffolding/.test(s?.status ?? '')) {
    const now = extras()
    if (now < over) since = ticks()
    over = now
  }
  if (ticks() - saved > 1200 && ticks() - since < 200) { saved = ticks(); keep(`bench${turn++ % 4}`) }
  ui.status(`${done} of ${plan.blocks}, ${Math.round((ticks() - begun) / 20)} s · ${s?.status ?? ''}`)
  if (ticks() - since > patience) { ended = 'stuck'; tell('stuck', 15); break }
}
const seconds = Math.round((ticks() - begun) / 20)
const last = job()?.status
// Before the builder is stopped, and none that was made just at the last block: it may be too late already.
const earlier = kept.slice(-4).filter((k) => k.at < since - 400).pop()
if (ended === 'stuck') { keep('benchstuck'); await tick(40) }
if (ended !== 'done' && earlier) console.log(`checkpoint ${earlier.name}: ${Math.round((since - earlier.at) / 20)} s before the last block`)
if (ended === 'stuck' || ended === 'died') scripts.stop('schematic')
await tick(40)

// ---------- block by block, not by the builder's own count ----------
const supports = new Set(plan.supports.map((p) => `${p.x} ${p.y} ${p.z}`))
const wrong: string[] = [], extra: string[] = [], flows: string[] = []
let right = 0, held = 0
const now = region({ x: M - R, y: FLOOR + 1, z: M - R }, { x: M + R - 1, y: FLOOR + 64, z: M + R - 1 })
const own = new Set([...chests].map((p) => `${p.x} ${p.y} ${p.z}`))
for (let y = FLOOR + 1; y < FLOOR + 65; y++) for (let z = M - R; z < M + R; z++) for (let x = M - R; x < M + R; x++) {
  const p = { x, y, z }, k = `${x} ${y} ${z}`, is = now.at(x, y, z)!
  const within = (['x', 'y', 'z'] as const).every((a) => p[a] >= plan.from[a] && p[a] <= plan.to[a])
  if (own.has(k) || !within && is === 'air') continue
  const should = within && schematic.block(plan, p) || 'air'
  // Water that ran there by itself in the schematic may run a little otherwise here.
  if (/^(water|lava)/.test(should) && !sources.has(k)) { if (!world.is(p, FLUID)) flows.push(`${k}: ${is}, not ${should}`); continue }
  if (should === 'air') {
    if (is === 'air' || world.is(p, FLUID)) continue
    if (supports.has(k)) held++
    else extra.push(`${k} ${is}`)
  } else if (/^(water|lava)/.test(should) ? is === `${should.split('[')[0]}[level=0]` : world.is(p, should)) right++
  else wrong.push(`${k}: ${is}, not ${should}`)
}
const { left, unloaded } = schematic.todo(plan, { limit: 1, extra: false })
for (const [name, all] of Object.entries({ wrong, extra, 'flows otherwise': flows })) if (all.length) console.log(`${name}, ${all.length}: ${all.slice(0, 40).join('; ')}`)
console.log(`BENCH ${file}${args.cold ? ', cold' : ''}: ${plan.blocks - left} of ${plan.blocks} blocks, ${seconds} s, ${deaths} deaths, ${trips} trips, ${near(hurt)} hurt; ${wrong.length} wrong, ${extra.length} extra, ${held} of ${supports.size} supports; ${ended}${unloaded ? `, ${unloaded} not loaded` : ''}${last ? ` · ${last}` : ''}`)
