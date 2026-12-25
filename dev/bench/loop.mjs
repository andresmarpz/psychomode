// What it costs an agent to handle what happens: node dev/bench/loop.mjs [times] [situation …]
// In a test game started with `up fps=0`, at 1x. No model is asked: a stand-in makes the calls that a sensible agent
// would make with the tools there are, and takes a fixed time for each of its turns.
//
// Characters are what the model reads (the results, the message that wakes it) and writes (the arguments of its calls);
// tokens are characters / 4, an estimate that is the same before and after. A result comes as text, or as data to who
// calls the tools from code, such as OpenCode's Code Mode; a model is given one of the two, so they are counted apart. The times are those of the game's
// clock, which on Windows is the same as this program's. `model` is not measured: THINK for each turn, and what it
// writes at WRITES tokens a second. Rounds in which the server of the game stood still are left out of the times.
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const THINK = 3000, WRITES = 60
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), run = resolve(root, process.env.PSYCHOMODE_RUN ?? 'run'), dir = join(run, 'psychomode')
mkdirSync(join(dir, 'scripts/test'), { recursive: true })
copyFileSync(join(root, 'dev/tests/scripts/check.ts'), join(dir, 'scripts/test/check.ts'))
const [first, ...rest] = process.argv.slice(2)
const times = /^\d+$/.test(first ?? '') ? +first : 3
const only = /^\d+$/.test(first ?? '') ? rest : process.argv.slice(2)

// ---------- the way in ----------

const proxy = join(dir, 'psychomode-mcp.exe'), child = spawn(proxy, [], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true })
const answers = new Map(), events = []
const clock = () => Number(process.hrtime.bigint() / 1000n) / 1000
createInterface({ input: child.stdout }).on('line', (l) => {
  const a = JSON.parse(l)
  if (a.method === 'notifications/events/event') events.push({ at: clock(), params: a.params })
  answers.get(a.id)?.(a)
  answers.delete(a.id)
})
let id = 0
const send = (method, params) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n')
const request = (method, params) => new Promise((done) => { answers.set(id + 1, done); send(method, params) })
const call = async (name, args = {}) => (await request('tools/call', { name, arguments: args })).result
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** A call for the bench itself, whose characters don't count. */
async function setup(code, name = 'setup') {
  const r = await call('run', { name, code, wait: 90 })
  if (r.isError || r.structuredContent.state !== 'done') throw new Error(`${name}: ${r.content[0].text}`)
  return r.structuredContent.result
}

// ---------- the stand-in for the model ----------

/** What one event costs: everything the agent reads and writes from its wake on. */
function cost() {
  const c = { calls: 0, reads: 0, data: 0, writes: 0, turns: 0 }
  return Object.assign(c, {
    /** A turn of the model that begins with something to read: a text, or the answer of a call. */
    wakes(got) {
      c.turns++
      const text = typeof got === 'string' ? got : got.content[0].text
      c.reads += text.length
      c.data += got.structuredContent ? JSON.stringify(got.structuredContent).length : text.length
    },
    async does(name, args) {
      // The marks for the bench are no part of what a script would be.
      c.writes += JSON.stringify(args).replace(/psychomodeDev\.mark\('\w+'\)(\\n)?/g, '').length
      c.calls++
      const r = await call(name, args)
      const text = r.content[0].text
      c.reads += text.length
      c.data += r.structuredContent ? JSON.stringify(r.structuredContent).length : text.length
      if (r.isError) throw new Error(`${name}: ${text}`)
      return { text, data: r.structuredContent }
    },
    /** Another turn, to decide what comes after an answer. */
    thinks() { c.turns++ },
  })
}

/** How far the game's clock is from this program's: nothing on Windows, where both count from the start of the computer. */
let offset = 0
/** The stretch that was measured last, by the clock of the day. */
let stretch = []
const trace = (on) => {
  stretch = on ? [Date.now()] : [stretch[0], Date.now()]
  return setup(`// @background\npsychomodeDev.trace(${on})`, 'trace')
}
/** How often the server of the game stood still in that stretch: its log says when each stall ended, to the second. */
function stalls([from, to]) {
  const day = new Date(from).setHours(0, 0, 0, 0)
  return [...readFileSync(join(run, 'client.log'), 'utf8').matchAll(/^\[(\d\d):(\d\d):(\d\d)\].*the server stood still for (\d+) ms/gm)].filter(([, h, m, s, ms]) => {
    const end = day + ((+h * 60 + +m) * 60 + +s) * 1000
    return end + 1000 >= from && end - ms <= to
  }).length
}
/** The marks of the game since then, as [milliseconds, what]. */
async function marks() {
  await trace(false)
  return readFileSync(join(run, 'trace.txt'), 'utf8').split('\n').filter(Boolean).map((l) => { const at = l.indexOf(' '); return [Number(BigInt(l.slice(0, at)) / 1000n) / 1000 - offset, l.slice(at + 1).trim()] })
}
const when = (all, what, after = 0) => all.find(([at, w]) => w === what && at >= after)?.[0]

/** What the bench saw beside the numbers. */
const notes = []

/** Waits for the message that wakes an agent that none was waiting for. */
async function woken(c, kind, script) {
  for (let i = 0; i < 900; i++) {
    const got = events.find((e) => e.params.data.events.some((x) => x.kind === kind && (!script || x.script === script)))
    if (got) {
      const { name, eventId, timestamp, data } = got.params
      events.length = 0
      const text = JSON.stringify({ name, eventId, timestamp, data })
      c.wakes(text)
      return { at: got.at, text }
    }
    await sleep(100)
  }
  throw new Error(`no ${kind} event came`)
}

const reset = (items = {}, more = '') => setup(`// @background\nimport { arena, command, settled } from './test/check.ts'\nawait arena(${JSON.stringify(items)})\n${more}`)

// ---------- the situations ----------

/** A job that collects what it is told to, and asks when it can't choose. */
const CHOOSE = `// Brings stone to the chest corner, and asks which side of the yard to clear next.
const yard = { x: 200, y: 101, z: 200 }
const sides = { north: { x: yard.x, y: 101, z: yard.z - 6 }, south: { x: yard.x, y: 101, z: yard.z + 6 } }
async function visit(at: Pos, label: string) {
  ui.status('going to ' + label, 0.5)
  await player.goTo(at, { within: 1 })
  const here = world.entities({ range: 4 }).filter((e) => e.type === 'item')
  console.log(label + ': ' + here.length + ' items on the ground')
  return here.length
}
await visit({ x: 203, y: 101, z: 200 }, 'the chest corner')
psychomodeDev.mark('event')
const side = await agent.ask('Both sides of the yard are left. Which next?', { data: { choices: ['north', 'south'], at: player.pos(), oak: inventory.count('oak_log') }, seconds: 120, otherwise: 'north' })
psychomodeDev.mark('act')
await visit(sides[side === 'south' ? 'south' : 'north'], side)
;({ side, at: player.pos() })`

/** A job that lays a row of blocks, and meets one that is there already. */
const ROW = `// Lays a row of cobblestone along the edge of the field, one block at a time, walking beside it.
const z = 204, y = 101
const row: Pos[] = []
for (let x = 196; x <= 205; x++) row.push({ x, y, z })

/** Where to stand to place one. */
const beside = (at: Pos) => ({ x: at.x, y, z: at.z - 2 })

function have() {
  return inventory.count('cobblestone')
}

function report(done: number) {
  ui.status(done + ' of ' + row.length + ' laid', done / row.length)
}

if (have() < row.length) throw new Error('not enough cobblestone: ' + have())
let done = 0
psychomodeDev.mark('act')
for (const at of row) {
  if (world.is(at, 'cobblestone')) {
    done++
    continue
  }
  await player.goTo(beside(at), { within: 1 })
  if (at.x === 201) psychomodeDev.mark('there')
  if (at.x === 202) psychomodeDev.mark('past')
  await player.place(at, 'cobblestone')
  done++
  report(done)
  console.log('laid ' + done + ' at x ' + at.x)
}
;({ done, left: have(), stopped: null })`
const ROW_FIX = ["  if (world.is(at, 'cobblestone')) {", "  if (!world.is(at, 'air')) {"]

/** A job whose target changes while it runs. */
const WALL = `// Builds a wall of one block high from a list of places, then walks its length to check it.
const block = 'cobblestone'
const y = 101, z = 196
const wall: Pos[] = []
for (let x = 196; x <= 207; x++) wall.push({ x, y, z })

let placed = 0
function report() {
  ui.status(placed + ' of ' + wall.length + ' ' + block, placed / wall.length)
}

psychomodeDev.mark('act')
for (const at of wall) {
  if (!world.is(at, 'air')) continue
  await player.goTo({ x: at.x, y, z: at.z + 2 }, { within: 1 })
  if (inventory.count(block) === 0) throw new Error('out of ' + block)
  await player.place(at, block)
  placed++
  report()
  await tick(10)
}
for (const at of [wall[0], wall[wall.length - 1]]) await player.goTo({ x: at.x, y, z: at.z + 2 }, { within: 1 })
;({ placed, block })`
const WALL_CHANGE = ["const block = 'cobblestone'", "const block = 'oak_planks'"]

const PATROL = `// Walks its rounds with what it carries.
const corners = [{ x: 188, y: 101, z: 188 }, { x: 212, y: 101, z: 188 }, { x: 212, y: 101, z: 212 }, { x: 188, y: 101, z: 212 }]
for (let round = 0; ; round++) {
  for (const at of corners) await player.goTo(at, { within: 2 })
  ui.status('round ' + round, 0)
}`
/** What an agent writes after a death, with what the event and the status have told it. */
const recover = (at) => `// Goes back to where the character died and takes up what lies there.
if (player.state().dead) {
  player.respawn()
  await until(() => !player.state().dead, 200)
}
psychomodeDev.mark('act')
await player.goTo({ x: ${at[0]}, y: ${at[1]}, z: ${at[2]} }, { within: 1 })
// What fell lies scattered around.
for (let i = 0; i < 20; i++) {
  const [item] = world.entities({ type: 'item', range: 12 })
  if (!item) break
  await player.goTo(item, { within: 1 })
  await tick(10)
}
;({ back: inventory.count('cobblestone'), planks: inventory.count('oak_planks') })`

const JOB = `// A job that takes a while.
await tick(1)
psychomodeDev.mark('start')
await tick(60)
;({ placed: 24, next: 'sweep the yard' })`
const NEXT = `// @name Sweep
// @param where text north Which side
psychomodeDev.mark('act')
await player.goTo({ x: 200, y: 101, z: args.where === 'north' ? 194 : 206 }, { within: 1 })
args.where`

/** How far from where the character died each thing lies, and where the character is; for the bench alone. */
const lying = (at) => setup(`// @background
const at = { x: ${at[0]} + 0.5, y: ${at[1]}, z: ${at[2]} + 0.5 }
const far = (p: Pos) => Math.round(Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) * 10) / 10
;({ items: world.entities({ type: 'item', range: 64 }).map(far), player: far(player.pos()), dead: player.state().dead })`, 'probe')

/** @returns what the event cost, with the times from the event to the wake and from the last call to the next action */
const SITUATIONS = {
  'a question with a clear choice': async () => {
    await reset()
    const c = cost()
    await trace(true)
    const asked = await call('run', { name: 'chooser', code: CHOOSE, wait: 60 })
    c.wakes(asked)
    const q = asked.structuredContent.questions[0]
    const at = clock()
    await c.does('answer', { question: q.id, answer: 'south', wait: 30 })
    const m = await marks(), event = when(m, 'event'), answered = when(m, 'answered', event), act = when(m, 'act', at)
    return { c, wake: answered - event, after: act - at }
  },
  'a failed job needs one line changed': async () => {
    await reset({ cobblestone: 16 }, "command('setblock 201 101 204 obsidian')\nawait settled()")
    const c = cost()
    await trace(true)
    const failed = await call('run', { name: 'row', code: ROW, wait: 60 })
    if (failed.structuredContent.state !== 'failed') throw new Error(failed.content[0].text)
    c.wakes(failed)
    const at = clock()
    const r = await change(c, 'row', ROW, ROW_FIX)
    if (r.data.state !== 'done') throw new Error(r.text)
    const m = await marks()
    if (EDIT) {
      // One more round for an agent whose old text is not in the code; nothing is run or stopped by it.
      const wrong = { name: 'row', edit: [{ old: ROW_FIX[0].replace('cobblestone', 'cobble'), new: ROW_FIX[1] }] }
      const said = await call('run', wrong)
      if (!said.isError) throw new Error(`an edit that does not match ran: ${said.content[0].text}`)
      notes.push(`an old that does not match: writes ${JSON.stringify(wrong).length}, reads ${said.content[0].text.length} characters, one turn`)
    }
    const event = when(m, 'there'), answered = when(m, 'answered', event), act = when(m, 'act', at), back = when(m, 'past', at)
    return { c, wake: answered - event, after: act - at, redo: back - at }
  },
  'the target changes while it runs': async () => {
    await reset({ cobblestone: 32, oak_planks: 32 })
    const c = cost()
    await call('run', { name: 'fence', code: WALL, wait: 0 })
    await sleep(3000)
    await trace(true)
    c.wakes('The player: make it oak planks instead of cobblestone, from here on.')
    const at = clock()
    const r = await change(c, 'fence', WALL, WALL_CHANGE, 0)
    await sleep(500)
    const m = await marks(), act = when(m, 'act', at)
    await call('stop', { script: 'fence' })
    return { c, after: act - at }
  },
  'a death with things left behind': async () => {
    // Where it comes back to life: beside the floor of the test.
    await reset({ cobblestone: 32, oak_planks: 8 }, "command('spawnpoint @s 200 101 195')\nawait settled()")
    await call('run', { name: 'patrol', code: PATROL, wait: 0 })
    await sleep(2000)
    await trace(true)
    const c = cost()
    events.length = 0
    await setup("// @background\npsychomodeDev.mark('event')\nplayer.command('kill @s')")
    const got = await woken(c, 'death')
    const spot = /the character died at (-?\d+) (-?\d+) (-?\d+)/.exec(got.text)?.slice(1)
    if (!spot) throw new Error(`the event has no place: ${got.text}`)
    const fell = await lying(spot)
    const at = clock()
    const status = await c.does('status', { script: 'patrol' })
    c.thinks()
    const r = await c.does('run', { name: 'recover', code: recover(spot), wait: 60 })
    const m = await marks(), event = when(m, 'event'), act = when(m, 'act', at)
    const left = await lying(spot)
    notes.push(`death at ${spot}: lay ${JSON.stringify(fell.items)} blocks away, after the recovery ${JSON.stringify(left.items)}; back ${JSON.stringify(r.data.result)}`)
    if (r.data.state !== 'done' || !r.data.result.back) throw new Error(`nothing came back: ${r.text}\n${status.text}\nbefore ${JSON.stringify(fell)}, after ${JSON.stringify(left)}`)
    await call('stop')
    return { c, wake: got.at - event, after: act - at }
  },
  'a long job is done, the next follows': async () => {
    await reset()
    const c = cost()
    events.length = 0
    await trace(true)
    await call('run', { name: 'builder', code: JOB, wait: 0 })
    const got = await woken(c, 'finished')
    const at = clock()
    await c.does('run', { script: 'test/sweep', args: { where: 'south' }, wait: 30 })
    const m = await marks(), start = when(m, 'start'), event = when(m, 'exit', start), act = when(m, 'act', at)
    return { c, wake: got.at - event, after: act - at }
  },
  'a woken agent changes a line it never saw': async () => {
    // Without edit there was no way to read code that is in no file.
    if (!EDIT) return null
    await reset({ cobblestone: 16 }, "command('setblock 201 101 204 obsidian')\nawait settled()")
    const c = cost()
    events.length = 0
    await trace(true)
    await call('run', { name: 'layer', code: ROW, wait: 0 })
    const got = await woken(c, 'failed', 'Layer')
    const at = clock()
    await c.does('docs', { script: 'layer' })
    c.thinks()
    const r = await c.does('run', { name: 'layer', edit: [{ old: ROW_FIX[0], new: ROW_FIX[1] }], wait: 60 })
    if (r.data.state !== 'done') throw new Error(r.text)
    const m = await marks()
    return { c, wake: got.at - when(m, 'there'), after: when(m, 'act', at) - at, redo: when(m, 'past', at) - at }
  },
}

/** Changes one line of a script that was run as code, with what the tools give an agent for it. */
async function change(c, name, code, [from, to], wait = 60) {
  if (!code.includes(from)) throw new Error(`no such line: ${from}`)
  if (EDIT) return c.does('run', { name, edit: [{ old: from, new: to }], wait })
  return c.does('run', { name, code: code.replace(from, to), wait })
}

// ---------- the whole ----------

let EDIT = false, bad = 0
const median = (all) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)]
const both = (all) => (all.length ? `${median(all).toFixed(0)} / ${Math.max(...all).toFixed(0)}` : '–')
const tok = (chars) => Math.round(chars / 4)
const all = []
try {
  const init = (await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'bench', version: '1' } })).result
  const tools = (await request('tools/list', {})).result.tools
  EDIT = !!tools.find((t) => t.name === 'run').inputSchema.properties.edit
  const plain = init.instructions.length + JSON.stringify(tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }))).length
  const shapes = JSON.stringify(tools.map((t) => t.outputSchema).filter(Boolean)).length
  const docs = (await call('docs')).content[0].text.length
  // All of it: where the player is, what runs and what is saved.
  const status = await call('status')
  const searched = (await call('docs', { search: 'gather' })).content[0].text.length
  console.log(`once a session, in characters (tokens): tool descriptions and inputs ${plain} (${tok(plain)}), output shapes ${shapes} (${tok(shapes)}), docs ${docs} (${tok(docs)}), one status of all ${status.content[0].text.length} as text, ${JSON.stringify(status.structuredContent).length} as data, docs searched for gather ${searched}\n`)

  const before = clock(), there = await setup('// @background\npsychomodeDev.now()'), apart = there - (before + clock()) / 2
  if (Math.abs(apart) > 1000) offset = apart
  console.log(`the clocks are ${apart.toFixed(0)} ms apart\n`)

  // The events that wake, which the game only notes while they are on.
  await setup("// @internals\n// @background\nconst c = java.type('dev.psychomode.Config').get()\nc.wake = true\njava.type('dev.psychomode.agent.Wake').worth = 1500\ntrue")
  send('events/stream', { name: 'attention', arguments: {}, _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } })
  await call('save', { name: 'test/sweep', code: NEXT })
  await sleep(1000)

  for (const [name, play] of Object.entries(SITUATIONS)) {
    if (only.length && !only.some((w) => name.includes(w))) continue
    const got = []
    for (let i = 0; i < times; i++) {
      // Three wakes a minute are the most, and two of them for what is not urgent.
      if ((i && /death|long job/.test(name)) || /woken/.test(name)) await sleep(31_000)
      try {
        const one = await play()
        if (!one) break
        // The log is a moment behind.
        await sleep(1500)
        got.push({ ...one, stalls: stalls(stretch) })
      } catch (e) {
        bad++
        console.log(`FAIL ${name}: ${e.stack}`)
      }
      await call('stop').catch(() => {})
      await sleep(1000)
    }
    if (!got.length) continue
    const { c } = got[got.length - 1]
    const model = c.turns * THINK + Math.round((tok(c.writes) / WRITES) * 1000)
    // Times of rounds in which the server stood still say nothing; when all are such they are given, and marked.
    const still = got.filter((g) => g.stalls).length, clean = still < got.length ? got.filter((g) => !g.stalls) : got
    const num = (key) => clean.map((g) => g[key]).filter(Number.isFinite)
    // While a question is open or after an end the character stands until the next action; a job whose target changes goes on.
    const idle = clean.map((g) => (g.wake === undefined ? g.after : g.wake + model + g.after))
    all.push([name, c.calls, c.turns, c.reads, tok(c.reads), c.data, c.writes, tok(c.writes), both(num('wake')), both(num('after')), model, both(idle), both(num('redo')), still < got.length ? `${clean.length} of ${times}` : `none clean: ${got.length} of ${times}, stalled`, `${still} of ${got.length}`])
  }
  const head = ['Situation', 'calls', 'turns', 'reads as text, chars', 'tokens', 'reads as data, chars', 'writes, chars', 'tokens', 'event to wake, ms', 'call to action, ms', 'model, ms (not measured)', 'character idle, ms', 'back where it was, ms', 'rounds the times rest on', 'of those that worked, with a server stall']
  console.log(`\n| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|\n${all.map((r) => `| ${r.join(' | ')} |`).join('\n')}`)
  console.log(`\n${notes.join('\n')}`)
} catch (e) {
  bad++
  console.log(`FAIL ${e.stack}`)
} finally {
  await call('stop').catch(() => {})
  await setup("// @internals\n// @background\nconst c = java.type('dev.psychomode.Config').get()\nc.wake = false\njava.type('dev.psychomode.agent.Wake').worth = 120000\ntrue").catch(() => {})
  child.stdin.end()
}
process.exit(bad ? 1 : 0)
