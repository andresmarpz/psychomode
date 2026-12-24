// The courses of marrow/golden/record_moves.ts in the game with Marrow, against what the Fabric game did:
//   node dev/game.mjs marrow up courses
//   node dev/marrow-courses.mjs [rows.txt]
//   node dev/game.mjs marrow down
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as marrow from './marrow.mjs'

const root = process.cwd(), game = join(root, 'run', 'marrow', 'game')
const recorder = readFileSync(join(root, 'marrow', 'golden', 'record_moves.ts'), 'utf8')
const list = recorder.slice(recorder.indexOf('const courses'), recorder.indexOf('declare const'))
const courses = new Function('O', `return ${list.slice(list.indexOf('= [') + 2)}`)({ x: 200, y: 101, z: 200 })
const recorded = new Map(readFileSync(join(root, 'marrow', 'golden', 'moves.txt'), 'utf8').trim().split('\n').map((line) => {
  const [name, , , , rows] = line.split('|')
  return [name, rows.trim().split(';').map((r) => r.split(' ').map(Number))]
}))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const command = async (c) => { await marrow.ask(game, '/act', { type: 'cmd', text: `/${c}` }); await sleep(150) }
let since = (await marrow.ask(game, '/logs')).next_seq
const lines = []
async function until(text, seconds) {
  for (let i = 0; i < seconds * 4; i++) {
    const { entries, next_seq } = await marrow.ask(game, `/logs?since=${since}`)
    since = next_seq
    const got = entries.map((e) => marrow.logLine(e))
    lines.push(...got)
    if (got.some((l) => l.includes(text))) return
    await sleep(250)
  }
  throw new Error(`never saw ${text}`)
}

await command('gamemode spectator @p')
await command('tp @p 200.5 101 200.5')
await sleep(5000)
const kept = [], table = []
const run = Date.now() % 100000
for (const [n, c] of courses.entries()) {
  await command('gamemode creative @p')
  await command('fill 190 101 190 212 112 220 air')
  await command('fill 190 95 190 212 100 220 stone')
  for (const b of c.build ?? []) await command(b)
  await command('gamemode survival @p')
  await command('effect give @p instant_health 1 10')
  await command(`tp @p 200.5 ${c.y ?? 101} 200.5 ${c.yaw ?? 0} 0`)
  await sleep(2500)
  const id = `${run}.${n}`
  await marrow.ask(game, '/config', { key: 'courses.go', value: `${id} ${c.keys} ${c.ticks}` })
  await until(`done ${id}`, 30)
  const ours = lines.filter((l) => l.includes(`course ${id} `)).map((l) => l.slice(l.indexOf(`course ${id} `)).split(' ').slice(3).map(Number))
  kept.push(`${c.name}|${c.yaw ?? 0}|${c.keys}|${c.ticks}|${ours.map((r) => r.join(' ')).join(';')}`)
  const theirs = recorded.get(c.name)
  // Each game may get the keys a tick or two after they were asked for: the best such shift of one against the other.
  const at = (rows, i) => rows[Math.max(0, Math.min(rows.length - 1, i))]
  let best
  for (let late = -2; late <= 2; late++) {
    const off = theirs.map((r, i) => Math.max(...[0, 1, 2].map((k) => Math.abs(at(ours, i + late)[k] - r[k]))))
    const worst = Math.max(...off)
    if (!best || worst < best.worst) best = { late, worst, first: off.findIndex((o) => o > 0.000002) }
  }
  // The speed, which is what a walk is given, at the same shift.
  const speed = Math.max(...theirs.map((r, i) => Math.max(...[4, 5, 6].map((k) => Math.abs(at(ours, i + best.late)[k] - r[k])))))
  const end = (rows) => rows.at(-1).slice(0, 3).map((v) => v.toFixed(3)).join(' ')
  table.push(`${c.name.padEnd(11)} rows ${ours.length}/${theirs.length}  shift ${best.late}  off ${best.worst.toFixed(6)}  first ${best.first}  speed off ${speed.toFixed(6)}  end Fabric ${end(theirs)}  Marrow ${end(ours)}`)
  console.log(table.at(-1))
}
if (process.argv[2]) writeFileSync(process.argv[2], `${kept.join('\n')}\n`)
