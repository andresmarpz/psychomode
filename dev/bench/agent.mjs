// How fast an agent controls the game, and where the time goes: node dev/bench/agent.mjs [first] [calls] [background] [size] [reads] [events] [codemode] [frames] [world]
// In a test game started with `up fps=0`, at 1x. All of them without a name.
// `frames` compares frames with and without work for agents between them, `world` calls while the world is left and joined.
//
// Milliseconds, as median / worst. The parts of a run, one after another:
//   way      from the agent into the game and back: the proxy, its connection, reading and writing JSON
//   check    the type check
//   frame    until the game's thread takes the script
//   start    compiling it, on the game's thread
//   turn     until the script's first line runs
//   script   its own time
//   notice   until the call sees that it has ended
//   answer   the rest in the game: reading the request, writing the report
import { spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { start } from '../opencode.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), run = resolve(root, process.env.PSYCHOMODE_RUN ?? 'run'), dir = join(run, 'psychomode')
const helpers = join(dir, 'scripts/test')
mkdirSync(helpers, { recursive: true })
copyFileSync(join(root, 'dev/tests/scripts/check.ts'), join(helpers, 'check.ts'))
const which = process.argv.slice(2), wants = (name) => !which.length || which.includes(name)

// ---------- the two ways in ----------

const proxy = join(dir, 'psychomode-mcp.exe'), child = spawn(proxy, [], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true }), answers = new Map()
createInterface({ input: child.stdout }).on('line', (l) => { const a = JSON.parse(l); answers.get(a.id)?.(a); answers.delete(a.id) })
let id = 0
const message = (method, params) => ({ jsonrpc: '2.0', id: ++id, method, params })
const viaProxy = (method, params) => new Promise((done) => { const m = message(method, params); answers.set(m.id, done); child.stdin.write(JSON.stringify(m) + '\n') })
const { url, token } = JSON.parse(readFileSync(join(dir, 'agent.json'), 'utf8'))
/** Without the proxy, but as it does it: a connection for each call. */
const direct = (method, params) => new Promise((done, fail) => {
  const body = JSON.stringify(message(method, params))
  const q = request(url, { method: 'POST', agent: false, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), Connection: 'close' } }, (a) => {
    let all = ''
    a.setEncoding('utf8').on('data', (d) => (all += d)).on('end', () => done(JSON.parse(all)))
  })
  q.on('error', fail).end(body)
})
async function tool(name, args = {}, way = viaProxy) {
  const { result } = await way('tools/call', { name, arguments: args })
  if (result.isError) throw new Error(`${name}: ${result.content[0].text}`)
  return result.structuredContent ?? result.content[0]
}
async function script(code, wait = 60, name = 'bench') {
  const r = await tool('run', { name, code, wait })
  if (r.state !== 'done') throw new Error(JSON.stringify(r))
  return r.result
}

// ---------- measuring ----------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const sorted = (all) => [...all].sort((a, b) => a - b)
const median = (all) => sorted(all)[Math.floor(all.length / 2)]
const both = (all) => (all.length ? `${median(all).toFixed(1)} / ${Math.max(...all).toFixed(1)}` : '')
const print = (head, rows) => console.log(`\n| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}`)

const on = () => script('// @background\npsychomodeDev.trace(true)', 60, 'trace')
/** The marks since then, as [milliseconds, what]. */
async function off() {
  await script('// @background\npsychomodeDev.trace(false)', 60, 'trace')
  return readFileSync(join(run, 'trace.txt'), 'utf8').split('\n').filter(Boolean).map((l) => { const at = l.indexOf(' '); return [Number(BigInt(l.slice(0, at)) / 1000n) / 1000, l.slice(at + 1).trim()] })
}
/** The marks of each call: from its request to its answer. Only for calls that came one after another. */
function calls(marks) {
  const all = []
  let now
  for (const [at, what] of marks) {
    if (what === 'request') now = {}
    // A saved script is checked beside it, after its start; no one waits for that.
    if (now && what.startsWith('cost ')) now.cost ??= Number(what.slice(5))
    else if (now && !(what.startsWith('check') && now.start)) now[what] = at
    if (what === 'answered' && now) { if (now.call) all.push(now); now = undefined }
  }
  return all
}
/** Makes the calls one after another, and gives for each how long it took here and its marks. */
async function measure(n, call) {
  await on()
  const took = []
  for (let i = 0; i < n; i++) {
    const at = performance.now()
    await call(i)
    took.push(performance.now() - at)
    // Not always at the same point of a tick.
    await new Promise((r) => setTimeout(r, 7 + (i * 13) % 50))
  }
  // The first is the one that turned it on, whose request came before, and the last the one that turned it off.
  const seen = calls(await off()).slice(0, n)
  if (seen.length !== n) throw new Error(`${seen.length} calls of ${n} were seen in the game`)
  return seen.map((m, i) => ({ ...m, took: took[i] }))
}
const PARTS = {
  way: (m) => m.took - (m.answered - m.request),
  check: (m) => m.checked - m.check,
  frame: (m) => m.start - (m.checked ?? m.call),
  start: (m) => m.started - m.start,
  turn: (m) => m.runs - m.started,
  script: (m) => m.exit - m.runs,
  notice: (m) => m.report - m.exit,
  answer: (m) => (m.report ? m.answered - m.report : m.answered - m.call) + ((m.check ?? m.call) - m.request),
}
const HEAD = ['Call', 'n', 'all', ...Object.keys(PARTS)]
/** Each single call, to look into what a median hides: in bench/ of the run folder. */
const every = {}
function row(name, all) {
  for (const m of all) if (m.checked - m.check > 500) console.log(`a check of ${(m.checked - m.check).toFixed(0)} ms, in which the whole game had ${m.cost} ms of the processors`)
  every[name] = all.map((m) => Object.fromEntries([['all', m.took], ...Object.entries(PARTS).map(([k, f]) => [k, f(m)])].filter(([, n]) => Number.isFinite(n)).map(([k, n]) => [k, +n.toFixed(1)])))
  return [name, all.length, both(all.map((m) => m.took)), ...Object.values(PARTS).map((f) => both(all.map(f).filter(Number.isFinite)))]
}

// ---------- cases ----------

/** So much code as an agent might write it, in functions that are all different. */
function code(bytes, head = '') {
  let out = head
  for (let i = 0; out.length < bytes; i++) {
    out += `
async function part${i}(at: Pos, most: number) {
  const have = inventory.count('oak_log'), found: { at: Pos; block: string }[] = []
  if (have >= most) return { done: true, have, found }
  for (let x = -${i % 5 + 2}; x <= ${i % 5 + 2}; x++) {
    const p = { x: at.x + x, y: at.y + ${i % 3}, z: at.z }
    if (!world.loaded(p) || world.is(p, ['air', 'water'])) continue
    found.push({ at: p, block: world.block(p) })
  }
  const nearest = found.sort((a, b) => Math.abs(a.at.x - at.x) - Math.abs(b.at.x - at.x))[0]
  if (nearest) await player.goTo(nearest.at, { within: 3 })
  return { done: false, have, found }
}
`
  }
  return out + '\n1'
}

/** The usual calls, one kind after another. */
async function usual(n) {
  const rows = []
  rows.push(row('`run` of `1`', await measure(n, (i) => tool('run', { name: 'bench', code: `// ${i} ${Date.now()}\n1` }))))
  rows.push(row('`run` of a script that waits a tick', await measure(n, (i) => tool('run', { name: 'bench', code: `// ${i} ${Date.now()}\nawait tick()\n1` }))))
  rows.push(row('`status`', await measure(n, () => tool('status'))))
  await tool('run', { name: 'hears', wait: 0, code: "// @background\non('go', () => psychomodeDev.mark('heard'))\nawait forever()" })
  rows.push(row('`status` of one script', await measure(n, () => tool('status', { script: 'hears' }))))
  const sent = await measure(n, () => tool('send', { script: 'hears', type: 'go', value: 1 }))
  rows.push(row('`send`', sent))
  await tool('stop', { script: 'hears' })
  await tool('run', { name: 'asks', wait: 0, code: "// @background\nwhile (true) { await agent.ask('Where to?', { seconds: 300, otherwise: null }); psychomodeDev.mark('heard') }" })
  // The questions of a game are numbered one after another.
  let question
  while (question === undefined) question = (await tool('status', { script: 'asks' })).scripts[0].questions[0]?.id
  const told = await measure(n, async () => tool('answer', { question: question++, answer: 1 }))
  rows.push(row('`answer`', told))
  await tool('stop', { script: 'asks' })
  print(HEAD, rows)
  // A script that hears it after its call was answered has its mark in none.
  const heard = (all) => all.map((m) => m.heard - m.call).filter((x) => x >= 0)
  console.log(`\nfrom the game's getting it to the script: send ${both(heard(sent))} (${heard(sent).length} of ${n} before the answer), answer ${both(heard(told))} (${heard(told).length} of ${n})`)
}

let bad = 0
try {
  if (wants('first')) {
    // Before anything else has warmed it up: only true right after the start.
    print(HEAD, [row('the first `run`', await measure(1, () => tool('run', { name: 'bench', code: '1' }))), row('the next', await measure(5, (i) => tool('run', { name: 'bench', code: `// ${i}\n1` })))])
  }
  await script("import { arena } from './test/check.ts'\nawait arena()", 90)
  const frames = await script('// @background\nconst a = psychomodeDev.now()\nfor (let i = 0; i < 60; i++) await frame();\n60000 / (psychomodeDev.now() - a)')
  console.log(`${frames.toFixed(0)} frames a second`)
  if (frames < 40) throw new Error('too few to measure with: start the game with `up fps=0`')

  if (wants('calls')) {
    await usual(50)
    const rows = []
    const pings = async (way) => { const all = []; for (let i = 0; i < 50; i++) { const at = performance.now(); await way('ping'); all.push(performance.now() - at) } return all }
    rows.push(['`ping`, which the proxy answers itself', 50, both(await pings(viaProxy))], ['`ping`, straight to the game', 50, both(await pings(direct))])
    rows.push(row('`run` of `1` without the proxy', await measure(50, (i) => tool('run', { name: 'bench', code: `// ${i} ${Date.now()}\n1` }, direct))))
    await tool('save', { name: 'test/one', code: '// @name One\n1' })
    rows.push(row('`run` of a saved script', await measure(50, () => tool('run', { script: 'test/one' }))))
    rows.push(['`docs`', 10, both((await measure(10, () => tool('docs'))).map((m) => m.took))], ['`screenshot`', 10, both((await measure(10, () => tool('screenshot'))).map((m) => m.took))])
    print(HEAD, rows)
  }

  if (wants('background')) {
    await script('// @background\npsychomodeDev.frames(10)')
    try {
      console.log('\nat 10 frames a second, as when it is minimised:')
      await usual(30)
    } finally {
      await script('// @background\npsychomodeDev.frames(0)')
    }
  }

  if (wants('size')) {
    const rows = [], lib = "import { gather } from './lib.ts'\n"
    for (const [name, text] of [['1 KB', code(1000)], ['10 KB', code(10_000)], ['50 KB', code(50_000)], ['`1`, with `lib.ts`', `${lib}typeof gather`], ['10 KB, with `lib.ts`', code(10_000, lib)]]) {
      rows.push(row(`${name}, new each time`, await measure(20, (i) => tool('run', { name: 'bench', code: `// ${i} ${Date.now()}\n${text}` }))))
      rows.push(row(`${name}, the same again`, await measure(20, () => tool('run', { name: 'bench', code: text }))))
    }
    print(HEAD, rows)
  }

  if (wants('reads')) {
    const reads = {
      'ticks()': 'ticks()', 'world.block': 'world.block({ x: 200, y: 100, z: 200 })', 'world.is': "world.is({ x: 200, y: 100, z: 200 }, 'stone')",
      'inventory.count': "inventory.count('oak_log')", 'inventory.items': 'inventory.items()', 'player.pos': 'player.pos()', 'player.state': 'player.state()',
      'world.entities': 'world.entities({ range: 16 })', 'world.find, 16 blocks': "await world.find('diamond_block', { range: 16 })",
    }
    const got = await script(`import { arena } from './test/check.ts'
await arena({ oak_log: 64, bread: 8 })
const out: Record<string, number[]> = {}
${Object.entries(reads).map(([name, call]) => `{
  await tick(5)
  const begun = psychomodeDev.now()
  for (let i = 0; i < 200; i++) ${call}
  const each = (psychomodeDev.now() - begun) / 200
  await tick(5)
  let n = 0
  const from = ticks(), at = psychomodeDev.now()
  while (ticks() < from + 40) for (let i = 0; i < 5; i++) { ${call}; n++ }
  out[${JSON.stringify(name)}] = [each * 1000, n / 40, (psychomodeDev.now() - at) / 40]
}`).join('\n')}
out`, 200)
    print(['Read', 'µs each, first 200', 'in one tick', 'ms the tick took'], Object.entries(got).map(([name, [each, n, ms]]) => [`\`${name}\``, each.toFixed(0), n.toFixed(0), ms.toFixed(1)]))
  }

  if (wants('events')) {
    const rows = []
    for (const [name, make, packet] of [['hurt', 'damage @s 1', 'packet health'], ['chat', 'tellraw @s "go"', 'packet chat']]) {
      await on()
      await script(`import { arena, command } from './test/check.ts'
await arena()
let mine = false
on('${name}', () => { if (!mine) return; mine = false; psychomodeDev.mark('heard'); void player.press('jump', 2) })
for (let i = 0; i < 30; i++) {
  command('effect give @s instant_health 1 10')
  await tick(25 + i % 3)
  mine = true
  psychomodeDev.mark('asked')
  command('${make}')
  await tick(15)
}`, 120)
      const each = []
      let now
      for (const [at, what] of await off()) {
        if (what === 'asked') each.push((now = {}))
        if (now) now[what] ??= at
      }
      const whole = each.filter((e) => e.key && e.heard && e[packet])
      rows.push([`\`${name}\``, whole.length, both(whole.map((e) => e.heard - e[packet])), both(whole.map((e) => e.key - e.heard)), both(whole.map((e) => e.key - e[packet]))])
    }
    print(['Event', 'n of 30', 'from the packet to the script', 'from the script to the key', 'together'], rows)
  }

  if (wants('frames')) {
    const between = (on) => script(`// @background\npsychomodeDev.between(${on})`)
    const busy = "// @background\nwhile (true) { for (let i = 0; i < 200; i++) world.block({ x: 200, y: 100, z: 200 }); await frame() }"
    const cases = {
      'nothing runs': async () => {
        await on()
        await sleep(4000)
      },
      'a script reads the world in each frame': async () => {
        await tool('run', { name: 'busy', code: busy, wait: 0 })
        await on()
        await sleep(4000)
      },
      'the same, and an agent calls without a break': async () => {
        await tool('run', { name: 'busy', code: busy, wait: 0 })
        await on()
        const until = performance.now() + 4000
        while (performance.now() < until) await tool('run', { name: 'bench', code: '1' })
      },
    }
    const rows = []
    for (const most of [60, 120]) {
      await script(`// @background\npsychomodeDev.frames(${most})`)
      for (const [name, doing] of Object.entries(cases)) {
        const got = { true: [], false: [] }
        // In turns, so that both have the same of what else the computer does.
        for (let i = 0; i < 6; i++) {
          const does = (i + (i >> 1)) % 2 === 0
          await between(does)
          await doing()
          const all = (await off()).filter(([, what]) => what === 'frame').map(([at]) => at)
          got[does].push(all.slice(1).map((at, k) => at - all[k]).slice(2, -2))
          await tool('stop').catch(() => {})
        }
        for (const does of [false, true]) {
          const all = got[does].flat(), at = (p) => sorted(all)[Math.floor(all.length * p)].toFixed(1)
          rows.push([`${most}`, name, does ? 'with' : 'without', all.length, (1000 * all.length / all.reduce((a, b) => a + b, 0)).toFixed(1), at(0.5), at(0.95), at(0.99), Math.max(...all).toFixed(1)])
        }
      }
    }
    await script('// @background\npsychomodeDev.frames(0)')
    await between(true)
    print(['Most frames a second', 'Meanwhile', 'Work between frames', 'n', 'frames a second', 'ms between two', '95 %', '99 %', 'worst'], rows)
  }

  if (wants('world')) {
    const visits = () => script('// @background\npsychomodeDev.visits()')
    await script("// @background\nplayer.command('dev save bench')", 60).catch(() => {})
    let calls = 0, refused = {}, stop = false
    const hammer = async (call) => { while (!stop) await call().then(() => calls++, (e) => { const why = e.message.split('\n')[0].slice(0, 90); refused[why] = (refused[why] ?? 0) + 1; return sleep(5) }) }
    const there = async () => { for (let i = 0; i < 240; i++) { await sleep(250); if (await script('// @background\nworld.loaded(player.pos())', 5, 'there').catch(() => false)) return } throw new Error('no world after a minute') }
    await sleep(1000)
    await there()
    await visits()
    const all = [hammer(() => tool('run', { name: 'a', code: '// @background\nawait frame()\nworld.block(player.pos())' })), hammer(() => tool('run', { name: 'b', code: '// @background\n1', wait: 0 })), hammer(() => tool('status'))]
    try {
      for (const most of [60, 10, 60, 10]) {
        await script(`// @background\npsychomodeDev.frames(${most})`, 10, 'most')
        await sleep(500)
        await tool('run', { name: 'load', wait: 0, code: "// @background\nplayer.command('dev load bench')" })
        await sleep(1500)
        await there()
        await sleep(1000)
      }
    } finally {
      stop = true
      await Promise.all(all)
      await script('// @background\npsychomodeDev.frames(0)')
    }
    const from = await visits(), right = /^FramerateLimiter\.limitDisplayFPS < Minecraft\.renderFrame < Minecraft\.runTick < Minecraft\.run < Main\.main(, no world)?$/
    console.log(`\n${calls} calls while the world was left and joined 4 times; refused: ${JSON.stringify(refused)}\nwork between frames, from:`)
    for (const [path, n] of Object.entries(from)) console.log(`  ${right.test(path) ? 'ok  ' : 'FAIL'} ${n} ${path}`)
    if (!Object.keys(from).length || Object.keys(from).some((p) => !right.test(p))) bad = 1
  }

  if (wants('codemode')) {
    const oc = await start(join(tmpdir(), 'opencode', `bench-${process.pid}`), { psychomode: { type: 'local', command: [proxy] } }, ['one'])
    try {
      const times = (n, call) => `const took = [], begun = Date.now()\nfor (let i = 0; i < ${n}; i++) { const at = Date.now(); const r = await ${call}; if (r.state === 'failed' || r.state === undefined && !r.scripts) return r; took.push(Date.now() - at) }\nreturn { took, all: Date.now() - begun }`
      const one = "tools.psychomode.run({ name: 'bench', code: '// ' + i + '\\n1' })"
      const cases = {
        '20 `run` of `1`, one after another': [20, times(20, one)],
        '20 `status`, one after another': [20, times(20, 'tools.psychomode.status({})')],
        '10 `run` of `1` at once': [10, "const begun = Date.now()\nconst took = await Promise.all(Array.from({ length: 10 }, async (_, i) => { const at = Date.now(); await tools.psychomode.run({ name: 'bench' + i, code: '// ' + i + '\\n1' }); return Date.now() - at }))\nreturn { took, all: Date.now() - begun }"],
      }
      const rows = []
      // Its first call starts the proxy and reads the tools.
      await oc.code(times(1, one))
      for (const [name, [n, text]] of Object.entries(cases)) {
        await on()
        const { took, all, ...rest } = await oc.code(text)
        if (!took) throw new Error(`${name}: ${JSON.stringify(rest)}`)
        const marks = await off(), seen = name.includes('at once') ? [] : calls(marks).slice(0, n), inside = seen.map((m) => m.answered - m.request)
        rows.push([name, n, both(took), all, both(inside), inside.length ? (median(took) - median(inside)).toFixed(1) : ''])
      }
      print(['In one `execute`', 'n', 'each', 'all together', 'of it in the game', 'outside, median'], rows)
    } finally {
      await oc.stop()
    }
  }
} catch (e) {
  bad = 1
  console.log(`FAIL ${e.stack}`)
} finally {
  await tool('stop').catch(() => {})
  child.stdin.end()
  mkdirSync(join(run, 'bench'), { recursive: true })
  writeFileSync(join(run, 'bench', `agent-${which.join('-') || 'all'}.json`), JSON.stringify(every))
}
process.exit(bad)
