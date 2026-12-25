// @name Builder movement benchmark
// @description Builds a floor, a wall, logs of all axes and stairs facing all ways as the builder does, and measures how.
// @param rounds number 3 How often
// @param label text now What to call this run
// @background
import { arena, command, settled } from './test/check.ts'

type Spot = Pos & { state: string }
const spot = (x: number, y: number, z: number, state: string): Spot => ({ x, y, z, state })

const floor: Spot[] = [], wall: Spot[] = [], logs: Spot[] = [], stairs: Spot[] = []
for (let x = 203; x <= 207; x++) for (let z = 198; z <= 202; z++) floor.push(spot(x, 101, z, 'cobblestone'))
for (let y = 101; y <= 103; y++) for (let x = 197; x <= 203; x++) wall.push(spot(x, y, 206, 'stone_bricks'))
// A log on its side needs a side to click: a row east from one post and a row south from another, and two that stand.
for (let i = 1; i <= 4; i++) logs.push(spot(193 + i, 101, 203, 'oak_log[axis=x]'), spot(193, 101, 194 + i, 'oak_log[axis=z]'))
logs.push(spot(196, 101, 197, 'oak_log[axis=y]'), spot(196, 101, 199, 'oak_log[axis=y]'))
const WAYS = ['north', 'east', 'south', 'west']
for (let i = 0; i < 8; i++) stairs.push(spot(197 + i, 101, 194, `oak_stairs[facing=${WAYS[i % 4]},half=bottom]`))
const PARTS: [string, Spot[]][] = [['floor', floor], ['wall', wall], ['logs', logs], ['stairs', stairs]]

const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180
/** How often an angle went 3 degrees one way and as far back within 6 ticks. */
function reversals(deltas: number[]) {
  let at = 0, far = 0, farAt = 0, way = 0, n = 0
  for (let i = 0; i < deltas.length; i++) {
    at += deltas[i]
    if (way === 0 ? Math.abs(at - far) >= 3 : (at - far) * way > 0) { way = Math.sign(at - far); far = at; farAt = i }
    else if (way !== 0 && Math.abs(at - far) >= 3) { if (i - farAt <= 6) n++; way = -way; far = at; farAt = i }
  }
  return n
}

async function build(part: Spot[]) {
  const left = () => part.filter((s) => world.is(s, 'air'))
  let why = ''
  for (let turn = 0; turn < 12 && left().length; turn++) {
    const todo = left()
    await player.goTo(todo, { build: true }).catch((e) => { why = `${e.name}: ${e.message}` })
    await player.build(todo, { patience: 6, anyOrder: true }).catch((e) => { why = `${e.name}: ${e.message}` })
  }
  return why
}

async function measure(name: string, part: Spot[]) {
  command('tp @s 200.5 101 200.5 0 0')
  await settled()
  await tick(20)
  const serverFrom = world.time().time, from = ticks()
  const dy: number[] = [], dp: number[] = []
  let { yaw, pitch } = player.state()
  let placed = 0, first = 0, last = 0, pause = 0, over = false, why = ''
  build(part).then((w) => { why = w; over = true }, (e) => { why = `${e.name}: ${e.message}`; over = true })
  while (!over && ticks() - from < 2400) {
    await tick()
    const s = player.state()
    dy.push(wrap(s.yaw - yaw))
    dp.push(s.pitch - pitch)
    yaw = s.yaw
    pitch = s.pitch
    const now = part.filter((b) => !world.is(b, 'air')).length
    if (now > placed) {
      if (!first) first = ticks()
      else pause = Math.max(pause, ticks() - last)
      last = ticks()
      placed = now
    }
  }
  // The server's time comes to the client once a second.
  await tick(25)
  const behind = ticks() - from - (world.time().time - serverFrom)
  const wrong = part.filter((b) => !world.is(b, 'air') && !world.is(b, b.state))
  const fastest = Math.max(0, ...dy.map((d, i) => Math.hypot(d, dp[i]))) * 20
  const rest = dy.length ? Math.round((100 * dy.filter((d, i) => Math.hypot(d, dp[i]) < 0.2).length) / dy.length) : 0
  console.log(`BUILDER ${args.label} | ${name} | ${placed}/${part.length} | ${last - first} ticks | wrong ${wrong.length} ${wrong.map((b) => world.state(b)).join(' ')} | longest pause ${pause} | fastest ${Math.round(fastest)} deg/s | reversals ${reversals(dy) + reversals(dp)} | at rest ${rest}% | server behind ${behind}${why ? ` | ${why}` : ''}`)
}

for (let round = 1; round <= args.rounds; round++) {
  await arena({ cobblestone: 64, stone_bricks: 64, oak_log: 32, oak_stairs: 32 })
  command('setblock 193 101 203 stone', 'setblock 193 101 194 stone', 'gamerule advance_time true')
  await settled()
  for (const [name, part] of PARTS) {
    ui.status(`${round}: ${name}`)
    await measure(name, part)
  }
}
command('gamerule advance_time false')
console.log('BUILDER done')
