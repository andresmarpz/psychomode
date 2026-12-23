#!/usr/bin/env node
// The debug game of this folder, and the scripts that test the mod in it.
//
//   node dev/game.mjs up [gradle options]         builds, starts the game again and waits until it is in the test world
//   node dev/game.mjs down                        stops it, and no other game
//   node dev/game.mjs run <file.ts> [seconds]     runs a file as an agent would
//   node dev/game.mjs script <name> [args] [seconds]   runs a saved script; args are JSON
//   node dev/game.mjs watch <name> [seconds]      follows a script until it ends or stands still for a minute
//   node dev/game.mjs status|stop [name]
//   node dev/game.mjs shot <file.png>
//   node dev/game.mjs proxy                       asks it through psychomode-mcp.exe, as agents do
//   node dev/game.mjs test [name ...]             runs the scripts in dev/tests; each must end with ALL OK
import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const run = join(root, 'run'), log = join(run, 'client.log')
const windows = process.platform === 'win32'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function call(name, args = {}) {
  const { url, token } = JSON.parse(readFileSync(join(run, 'psychomode', 'agent.json'), 'utf8'))
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  })
  const { result } = await response.json()
  return result.content[0]
}
const text = async (name, args) => (await call(name, args)).text

/** The processes of this folder's game: its command line names both the folder and the test world. */
function games() {
  if (!windows) {
    const lines = execFileSync('ps', ['-axww', '-o', 'pid=,command=']).toString().split('\n')
    return lines.filter((l) => l.includes(root) && l.includes('-Dpsychomode.world=')).map((l) => parseInt(l))
  }
  const list = "Get-CimInstance Win32_Process -Filter \"Name like 'java%'\" | ForEach-Object { \"$($_.ProcessId) $($_.CommandLine)\" }"
  const lines = execFileSync('powershell', ['-NoProfile', '-Command', list], { maxBuffer: 1 << 26, windowsHide: true }).toString().split('\n')
  const here = root.toLowerCase()
  return lines.filter((l) => l.includes('-Dpsychomode.world=') && [here, here.replaceAll('\\', '/')].some((r) => l.toLowerCase().includes(`${r}${r.includes('/') ? '/' : '\\'}`))).map((l) => parseInt(l))
}

async function down() {
  if (!games().length) return
  // It saves the world when it quits by itself; one that hangs is killed.
  await call('run', { name: 'quit', code: "player.command('dev quit')", wait: 0 }).catch(() => {})
  for (let i = 0; i < 20 && games().length; i++) await wait(1000)
  for (const pid of games()) process.kill(pid, 'SIGKILL')
  for (let i = 0; i < 20 && games().length; i++) await wait(500)
}

/** The game runs beside whatever its developer does: no window, no pointer taken, no sound. */
function quiet() {
  for (const file of ['MouseMixin', 'WindowMixin']) {
    if (!existsSync(join(root, 'src/dev/java/dev/psychomode/dev/mixin', `${file}.java`))) throw new Error(`${file} is missing: the game would take the mouse`)
  }
  const file = join(run, 'options.txt')
  const options = existsSync(file) ? readFileSync(file, 'utf8') : 'preferredGraphicsBackend:"opengl"\nrenderDistance:8\nmaxFps:60\nguiScale:2\npauseOnLostFocus:false\nonboardAccessibility:false\n'
  writeFileSync(file, /^soundCategory_master:/m.test(options) ? options.replace(/^soundCategory_master:.*/m, 'soundCategory_master:0.0') : `${options.trimEnd()}\nsoundCategory_master:0.0\n`)
}

async function up(options) {
  await down()
  mkdirSync(run, { recursive: true })
  if (options.some((o) => o.includes('psychomode.show'))) throw new Error('the window stays hidden')
  quiet()
  // The bundled scripts and the settings as a new player gets them.
  for (const old of ['psychomode/scripts', 'config/psychomode.json', 'client.log']) rmSync(join(run, old), { recursive: true, force: true })
  // Script internals are on, as nobody is there to allow them.
  mkdirSync(join(run, 'config'), { recursive: true })
  writeFileSync(join(run, 'config', 'psychomode.json'), '{ "internals": true, "autostart": ["test/auto"] }')
  mkdirSync(join(run, 'psychomode', 'scripts', 'test'), { recursive: true })
  writeFileSync(join(run, 'psychomode', 'scripts', 'test', 'auto.ts'), "// @description Starts by itself, for the tests\n'started'\n")
  writeFileSync(log, '')
  if (windows) {
    // Made by Windows itself, it outlives the shell this runs in, and its console stays hidden, as do those of its children.
    const quote = (s) => `'${s.replaceAll("'", "''")}'`
    const home = process.env.JAVA_HOME ? `set "JAVA_HOME=${process.env.JAVA_HOME}"&& ` : ''
    const line = `cmd /c "${home}.\\gradlew.bat runClient --console=plain ${options.join(' ')} > run\\client.log 2>&1"`
    const start = `$s = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }
      (Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ${quote(line)}; CurrentDirectory = ${quote(root)}; ProcessStartupInformation = $s }).ReturnValue`
    const failed = execFileSync('powershell', ['-NoProfile', '-Command', start], { windowsHide: true }).toString().trim()
    if (failed !== '0') throw new Error(`Windows did not start it: ${failed}`)
  } else {
    const out = openSync(log, 'w')
    spawn('./gradlew', ['runClient', '--console=plain', ...options], { cwd: root, detached: true, stdio: ['ignore', out, out] }).unref()
  }
  const begun = Date.now()
  while (Date.now() - begun < 900_000) {
    await wait(1000)
    const said = readFileSync(log, 'utf8')
    if (/BUILD FAILED|Game crashed|has crashed/.test(said)) {
      console.log(said.split('\n').filter((l) => /error:|\^|symbol|location|ERROR|Exception|went wrong|at .*psychomode/.test(l)).slice(0, 60).join('\n'))
      process.exit(1)
    }
    const agent = join(run, 'psychomode', 'agent.json')
    if (!existsSync(agent) || statSync(agent).mtimeMs < begun) continue
    const status = await text('status').catch(() => '')
    if (/ at -?\d/.test(status)) {
      await wait(2000)
      return console.log(`up after ${Math.round((Date.now() - begun) / 1000)} s`)
    }
  }
  console.log('not up:', readFileSync(log, 'utf8').slice(-1500))
  process.exit(2)
}

async function watch(name, seconds) {
  const begun = Date.now()
  let last = '', since = begun, shown = 0
  while (Date.now() - begun < seconds * 1000) {
    const now = (await text('status', { script: name, wait: 4 })).trim()
    const what = now.replace(/after [\d.]+ s/, '')
    if (what !== last) since = Date.now()
    last = what
    const runs = /^.*: (running|waiting|paused)/.test(now)
    if (Date.now() - shown > 30_000 || !runs) {
      console.log(now.split('\n').slice(-8).join('\n').slice(0, 900))
      shown = Date.now()
    }
    if (!runs) return
    if (Date.now() - since > 60_000) return console.log('NO PROGRESS')
  }
}

/** Talks to the game as an agent does, through the program that stands in between. */
async function proxy() {
  const child = spawn(join(run, 'psychomode', 'psychomode-mcp.exe'), [], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true })
  const answers = new Map()
  createInterface({ input: child.stdout }).on('line', (l) => { const a = JSON.parse(l); answers.get(a.id)?.(a) })
  let id = 0
  const ask = (method, params) => new Promise((resolve, reject) => {
    answers.set(++id, resolve)
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    setTimeout(() => reject(new Error(`no answer to ${method}`)), 20_000).unref()
  })
  const tool = async (name, args) => (await ask('tools/call', { name, arguments: args })).result.content[0]
  try {
    const checks = {
      initialize: async () => (await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })).result.serverInfo.name,
      'tools/list': async () => ['status', 'run', 'docs', 'save', 'stop', 'screenshot'].every((n) => tools.includes(n)),
      docs: async () => (await tool('docs', {})).text.includes('declare const player'),
      'docs with a search': async () => (await tool('docs', { search: 'smelt' })).text.includes('smelt('),
      'docs of the library': async () => (await tool('docs', {})).text.includes("from './lib.ts'"),
      run: async () => /^result: 42$/m.test((await tool('run', { code: '6 * 7', wait: 10 })).text),
      'a type error, which does not run': async () => /not run[^]*2:8 .*'pos'/.test((await tool('run', { code: 'const a = 1\nplayer.poss()', wait: 10 })).text),
      'an error with its line': async () => /line 2/.test((await tool('run', { code: 'const a: any = null\na.b', wait: 10 })).text),
      screenshot: async () => (await tool('screenshot', {})).data.length > 1000,
      'no such method': async () => (await ask('nothing')).error.code === -32601,
    }
    const tools = (await ask('tools/list')).result.tools.map((t) => t.name)
    const failed = []
    for (const [name, fn] of Object.entries(checks)) if (!(await fn().catch((e) => { console.log(e.message) }))) failed.push(name)
    console.log(failed.length ? `FAIL proxy: ${failed.join(', ')}` : 'ok   the proxy for agents')
    return !failed.length
  } finally {
    child.kill()
  }
}

async function test(names) {
  const tests = join(root, 'dev', 'tests')
  // The bundled scripts as they are now, without a new start.
  const bundled = join(root, 'src/main/resources/psychomode/scripts')
  for (const file of readdirSync(bundled)) copyFileSync(join(bundled, file), join(run, 'psychomode/scripts', file))
  for (const file of readdirSync(join(tests, 'scripts'))) await text('save', { name: `test/${file}`, code: readFileSync(join(tests, 'scripts', file), 'utf8') })
  const files = names.length ? names.map((n) => `${n}.ts`) : readdirSync(tests).filter((f) => f.endsWith('.ts')).sort()
  let bad = names.length || await proxy() ? 0 : 1
  for (const file of files) {
    const out = await text('run', { code: readFileSync(join(tests, file), 'utf8'), wait: 300, name: `test ${file.slice(0, -3)}` })
    const good = /^ALL OK$/m.test(out)
    if (!good) bad++
    console.log(good && !names.length ? `ok   ${file} (${out.match(/after ([\d.]+ s)/)?.[1]})` : out)
  }
  if (bad) console.log(`${bad} FAILED`)
  process.exitCode = bad ? 1 : 0
}

const [what, ...rest] = process.argv.slice(2)
const commands = {
  up: () => up(rest),
  down,
  run: async () => console.log(await text('run', { code: readFileSync(rest[0], 'utf8'), wait: +(rest[1] ?? 60), name: 'test' })),
  script: async () => console.log(await text('run', { script: rest[0], args: JSON.parse(rest[1] ?? '{}'), wait: +(rest[2] ?? 60) })),
  watch: () => watch(rest[0], +(rest[1] ?? 600)),
  status: async () => console.log(await text('status', rest[0] ? { script: rest[0] } : {})),
  stop: async () => console.log(await text('stop', rest[0] ? { script: rest[0] } : {})),
  shot: async () => writeFileSync(rest[0], Buffer.from((await call('screenshot')).data, 'base64')),
  proxy,
  test: () => test(rest),
}
if (!commands[what]) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 13).map((l) => l.slice(3)).join('\n'))
  process.exit(what ? 1 : 0)
}
await commands[what]()
