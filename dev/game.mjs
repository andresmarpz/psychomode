#!/usr/bin/env node
// The debug game of this folder, and the scripts that test the mod in it.
//
//   node dev/game.mjs up [again] [gradle options] builds, and starts the game again if more than scripts has changed
//   node dev/game.mjs speed <times>               runs the game's clock faster, or with 1 as usual
//   node dev/game.mjs save|load <name>            keeps the world as it is now, or goes back to it
//   node dev/game.mjs down                        stops it, and no other game
//   node dev/game.mjs run <file.ts> [seconds]     runs a file as an agent would
//   node dev/game.mjs script <name> [args] [seconds]   runs a saved script; args are JSON
//   node dev/game.mjs watch <name> [seconds]      follows a script until it ends or stands still for a minute
//   node dev/game.mjs status|stop [name]
//   node dev/game.mjs shot <file.png>
//   node dev/game.mjs test [speed=4] [name ...]   runs the scripts in dev/tests; each must end with ALL OK
//
// What goes to main has to pass with speed=1 too: fights and long searches for a way differ when time runs faster.
import { execFileSync, spawn } from 'node:child_process'
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { constants, setPriority } from 'node:os'
import { dirname, join, resolve } from 'node:path'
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
    return lines.filter((l) => l.includes(root) && /-Dpsychomode\.(world|root)=/.test(l)).map((l) => parseInt(l))
  }
  const list = "Get-CimInstance Win32_Process -Filter \"Name like 'java%'\" | ForEach-Object { \"$($_.ProcessId) $($_.CommandLine)\" }"
  const lines = execFileSync('powershell', ['-NoProfile', '-Command', list], { maxBuffer: 1 << 26, windowsHide: true }).toString().split('\n')
  const here = root.toLowerCase()
  return lines.filter((l) => /-Dpsychomode\.(world|root)=/.test(l) && [here, here.replaceAll('\\', '/')].some((r) => l.toLowerCase().includes(`${r}${r.includes('/') ? '/' : '\\'}`))).map((l) => parseInt(l))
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
  let options = existsSync(file) ? readFileSync(file, 'utf8') : 'preferredGraphicsBackend:"opengl"\nrenderDistance:8\nmaxFps:60\nguiScale:2\npauseOnLostFocus:false\nonboardAccessibility:false\n'
  // Vulkan with several games at once has crashed the driver, and with it the player's own game.
  options = /^preferredGraphicsBackend:/m.test(options) ? options.replace(/^preferredGraphicsBackend:.*/m, 'preferredGraphicsBackend:"opengl"') : `preferredGraphicsBackend:"opengl"\n${options}`
  writeFileSync(file, /^soundCategory_master:/m.test(options) ? options.replace(/^soundCategory_master:.*/m, 'soundCategory_master:0.0') : `${options.trimEnd()}\nsoundCategory_master:0.0\n`)
}

const scripts = join(root, 'src/main/resources/psychomode/scripts')

/** The bundled scripts and the test library as they are now, without a new start. */
function renew() {
  const to = join(run, 'psychomode', 'scripts')
  mkdirSync(join(to, 'test'), { recursive: true })
  for (const file of readdirSync(scripts)) if (file.endsWith('.ts')) copyFileSync(join(scripts, file), join(to, file))
  for (const file of readdirSync(join(root, 'dev/tests/scripts'))) copyFileSync(join(root, 'dev/tests/scripts', file), join(to, 'test', file))
}

/** Builds, and writes down how to start the game. */
function build(options) {
  const out = join(run, 'build.log'), file = openSync(out, 'w')
  try {
    // Not through a pipe: Gradle's daemon would keep it open.
    const stdio = ['ignore', file, file], args = ['launchFile', '--console=plain', ...options]
    if (windows) execFileSync('cmd', ['/c', '.\\gradlew.bat', ...args], { cwd: root, stdio, windowsHide: true })
    else execFileSync('./gradlew', args, { cwd: root, stdio })
  } catch {
    console.log(readFileSync(out, 'utf8').split('\n').filter((l) => /error|\^|symbol|location|went wrong|FAILED|> /i.test(l)).slice(0, 60).join('\n'))
    process.exit(1)
  } finally {
    closeSync(file)
  }
}

/** Of all the game runs with, but the scripts, which it reads again by itself. */
function fingerprint() {
  const hash = createHash('sha256').update(readFileSync(join(run, 'launch.args')))
  const add = (dir) => {
    if (dir === join(root, 'build/resources/main/psychomode/scripts') || !existsSync(dir)) return
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((x, y) => (x.name < y.name ? -1 : 1))) {
      if (e.isDirectory()) add(join(dir, e.name))
      else hash.update(e.name).update(readFileSync(join(dir, e.name)))
    }
  }
  for (const dir of ['classes/java/main', 'classes/java/dev', 'resources/main', 'resources/dev']) add(join(root, 'build', dir))
  return hash.digest('hex')
}

const inWorld = async () => / at -?\d/.test(await text('status').catch(() => ''))

async function up(options, second = false) {
  if (options.some((o) => o.includes('psychomode.show'))) throw new Error('the window stays hidden')
  const again = options.includes('again'), begun = Date.now()
  mkdirSync(run, { recursive: true })
  quiet()
  build(options.filter((o) => o !== 'again'))
  const built = Date.now(), stamp = join(run, 'launch.stamp'), now = fingerprint()
  if (!again && existsSync(stamp) && readFileSync(stamp, 'utf8') === now && games().length && await inWorld()) {
    renew()
    return console.log(`already up with this code; the scripts are new (${Math.round((Date.now() - begun) / 1000)} s)`)
  }
  await down()
  // The bundled scripts and the settings as a new player gets them.
  for (const old of ['psychomode/scripts', 'config/psychomode.json', 'psychomode/agent.json', 'launch.stamp']) rmSync(join(run, old), { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
  // Script internals are on, as nobody is there to allow them.
  mkdirSync(join(run, 'config'), { recursive: true })
  writeFileSync(join(run, 'config', 'psychomode.json'), '{ "internals": true }')
  const java = readFileSync(join(run, 'launch.java'), 'utf8').trim(), mark = `-Dpsychomode.root=${root.replaceAll('\\', '/')}/`
  if (windows) {
    // Made by Windows itself, it outlives the shell this runs in, and its console stays hidden. Below normal, so that it takes only what others leave.
    const quote = (s) => `'${s.replaceAll("'", "''")}'`
    const line = `cmd /c ""${java}" "${mark}" @launch.args > client.log 2>&1"`
    const start = `$s = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0; PriorityClass = [uint32]16384 }
      (Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ${quote(line)}; CurrentDirectory = ${quote(run)}; ProcessStartupInformation = $s }).ReturnValue`
    const failed = execFileSync('powershell', ['-NoProfile', '-Command', start], { windowsHide: true }).toString().trim()
    if (failed !== '0') throw new Error(`Windows did not start it: ${failed}`)
  } else {
    const out = openSync(log, 'w')
    const game = spawn(java, [mark, '@launch.args'], { cwd: run, detached: true, stdio: ['ignore', out, out] })
    setPriority(game.pid, constants.priority.PRIORITY_BELOW_NORMAL)
    game.unref()
  }
  while (Date.now() - built < 600_000) {
    await wait(500)
    const said = existsSync(log) ? readFileSync(log, 'utf8') : ''
    if (/Game crashed|has crashed|Exception in thread "main"|Incompatible mods|Could not find or load/.test(said)) {
      console.log(said.split('\n').filter((l) => /ERROR|Exception|Error|at .*psychomode/.test(l)).slice(0, 60).join('\n'))
      process.exit(1)
    }
    if (/Using graphics backend (?!OpenGL)/.test(said)) {
      // A new folder: the game has written its options anew, without that one.
      for (const pid of games()) process.kill(pid, 'SIGKILL')
      for (let i = 0; i < 40 && games().length; i++) await wait(500)
      if (second) throw new Error('the game does not start with OpenGL')
      return up([...options, 'again'], true)
    }
    if (!existsSync(join(run, 'psychomode', 'agent.json')) || !await inWorld()) continue
    writeFileSync(stamp, now)
    renew()
    return console.log(`up: built in ${Math.round((built - begun) / 1000)} s, started in ${Math.round((Date.now() - built) / 1000)} s`)
  }
  console.log('not up:', readFileSync(log, 'utf8').slice(-1500))
  process.exit(2)
}

const command = (what) => text('run', { name: 'dev', code: `// @background\nplayer.command('dev ${what}')`, wait: 2 })

/** Keeps the world with what scripts remember, or puts it back; much quicker than a new start. */
async function checkpoint(what, name) {
  if (!/^\w+$/.test(name ?? '')) throw new Error('a name of letters and digits')
  const said = join(run, 'checkpoints', 'last.txt'), begun = Date.now()
  rmSync(said, { force: true })
  await command(`${what} ${name}`).catch(() => {})
  while (Date.now() - begun < 90_000) {
    await wait(150)
    const now = existsSync(said) ? readFileSync(said, 'utf8') : ''
    if (!now) continue
    console.log(`${now} (${((Date.now() - begun) / 1000).toFixed(1)} s)`)
    if (now.startsWith('failed')) process.exitCode = 1
    return
  }
  console.log('no answer to', what, name)
  process.exitCode = 1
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

async function test(words) {
  const names = words.filter((w) => !w.startsWith('speed=')), speed = +(words.find((w) => w.startsWith('speed='))?.slice(6) ?? 4)
  const tests = join(root, 'dev', 'tests')
  renew()
  await command(`speed ${speed}`)
  const files = names.length ? names.map((n) => `${n}.ts`) : readdirSync(tests).filter((f) => f.endsWith('.ts')).sort()
  let bad = 0
  for (const file of files) {
    const name = `test ${file.slice(0, -3)}`, begun = Date.now()
    let out = await text('run', { code: readFileSync(join(tests, file), 'utf8'), wait: 60, name }).catch((e) => `the game is gone: ${e.cause ?? e}`)
    while (/^.*: running/.test(out) && Date.now() - begun < 900_000) out = await text('status', { script: name, wait: 60 }).catch((e) => `the game is gone: ${e.cause ?? e}`)
    const good = /^ALL OK$/m.test(out)
    if (!good) bad++
    console.log(good && !names.length ? `ok   ${file} (${out.match(/after ([\d.]+ s)/)?.[1]})` : out)
  }
  await command('speed 1')
  if (bad) console.log(`${bad} FAILED at ${speed} times the speed`)
  process.exitCode = bad ? 1 : 0
}

const [what, ...rest] = process.argv.slice(2)
const commands = {
  up: () => up(rest),
  down,
  speed: async () => { await command(`speed ${+rest[0]}`) },
  save: () => checkpoint('save', rest[0]),
  load: () => checkpoint('load', rest[0]),
  run: async () => renew() ?? console.log(await text('run', { code: readFileSync(rest[0], 'utf8'), wait: +(rest[1] ?? 60), name: 'test' })),
  script: async () => renew() ?? console.log(await text('run', { script: rest[0], args: JSON.parse(rest[1] ?? '{}'), wait: +(rest[2] ?? 60) })),
  watch: () => watch(rest[0], +(rest[1] ?? 600)),
  status: async () => console.log(await text('status', rest[0] ? { script: rest[0] } : {})),
  stop: async () => console.log(await text('stop', rest[0] ? { script: rest[0] } : {})),
  shot: async () => writeFileSync(rest[0], Buffer.from((await call('screenshot')).data, 'base64')),
  test: () => test(rest),
}
if (!commands[what]) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport')[0].split('\n').slice(1).map((l) => l.slice(3)).join('\n'))
  process.exit(what ? 1 : 0)
}
await commands[what]()
