#!/usr/bin/env node
// The debug game of this folder, and the scripts that test the mod in it.
//
//   node dev/game.mjs build [gradle tasks]       builds, one copy of this repository at a time; the log is run/build.log.
//                                                 `build first`, `up first` and `test first` go ahead of all who wait: only
//                                                 for what lands on main or goes to the player
//   node dev/game.mjs room <program> [args]      runs another compiler when it is its turn to build, in the folder it is called in
//   node dev/game.mjs up [gradle options]         builds, starts the game again and waits until it is in the test world;
//                                                 it draws 5 pictures a second, with fps=0 as many as the game does
//   node dev/game.mjs speed <times>               runs the game's clock faster, or with 1 as usual
//   node dev/game.mjs save|load <name>            keeps the world, the player and what scripts remember, or goes back to it
//   node dev/game.mjs checkpoints                 whether a load brings back all of it, after a new start of the game too
//   node dev/game.mjs server [delay=150] [jitter=15]   takes the game to a server of its own, so many ms away and back
//   node dev/game.mjs installed                   the same with the jar in build/libs, outside Gradle, beside copies of the
//                                                 player's own mods; for the other commands set PSYCHOMODE_RUN=run/installed;
//                                                 `installed clean`: only with Fabric API, as on the first start of
//                                                 a new player, in run/clean, which it empties
//   node dev/game.mjs marrow build                builds Marrow as in marrow/UPSTREAM with marrow/patches, unless that is done;
//                                                 BLOOD_HOME and LLVM_HOME are the folders of Blood and LLVM
//   node dev/game.mjs marrow check [packages]     compiles the mod, or packages of ours, and the tests, without a turn;
//   node dev/game.mjs marrow mod                  tests marrow/psychomode against Marrow's simulated host and builds it;
//                                                 `up` puts it into the game's mods folder
//   node dev/game.mjs marrow up [dry] [now]       builds Marrow and starts the game with it, hidden, in run/marrow/game, and
//                                                 a watchdog that ends it if it shows itself; with dry only says how. BLOOD_HOME
//                                                 and LLVM_HOME may also stand in run/marrow/tools.json
//   node dev/game.mjs marrow down                 ends that game, keeps its log in run/marrow/game/marrow.log
//   node dev/game.mjs marrow state|log            what it says of itself, and all that was logged (marrow.Core.log too)
//   node dev/game.mjs marrow shot <file.png>
//   node dev/game.mjs marrow config <key> <value>   a setting that a mod reads with marrow.Core.cfg_get_str
//   node dev/game.mjs marrow cmd <command>        a command as the server's operator, from the world's spawn
//   node dev/game.mjs marrow run <file.ts> [s]    runs a script in it and shows what it says; `marrow stop` ends all
//   node dev/game.mjs marrow test <name ...>      runs these live tests of dev/tests in it
//   node dev/game.mjs down                        stops it, and no other game
//   node dev/game.mjs run <file.ts> [seconds]     runs a file as an agent would
//   node dev/game.mjs script <name> [args] [seconds]   runs a saved script; args are JSON
//   node dev/game.mjs watch <name> [seconds]      follows a script until it ends or stands still for a minute
//   node dev/game.mjs status|stop [name]
//   node dev/game.mjs shot <file.png>
//   node dev/game.mjs proxy                       asks it through psychomode-mcp.exe, as agents do
//   node dev/game.mjs test [speed=4 | delay=150] name ...   runs these scripts of dev/tests in the game that is up; each must end
//                                                 with ALL OK. What goes to main passes without speed too: long searches for a
//                                                 way take more ticks then
//   node dev/game.mjs test [speed=4] [games=3]    all of them, in games of its own that it starts and stops: the first when it is
//                                                 its turn, others where there is room and nobody waits. No `up` before it.
//                                                 `test first` waits for each of its places, and keeps them to the end
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, statfsSync, utimesSync, writeFileSync } from 'node:fs'
import { constants, setPriority, tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import * as marrow from './marrow.mjs'
import { write as schematics } from './schematics.mjs'
import { EULA, accepted, state, tell } from './server.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const installed = process.argv[2] === 'installed', clean = installed && process.argv[3] === 'clean'
const run = installed ? join(root, 'run', clean ? 'clean' : 'installed') : resolve(root, process.env.PSYCHOMODE_RUN ?? 'run'), log = join(run, 'client.log')
const windows = process.platform === 'win32'
/** The games of a whole suite have a folder and a place each; any other is the one game of this copy. */
const suites = join(root, 'run', 'suite'), more = join(suites, 'more')
/** The game with Marrow has a folder and a place of its own, beside the Fabric game of this copy. */
const marrowGame = join(run, 'marrow', 'game')
const me = run.startsWith(suites) ? run : process.argv[2] === 'marrow' && ['up', 'down'].includes(process.argv[3]) ? marrowGame : root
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

/** Whether an answer tells of a script that has not ended. */
const goesOn = (answer) => /^.*: (running|waiting|paused) after/.test(answer)

/** Runs a script until it ends or the time is up. The game answers sooner when there is news, such as a death; that is not the end. */
async function ran(args, seconds) {
  const until = Date.now() + seconds * 1000
  let now = await text('run', { ...args, wait: Math.min(seconds, 300) }), all = now
  while (goesOn(now) && Date.now() < until) all += `\n${now = await text('status', { script: args.name ?? args.script, wait: Math.min((until - Date.now()) / 1000, 300) })}`
  return all
}

/**
 * This computer has room for so many test games and builds, of all copies together; for one game less while the player
 * plays. With four the processor is still half idle, but the servers of several stand still for 2 to 4 s at the same moment.
 */
const ROOM = { game: +(process.env.PSYCHOMODE_GAMES ?? 3), build: 1, check: 2 }
/**
 * What has to be left of the memory that Windows can still promise, in GB, before one more game or build begins. When it
 * ran out, Windows closed the test game and its own dwm.exe, which draws the desktop.
 */
const SPARE = { game: +(process.env.PSYCHOMODE_SPARE ?? 6), build: +(process.env.PSYCHOMODE_SPARE ?? 4), check: +(process.env.PSYCHOMODE_SPARE ?? 2) }
/** What is left now. Free memory says nothing here: what programs have asked for counts, used or not. */
const spare = () => {
  if (!windows) return Infinity
  try { return +execFileSync('powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).toString() / 1024 ** 2 } catch { return Infinity }
}
/** What has to be free on the disk, in GB: the page file grows into it, and a full one breaks builds and worlds. */
const DISK = +(process.env.PSYCHOMODE_DISK ?? 5)
const disk = () => { try { const s = statfsSync(root); return s.bavail * s.bsize / 1024 ** 3 } catch { return Infinity } }
/** Whether the player's own game runs. Test games and Gradle are java.exe. When it can't be told, it does. */
const playing = () => { try { return windows && /javaw\.exe/i.test(execFileSync('tasklist', ['/FI', 'IMAGENAME eq javaw.exe', '/NH'], { windowsHide: true }).toString()) } catch { return true } }
const alive = (pid) => { try { return process.kill(pid, 0) } catch { return false } }
const places = (kind) => Array.from({ length: ROOM[kind] }, (_, i) => join(tmpdir(), 'psychomode-slots', `${kind}-${i}.json`))
const holder = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return null } }

/** Those who wait for a place, the first to come first. Who has not looked for a minute, or is gone, waits no more. */
function waiting(kind) {
  const dir = join(tmpdir(), 'psychomode-slots')
  return readdirSync(dir).filter((f) => f.startsWith(`wait-${kind}-`)).sort().filter((f) => {
    try {
      if (alive(+f.match(/(\d+)$/)[1]) && Date.now() - statSync(join(dir, f)).mtimeMs < 60_000) return true
      rmSync(join(dir, f), { force: true })
    } catch {}
    return false
  })
}

/**
 * Waits for room, in the order of arrival. A place is free again when its owner gives it back, or is gone. With `now` it
 * waits for nobody, and gives false when there is no room or others were first. With `first` it goes ahead of all others.
 */
async function take(kind, { now = false, first = false } = {}) {
  // The line goes by these names, so a 0 for the time is before everyone, also for copies that don't know `first`.
  const dir = join(tmpdir(), 'psychomode-slots'), ticket = `wait-${kind}-${first || process.env.PSYCHOMODE_FIRST === '1' ? 0 : Date.now()}-${process.pid}`
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, ticket), me)
  try {
    return await turn(kind, dir, ticket, now, first)
  } finally {
    rmSync(join(dir, ticket), { force: true })
  }
}

async function turn(kind, dir, ticket, now, first) {
  let short = false
  for (let told = false; ; told = true) {
    if (first && me !== root && !wanted()) return false
    try { utimesSync(join(dir, ticket), new Date(), new Date()) } catch { writeFileSync(join(dir, ticket), me) }
    const before = waiting(kind).indexOf(ticket)
    const free = places(kind)
    // Two, also for one with a limit of its own: it would hold up the line while a place is free.
    if (before <= 0 && kind === 'game' && free.length > 2 && playing()) free.length = 2
    const left = before <= 0 ? spare() : Infinity, room = before <= 0 ? disk() : Infinity
    const lacks = left < SPARE[kind] ? `${left.toFixed(1)} GB of memory left, ${SPARE[kind]} needed` : room < DISK ? `${room.toFixed(1)} GB of the disk free, ${DISK} needed` : ''
    if (lacks && !short) console.log(`waiting: ${lacks}`)
    short = !!lacks
    if (before <= 0 && !short) for (const file of free) {
      const by = holder(file)
      if (by && by.root !== me && !alive(by.pid) && !(kind === 'game' && plays(by.root))) {
        // Looking for its game takes a second or more, and someone else may have the place by now.
        const now = holder(file)
        if (now?.root === by.root && now.pid === by.pid) rmSync(file, { force: true })
      }
      if (by?.root === me) rmSync(file, { force: true })
      try {
        writeFileSync(file, JSON.stringify({ root: me, pid: process.pid }), { flag: 'wx' })
        return true
      } catch (e) {
        if (e.code !== 'EEXIST') throw e
      }
    }
    if (now) return false
    if (!told) console.log(`waiting for room for a ${kind}, ${Math.max(0, before)} before; held by ${places(kind).map((f) => holder(f)?.root).join(', ')}`)
    await wait(5000)
  }
}
/** Whether a suite still has enough to do for one more game, and goes on at all: it writes its number there. */
const wanted = () => { try { return alive(+readFileSync(more, 'utf8')) } catch { return false } }
/** Whether a folder's game runs; also when that can't be told, or its place would go to another. */
const plays = (root) => { try { return games(root).length > 0 } catch { return true } }
const give = (kind) => { for (const file of places(kind)) if (holder(file)?.root === me) rmSync(file, { force: true }) }

/** The processes of a folder's game: its command line names both the folder and the test world. Those of a suite are not the copy's own. */
function games(root = me) {
  // A game with Marrow is not the Fabric game of the folder it lies in. Older copies don't know that and count it.
  const marrows = (line) => !root.endsWith(join('marrow', 'game')) && line.includes('-Dpsychomode.marrow')
  const others = (line) => marrows(line) || !root.includes(join('run', 'suite')) && line.toLowerCase().replaceAll('\\', '/').includes(`${root.toLowerCase().replaceAll('\\', '/')}/run/suite/`)
  return gamesBelow(root, others)
}
function gamesBelow(root, others) {
  if (!windows) {
    const lines = execFileSync('ps', ['-axww', '-o', 'pid=,command=']).toString().split('\n')
    return lines.filter((l) => l.includes(root) && l.includes('-Dpsychomode.world=') && !others(l)).map((l) => parseInt(l))
  }
  const list = "$ErrorActionPreference = 'Stop'; Get-CimInstance Win32_Process -Filter \"Name like 'java%'\" | ForEach-Object { \"$($_.ProcessId) $($_.CommandLine)\" }"
  const lines = execFileSync('powershell', ['-NoProfile', '-Command', list], { maxBuffer: 1 << 26, windowsHide: true }).toString().split('\n')
  const here = root.toLowerCase()
  return lines.filter((l) => l.includes('-Dpsychomode.world=') && !others(l) && [here, here.replaceAll('\\', '/')].some((r) => l.toLowerCase().includes(`${r}${r.includes('/') ? '/' : '\\'}`))).map((l) => parseInt(l))
}

/**
 * Compiling takes only what the games leave: at the lowest priority, which Gradle's own processes and cargo take over from
 * whoever starts them, and on two cores. With more, the servers of the test games stood still for up to a minute.
 */
const JOBS = process.env.CARGO_BUILD_JOBS ?? '2'
// A daemon that is there already would keep the priority of whoever started it.
const SPARING = ['--no-daemon', '--max-workers=2', '--console=plain']

/** What the game is built of; the same means that there is nothing to build. */
function sources(options) {
  const h = createHash('sha1').update(options.join(' '))
  const add = (path) => {
    const file = join(root, path)
    if (!existsSync(file)) return
    if (statSync(file).isDirectory()) return readdirSync(file).sort().forEach((f) => add(join(path, f)))
    h.update(`${path}\n`).update(readFileSync(file))
  }
  for (const p of ['build.gradle', 'settings.gradle', 'gradle.properties', 'gradle', 'LICENSE', 'THIRD-PARTY.md', 'src/main', 'src/dev', ...['native', 'native/mcp'].flatMap((n) => ['src', 'Cargo.toml', 'Cargo.lock', 'build.rs'].map((f) => `${n}/${f}`))]) add(p)
  return h.digest('hex')
}

/**
 * Builds the game to start, unless it is there already: Gradle takes 15 s to find that out. It waits for its turn like any
 * other build: two at once took 60 % of the processor, and the servers of the test games stand still when it is full.
 */
async function ready(options = [], first = false) {
  const file = join(root, 'build', 'launch.key'), now = sources(options)
  if (existsSync(file) && readFileSync(file, 'utf8') === now) return true
  await take('build', { first })
  try {
    // What it builds is what is there now, not what was there before the wait.
    const built = sources(options)
    if (!await gradle(['launch', ...options])) return false
    writeFileSync(file, built)
    return true
  } finally {
    give('build')
  }
}

/** Gives whether it went well, and says what did not. */
async function gradle(tasks) {
  mkdirSync(join(root, 'run'), { recursive: true })
  // Whatever this builds, it may be of other sources.
  rmSync(join(root, 'build', 'launch.key'), { force: true })
  const file = join(root, 'run', 'build.log'), out = openSync(file, 'w')
  const [program, first] = windows ? ['cmd.exe', ['/c', '.\\gradlew.bat']] : ['./gradlew', []]
  // What this starts begins with its priority. Raising it again is only for Windows: others may not.
  setPriority(constants.priority.PRIORITY_LOW)
  const child = spawn(program, [...first, ...tasks, ...SPARING], { cwd: root, windowsHide: true, stdio: ['ignore', out, out], env: { ...process.env, CARGO_BUILD_JOBS: JOBS } })
  const code = await new Promise((done) => child.on('exit', done))
  if (windows) setPriority(constants.priority.PRIORITY_BELOW_NORMAL)
  const said = readFileSync(file, 'utf8').split('\n')
  console.log(code ? said.filter((l) => /error|FAILED|warning:|went wrong|^\s+at .*psychomode/.test(l)).slice(0, 60).join('\n') || said.slice(-20).join('\n') : said.findLast((l) => l.startsWith('BUILD')))
  return !code
}

async function build(words) {
  const tasks = words.filter((w) => w !== 'first')
  await take('build', { first: words.includes('first') })
  try {
    process.exitCode = await gradle(tasks.length ? tasks : ['build']) ? 0 : 1
  } finally {
    give('build')
  }
}

/** Builds Marrow, all of it in one turn, and only if its sources changed and no other worktree has them built. */
async function marrowBuild() {
  const there = () => {
    const p = marrow.plan(root)
    if (marrow.built(p)) return 'Marrow is built already'
    const from = marrow.borrow(p)
    return from && `Marrow is taken from ${from}, which has it built`
  }
  const before = there()
  if (before) return console.log(before)
  await take('build')
  try {
    // What it builds is what is there now, not what was there before the wait; meanwhile another may have built it.
    const now = there()
    if (now) return console.log(now)
    const p = marrow.plan(root)
    mkdirSync(join(root, 'run'), { recursive: true })
    // What this starts begins with its priority.
    setPriority(constants.priority.PRIORITY_LOW)
    await marrow.make(p, join(root, 'run', 'build.log'))
  } finally {
    if (windows) setPriority(constants.priority.PRIORITY_BELOW_NORMAL)
    give('build')
  }
}

/** Throws for a name that the mod has twice, and for a package of ours that is used but not named in the deps. */
function marrowNames() {
  const mod = join(root, 'marrow', 'psychomode'), twice = [...new Set([...marrow.clashes(mod), ...marrow.clashes(mod, join(root, 'marrow', 'testkit', 'psychomode'))])]
  if (twice.length) throw new Error(`a name can only be used once in the mod:\n${twice.join('\n')}`)
  const packages = join(root, 'marrow', 'packages')
  for (const dir of [mod, ...readdirSync(packages).map((name) => join(packages, name))].filter((d) => existsSync(join(d, 'package.blood')))) {
    // A package may name itself.
    const missing = marrow.undeclared(dir).filter((name) => name !== basename(dir))
    if (missing.length) throw new Error(`${join(dir, 'package.blood')} has to name ${missing.join(', ')} in its deps: its files use it`)
  }
}

/**
 * Whether the mod compiles, with its tests: for each change before `marrow mod`. It waits for no build, but two run at
 * most: after a new Marrow six at once took 3 GB while Windows had less than 1 left, and none was done in 10 minutes.
 * With names of packages of ours, whether those do: the tests of a package are not checked with the mod.
 */
async function marrowCheck(words) {
  const unknown = words.filter((name) => !existsSync(join(root, 'marrow', 'packages', name, 'package.blood')))
  if (unknown.length) throw new Error(`marrow check takes names of folders in marrow/packages, not ${unknown.join(' ')}`)
  marrowNames()
  const p = marrow.plan(root)
  if (!existsSync(join(p.src, 'packages'))) throw new Error('Marrow is not here yet: `marrow build` first')
  if (windows) setPriority(constants.priority.PRIORITY_LOW)
  await take('check')
  try {
    for (const name of words) await marrow.checkMod(p, join(root, 'run', 'check.log'), { what: `packages/${name}` })
    if (words.length) return console.log(`compiles with its tests: ${words.join(' ')}`)
    for (const testkit of [false, true]) await marrow.checkMod(p, join(root, 'run', testkit ? 'check-testkit.log' : 'check.log'), { testkit })
    console.log('the mod and its tests compile; `marrow mod` runs them')
  } finally {
    give('check')
  }
}

/** Tests our mod for Marrow and builds it, in a turn of its own; `up` only builds it. */
async function marrowMod(words, { test = true, testkit = false } = {}) {
  const [check, ...more] = words
  if (more.length || (check && !marrow.CHECKS.includes(check))) throw new Error(`marrow mod takes ${marrow.CHECKS.join(' or ')} or nothing, not ${words.join(' ')}`)
  if (!check) marrowNames()

  await marrowBuild()
  await take('build')
  try {
    // At the lowest priority the tests got 12 s of the processor in 9 minutes beside another program, and ran out of time.
    setPriority(constants.priority.PRIORITY_BELOW_NORMAL)
    await marrow.makeMod(marrow.plan(root), join(root, 'run', 'build.log'), { test, check, testkit })
    // `marrow mod` also tests what only test games get.
    if (test && !check && !testkit) await marrow.makeMod(marrow.plan(root), join(root, 'run', 'build-testkit.log'), { test, testkit: true })
    const made = check ? `${check}.bmod.dll` : testkit ? marrow.TEST_MOD : marrow.BUILT_MOD
    console.log(`${join(root, 'run', 'marrow', 'out', made)} ${test && !check ? 'tested and built' : 'built'}`)
  } finally {
    if (windows) setPriority(constants.priority.PRIORITY_BELOW_NORMAL)
    give('build')
  }
}

/** Silence, and none of the player's own variables for Java: the last of them could show the window. */
const MARROW_SETTINGS = ['ALSOFT_DRIVERS=null', '_JAVA_OPTIONS=', 'JAVA_TOOL_OPTIONS=', 'JDK_JAVA_OPTIONS=']

/**
 * What scripts need in the game with Marrow: the engine's library beside the mod, and the scripts they may import, the
 * bundled ones and those of the live tests.
 */
function marrowScripts(dir) {
  const engine = join(root, 'native', 'target', 'release', 'psychomode.dll')
  if (existsSync(engine)) copyFileSync(engine, join(dir, 'mods', 'psychomode_engine.dll'))
  else console.log(`no scripts in this game: there is no engine library at ${engine}`)
  const scripts = join(dir, 'psychomode', 'scripts'), bundled = join(root, 'src', 'main', 'resources', 'psychomode')
  mkdirSync(scripts, { recursive: true })
  cpSync(join(bundled, 'scripts'), scripts, { recursive: true })
  cpSync(join(bundled, 'api.d.ts'), join(scripts, 'api.d.ts'))
  cpSync(join(root, 'dev', 'tests', 'scripts'), join(scripts, 'test'), { recursive: true })
}

/** Runs a file as a script in the game with Marrow and shows what it says; gives how it ended. */
async function marrowScript(file, seconds, show = console.log, name = basename(file, '.ts')) {
  const tag = `r${Date.now().toString(36)}`, { next_seq } = await marrow.ask(marrowGame, '/logs')
  await marrow.sendScript(marrowGame, tag, name, readFileSync(file, 'utf8'))
  return marrow.followScript(marrowGame, tag, next_seq, seconds, show)
}

async function marrowRun([file, seconds = 60]) {
  if (!file) throw new Error('marrow run <file.ts> [seconds]')
  marrowRuns()
  const ended = await marrowScript(file, Number(seconds))
  if (ended === 'going') console.log('it still runs; `marrow stop` ends it')
  process.exitCode = ended === 'done' || ended === 'going' ? 0 : 1
}

async function marrowStop() {
  marrowRuns()
  await marrow.stopScripts(marrowGame, `s${Date.now().toString(36)}`)
}

/**
 * Live tests of dev/tests in the game with Marrow that is up, printed and written as `test` does for Fabric: what each
 * says, or a line each when none is named, and the logs in run/suite/logs. `limit=1800` gives each so many seconds
 * instead of 600: beside other programs a sound test can take three times as long.
 */
async function marrowTest(words) {
  marrowRuns()
  const given = words.find((w) => w.startsWith('limit=')), names = words.filter((w) => w !== given)
  const limit = given ? Number(given.slice(6)) : 600
  if (!(limit > 0)) throw new Error(`${given} is no number of seconds`)
  const tests = join(root, 'dev', 'tests'), logs = join(root, 'run', 'suite', 'logs')
  const files = names.length ? names.map((n) => `${n}.ts`) : readdirSync(tests).filter((f) => f.endsWith('.ts')).sort()
  mkdirSync(logs, { recursive: true })
  const bad = [], start = Date.now()
  for (const file of files) {
    const lines = [], begun = Date.now()
    // A script's own lines, as they are; how it ended when that was not by itself.
    // Under its own name, as `test` does: many a test is named like the script that it calls.
    const ended = await marrowScript(join(tests, file), limit, (line) => {
      if (line !== 'started') lines.push(line.replace(/^log \d /, '').replace(/^done (undefined|null)$/, '').replace(/^done /, ''))
    }, `test ${file.slice(0, -3)}`)
    // Or it would go on beside the next one.
    if (ended === 'going') {
      await marrowStop()
      lines.push('stopped, as it took too long')
    }
    const took = `${((Date.now() - begun) / 1000).toFixed(1)} s`
    const out = [...lines.filter(Boolean), `${ended} after ${took}`].join('\n')
    const good = ended === 'done' && /^ALL OK$/m.test(out)
    writeFileSync(join(logs, `${file}.log`), `${out}\n`)
    if (!good) bad.push(file)
    console.log(names.length ? out : good ? `ok   ${file} (${took})` : `${out}\nFAILED ${file}`)
  }
  console.log(`${bad.length ? `${bad.length} FAILED: ${bad.join(', ')}` : 'ALL OK'} after ${Math.round((Date.now() - start) / 1000)} s; what each said is in run/suite/logs`)
  process.exitCode = bad.length ? 1 : 0
}
/** Starts the game with Marrow and waits until it is in the test world; with `dry` it only says how. */
async function marrowUp(words, again = false) {
  const check = words.find((w) => marrow.CHECKS.includes(w))
  const unknown = words.filter((w) => w !== 'dry' && w !== 'now' && w !== check)
  if (unknown.length) throw new Error(`marrow up knows dry and now, not ${unknown.join(' ')}`)
  if (!windows) throw new Error('marrow up is only for Windows so far')
  // A dry run says how the game would start; it builds Marrow for that and not the mod.
  await (words.includes('dry') ? marrowBuild() : marrowMod(check ? [check] : [], { test: false, testkit: !check }))
  const p = marrow.plan(root), dir = marrowGame, host = join(dir, 'host'), list = join(dir, 'java.args'), said = join(dir, 'client.log')
  const { java, args } = marrow.launch(p, dir, host)
  // By these the game is found again, and not taken for the Fabric one.
  const own = ['-Dpsychomode.world=psychotest', '-Dpsychomode.marrow=true', `@${list}`]
  const line = commandLine(java, own, MARROW_SETTINGS), jar = 'marrow-agent-core.jar'
  const shows = marrow.unhidden(join(p.out, jar))
  const world = join(dir, 'saves', 'psychotest'), from = join(root, 'run', 'saves', 'psychotest')
  const worldless = !existsSync(world) && !existsSync(from) && 'there is no test world yet; `node dev/game.mjs up` makes it once'
  if (words.includes('dry')) {
    console.log([`in ${dir}:`, line, '', `${list}:`, ...args].join('\n'))
    for (const why of [shows, worldless]) if (why) console.log(`\nwithout dry it would not start: ${why}`)
    return
  }
  if (shows) throw new Error(`not started: ${shows}`)
  if (worldless) throw new Error(worldless)
  if (games(dir).length) throw new Error(`a game with Marrow runs in ${dir} already, process ${games(dir).join(', ')}`)
  if (!await take('game', { now: words.includes('now') })) process.exit(3)
  let dog
  try {
    mkdirSync(host, { recursive: true })
    // Copies, so that the next build does not find its own files held by the game.
    for (const file of marrow.OUTPUTS) copyFileSync(join(p.out, file), join(host, file))
    const still = marrow.unhidden(join(host, jar))
    if (still) throw new Error(`not started: ${still}`)
    marrow.devAgent(root, p, host)
    mkdirSync(join(dir, 'mods'), { recursive: true })
    // Only what was asked for: ours reads the world, which a run without a reader must not. `psychomode.bmod.dll` is
    // how it was installed before.
    rmSync(join(dir, marrow.MOD), { force: true })
    for (const other of ['psychomode', ...marrow.CHECKS]) rmSync(join(dir, 'mods', `${other}.bmod.dll`), { force: true })
    if (check) copyFileSync(join(p.out, `${check}.bmod.dll`), join(dir, 'mods', `${check}.bmod.dll`))
    else {
      copyFileSync(join(p.out, marrow.TEST_MOD), join(dir, marrow.MOD))
      marrowScripts(dir)
      // Where the mod reads schematics on Marrow.
      schematics(join(dir, 'config', 'psychomode', 'schematics'))
    }
    if (!existsSync(world)) cpSync(from, world, { recursive: true, filter: (f) => !f.endsWith('session.lock') })
    silence(join(dir, 'options.txt'))
    for (const n of ['java', 'jna', 'lwjgl', 'netty']) mkdirSync(join(dir, 'natives', n), { recursive: true })
    writeFileSync(list, args.map((a) => `"${a.replaceAll('\\', '\\\\')}"`).join('\n'))
    writeFileSync(said, '')
    // What the last game left would be taken for this one's.
    rmSync(join(dir, '.marrow', 'control.json'), { force: true })
    dog = await startWatchdog(dir)
    const begun = Date.now()
    create(line, dir)
    while (Date.now() - begun < 300_000) {
      await wait(1000)
      const log = readFileSync(said, 'utf8'), seen = marrow.watched(dir)
      if (/KILLED|no game came/.test(seen) || !alive(dog)) throw new Error(`the watchdog ended it, or is gone:\n${seen}`)
      if (/ game \d+ ended /.test(seen)) throw new Error(`it ended again:\n${log.slice(-1500)}`)
      if (/Game crashed|has crashed|---- Minecraft Crash|Exception in thread "main"|HostCoreAgent\.premain failed|Failed to load level data|^Error: /m.test(log)) {
        throw new Error(`it did not come up:\n${log.split('\n').filter((l) => /Marrow|ERROR|Exception/.test(l)).slice(0, 60).join('\n')}`)
      }
      if (/Using graphics backend (?!OpenGL)/.test(log)) throw new Error('it started without OpenGL and was stopped; try once more')
      if (/Tester joined the game/.test(log)) {
        console.log(`up after ${Math.round((Date.now() - begun) / 1000)} s, process ${games(dir).join(', ')}, watched by ${dog}`)
        // The mod's first lines come with its first ticks.
        await wait(2000)
        const { entries } = await marrow.ask(dir, '/logs').catch((e) => ({ entries: [{ level: 1, mod_id: 'dev', msg: e.message }] }))
        // A mod is there as mod_<its slot>; the runtime and the agent are only worth it when something is wrong.
        for (const e of entries.filter((e) => e.level > 0 || !['runtime', 'agent'].includes(e.mod_id))) console.log(marrow.logLine(e))
        // Around a dead character the server holds no chunks, so Marrow shows none: every block reads as not loaded.
        await marrowSay('gamerule immediate_respawn true')
        if (!(await marrowSay('data get entity Tester Health')).some((l) => / data: 0\.0f$/.test(l))) return
        if (again) throw new Error('the character of this world stays dead')
        console.log('its character was saved dead; starting once more, which brings it back')
        await marrowDown()
        return await marrowUp(words, true)
      }
    }
    throw new Error(`not up:\n${readFileSync(said, 'utf8').slice(-1500)}`)
  } catch (e) {
    for (const pid of games(dir)) process.kill(pid, 'SIGKILL')
    // Or it would wait on, and write of that into the log of the next start.
    if (dog && alive(dog)) process.kill(dog, 'SIGKILL')
    give('game')
    throw e
  }
}

/** Starts the watchdog of a game's folder and gives its process id, or throws: no game starts unwatched. */
async function startWatchdog(dir) {
  rmSync(join(dir, 'watchdog.log'), { force: true })
  const quoted = marrow.watchdog(dir).map((a) => a.startsWith('-') ? a : `"${a}"`)
  create(`powershell -WindowStyle Hidden ${quoted.join(' ')}`, dir)
  for (let i = 0; i < 100; i++) {
    const pid = marrow.watched(dir).match(/ watching .* as (\d+),/)?.[1]
    if (pid && alive(+pid)) return +pid
    await wait(300)
  }
  throw new Error('not started: the watchdog of the game does not run')
}

/** The game with Marrow of this folder, which the commands below talk to. */
function marrowRuns() {
  const pids = games(marrowGame)
  if (!pids.length) throw new Error('no game with Marrow runs here; `node dev/game.mjs marrow up` starts one')
  return pids
}

/** Asks the game to quit, then closes its window, which saves the world too, and kills it only if that fails. */
async function marrowDown() {
  const dir = marrowGame
  const gone = async (seconds) => {
    for (let i = 0; i < seconds && games(dir).length; i++) await wait(1000)
    return !games(dir).length
  }
  if (games(dir).length) {
    let how = 'quit'
    await marrow.ask(dir, '/logs').then(({ entries }) => writeFileSync(join(dir, 'marrow.log'), entries.map((e) => `${marrow.logLine(e)}\n`).join(''))).catch((e) => console.log(`its log is lost: ${e.message}`))
    // Marrow's host does not act on this yet; it is the way it names.
    await marrow.ask(dir, '/act', { type: 'quit' }).catch(() => {})
    if (!await gone(3)) {
      how = 'closed'
      for (const pid of games(dir)) execFileSync('powershell', [...marrow.watchdog(dir), '-Close', String(pid)], { windowsHide: true })
      if (!await gone(30)) {
        how = 'killed, as it did not end'
        for (const pid of games(dir)) process.kill(pid, 'SIGKILL')
        if (!await gone(10)) throw new Error(`process ${games(dir).join(', ')} does not end`)
      }
    }
    console.log(`the game with Marrow is down: ${how}`)
  } else console.log('no game with Marrow runs here')
  give('game')
}

async function marrowState() {
  marrowRuns()
  console.log(JSON.stringify(await marrow.ask(marrowGame, '/state'), null, 1))
}

/** The log of the game that is up, or what `down` kept of the last one. */
async function marrowLog() {
  const kept = join(marrowGame, 'marrow.log')
  if (games(marrowGame).length) for (const e of (await marrow.ask(marrowGame, '/logs')).entries) console.log(marrow.logLine(e))
  else if (existsSync(kept)) console.log(readFileSync(kept, 'utf8').trimEnd())
  else console.log('no game with Marrow runs here, and `down` has kept no log')
}

async function marrowShot([file]) {
  if (!file) throw new Error('marrow shot <file.png>')
  marrowRuns()
  writeFileSync(file, await marrow.ask(marrowGame, '/screenshot'))
}

async function marrowConfig([key, ...value]) {
  if (!key || !value.length) throw new Error('marrow config <key> <value>')
  marrowRuns()
  await marrow.ask(marrowGame, '/config', { key, value: value.join(' ') })
}

async function marrowCmd(words) {
  if (!words.length) throw new Error('marrow cmd <command>')
  marrowRuns()
  for (const line of await marrowSay(words.join(' '))) console.log(line)
}

/** Runs a command in the game and gives what the server replied, and what was logged meanwhile. */
async function marrowSay(text) {
  const said = join(marrowGame, 'client.log'), from = statSync(said).size
  const { next_seq } = await marrow.ask(marrowGame, '/logs')
  // With the slash it is run by the server itself, without one it would be said in the chat.
  await marrow.ask(marrowGame, '/act', { type: 'cmd', text: text.startsWith('/') ? text : `/${text}` })
  // The answer says only that it was taken; what the server replied is in the game's output.
  await wait(1000)
  const lines = [...readFileSync(said).subarray(from).toString().matchAll(/\[Server thread\/\w+\]: (?:\[Not Secure\] )?(?:System chat: )?([^\r\n]*)/g)]
  return [...lines.map((m) => m[1]), ...(await marrow.ask(marrowGame, `/logs?since=${next_seq}`)).entries.map(marrow.logLine)]
}
/** Runs any other compiler, such as Blood's, in the one place there is for a build. */
async function room(words) {
  if (!words.length) throw new Error('room needs a program')
  await take('build')
  try {
    setPriority(constants.priority.PRIORITY_LOW)
    const child = spawn(words[0], words.slice(1), { cwd: process.cwd(), windowsHide: true, stdio: ['ignore', 'inherit', 'inherit'] })
    process.exitCode = await new Promise((done, fail) => child.on('error', fail).on('exit', (code) => done(code ?? 1)))
  } finally {
    give('build')
  }
}

/** This script once more, for another run folder. Gives how it ended and what it said. */
function other(folder, ...words) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), ...words], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PSYCHOMODE_RUN: folder } })
    let out = ''
    for (const s of [child.stdout, child.stderr]) s.setEncoding('utf8').on('data', (d) => { out += d })
    child.on('close', (code) => done({ code, out: out.trim() }))
  })
}

/** With the games of a suite that was broken off. */
async function down() {
  if (me === root && existsSync(suites)) for (const d of readdirSync(suites)) if (/^\d+$/.test(d) && games(join(suites, d)).length) await other(join(suites, d), 'down')
  await quit()
  await closeServer()
  give('game')
}

async function quit() {
  if (!games().length) return
  // It saves the world when it quits by itself; one that hangs is killed.
  await call('run', { name: 'quit', code: "player.command('dev quit')", wait: 0 }).catch(() => {})
  for (let i = 0; i < 20 && games().length; i++) await wait(1000)
  for (const pid of games()) process.kill(pid, 'SIGKILL')
  for (let i = 0; i < 20 && games().length; i++) await wait(500)
}

/** The server's processes of this folder; what it wrote down may be of one long gone, whose number is another's now. */
function serverProcesses() {
  if (!windows) return []
  const list = "$ErrorActionPreference = 'Stop'; Get-CimInstance Win32_Process -Filter \"Name = 'java.exe' or Name = 'node.exe'\" | ForEach-Object { \"$($_.ProcessId) $($_.CommandLine)\" }"
  const dir = join(run, 'server').toLowerCase()
  return execFileSync('powershell', ['-NoProfile', '-Command', list], { maxBuffer: 1 << 26, windowsHide: true }).toString().split('\n')
    .filter((l) => l.toLowerCase().includes(join(dir, 'server.jar')) || l.toLowerCase().includes(`server.mjs ${run.toLowerCase()}`)).map((l) => parseInt(l))
}

async function closeServer() {
  if (!existsSync(join(run, 'server')) || !serverProcesses().length) return
  await tell(run, { stop: true })
  for (let i = 0; i < 30 && serverProcesses().length; i++) await wait(1000)
  for (const pid of serverProcesses()) process.kill(pid, 'SIGKILL')
}

/** Starts the server if there is none, takes the game there, and puts so many milliseconds between them. */
async function server({ delay = 0, jitter = Math.round(delay / 10) }) {
  if (!accepted(run)) throw new Error(EULA(run))
  if (!/ at -?\d/.test(await text('status'))) throw new Error('the game is in no world')
  if (!await tell(run, { delay: 0 })) {
    const out = openSync(join(run, 'server', 'host.log'), 'w')
    spawn(process.execPath, [join(root, 'dev/server.mjs'), run], { detached: true, windowsHide: true, stdio: ['ignore', out, out] }).unref()
    for (let i = 0; !await tell(run, { delay: 0 }); i++) {
      if (i === 180) throw new Error(`the server does not start: ${readFileSync(join(run, 'server', 'host.log'), 'utf8').slice(-1000)}`)
      await wait(1000)
    }
  }
  const { address } = state(run)
  const there = async () => (await text('run', { name: 'dev server', code: '// @background\nworld.info().server', wait: 5 }).catch(() => '')).includes(address)
  if (!await there()) {
    await text('run', { name: 'dev server', code: `// @background\nplayer.command('dev join ${address}')`, wait: 2 }).catch(() => {})
    for (let i = 0; !await there(); i++) {
      if (i === 60) throw new Error(`the game does not get into the server: ${readFileSync(join(run, 'server', 'server.log'), 'utf8').split('\n').slice(-5).join('\n')}`)
      await wait(1000)
    }
    await wait(3000)
  }
  await tell(run, { delay, jitter })
  console.log(`on the server, ${delay} ms away and up to ${jitter} more`)
}

/** Back from the server into the test world. */
async function home() {
  const at = () => text('run', { name: 'dev server', code: '// @background\n`at ${world.info().server}`', wait: 5 }).catch(() => '')
  if (/at null/.test(await at())) return
  await text('run', { name: 'dev server', code: "// @background\nplayer.command('dev home')", wait: 2 }).catch(() => {})
  for (let i = 0; !/at null/.test(await at()); i++) {
    if (i === 60) throw new Error('the game does not get back into its own world')
    await wait(1000)
  }
  await wait(3000)
}

/** The game runs beside whatever its developer does: no window, no pointer taken, no sound. */
function quiet() {
  for (const file of ['MouseMixin', 'WindowMixin']) {
    if (!existsSync(join(root, 'src/dev/java/dev/psychomode/dev/mixin', `${file}.java`))) throw new Error(`${file} is missing: the game would take the mouse`)
  }
  silence(join(run, 'options.txt'))
}

/** OpenGL and no sound, in the options of a test game. */
function silence(file) {
  let options = existsSync(file) ? readFileSync(file, 'utf8') : 'version:5141\npreferredGraphicsBackend:"opengl"\nrenderDistance:8\nmaxFps:60\nguiScale:2\npauseOnLostFocus:false\nonboardAccessibility:false\n'
  // Vulkan crashed the driver once, and the player's own game with it.
  options = options.replace(/^preferredGraphicsBackend:.*/m, 'preferredGraphicsBackend:"opengl"')
  // Nobody touches its keys, and after a minute of that it would draw half as often.
  options = `${options.replace(/^inactivityFpsLimit:.*\n/m, '').trimEnd()}\ninactivityFpsLimit:"minimized"\n`
  writeFileSync(file, /^soundCategory_master:/m.test(options) ? options.replace(/^soundCategory_master:.*/m, 'soundCategory_master:0.0') : `${options.trimEnd()}\nsoundCategory_master:0.0\n`)
}

/** Starts the version and the mods in .minecraft, which is only read, with the jar from build/libs. Windows only. */
function startInstalled() {
  const mc = join(process.env.APPDATA, '.minecraft'), version = 'fabric-loader-0.20.1-26.4.1'
  const read = (v) => JSON.parse(readFileSync(join(mc, 'versions', v, `${v}.json`), 'utf8'))
  const fabric = read(version), base = read(fabric.inheritsFrom)
  const allowed = (l) => !l.rules || l.rules.reduce((ok, r) => (!r.os || (r.os.name === 'windows' && !r.os.arch) ? r.action === 'allow' : ok), false)
  const file = (l) => {
    const [group, name, v, kind] = l.name.split(':')
    return l.downloads?.artifact?.path ?? `${group.replaceAll('.', '/')}/${name}/${v}/${name}-${v}${kind ? `-${kind}` : ''}.jar`
  }
  const libraries = new Map()
  for (const l of [...fabric.libraries, ...base.libraries].filter(allowed)) {
    const [group, name, , kind] = l.name.split(':'), key = `${group}:${name}:${kind ?? ''}`
    if (!libraries.has(key)) libraries.set(key, join(mc, 'libraries', file(l)))
  }
  const mods = join(run, 'mods'), built = join(root, 'build')
  rmSync(mods, { recursive: true, force: true })
  mkdirSync(mods, { recursive: true })
  for (const m of readdirSync(join(mc, 'mods'))) if (m.endsWith('.jar') && (clean ? m.startsWith('fabric-api') : !m.startsWith('psychomode'))) copyFileSync(join(mc, 'mods', m), join(mods, m))
  const jars = readdirSync(join(built, 'libs')).filter((j) => j.endsWith('.jar') && !j.endsWith('-sources.jar'))
  if (jars.length !== 1) throw new Error(`one jar is expected in build/libs, there are ${jars.length}`)
  // An older one, for dev/update.mjs.
  const older = process.env.PSYCHOMODE_JAR
  copyFileSync(older ?? join(built, 'libs', jars[0]), join(mods, older ? 'psychomode-older.jar' : jars[0]))
  // What hides the window and opens the test world is not in the jar.
  if (!existsSync(join(built, 'classes/java/dev/dev/psychomode/dev/mixin/MouseMixin.class'))) throw new Error('run gradlew devClasses first')
  execFileSync(join(process.env.JAVA_HOME, 'bin/jar.exe'), ['cf', join(mods, 'psychomode-dev-test.jar'), '-C', join(built, 'classes/java/dev'), '.', '-C', join(built, 'resources/dev'), '.'], { windowsHide: true })
  if (older) {
    // What measures the mod itself fits only the mod it was built with; what hides the window has to be there.
    const name = 'psychomode-dev.mixins.json', mixins = JSON.parse(readFileSync(join(built, 'resources/dev', name), 'utf8'))
    mixins.client = mixins.client.filter((m) => ['ClipboardMixin', 'ClockMixin', 'MouseMixin', 'OpenMixin', 'WindowMixin'].includes(m))
    writeFileSync(join(run, name), JSON.stringify(mixins))
    execFileSync(join(process.env.JAVA_HOME, 'bin/jar.exe'), ['uf', join(mods, 'psychomode-dev-test.jar'), '-C', run, name], { windowsHide: true })
  }
  const natives = Object.fromEntries(['java', 'jna', 'lwjgl', 'netty'].map((n) => [n, join(run, 'natives', n)]))
  for (const n of Object.values(natives)) mkdirSync(n, { recursive: true })
  const args = ['-Xmx3G', '--enable-native-access=ALL-UNNAMED', '--add-exports', 'java.base/jdk.internal.misc=ALL-UNNAMED', `-Djava.library.path=${natives.java}`,
    `-Djna.tmpdir=${natives.jna}`, `-Dorg.lwjgl.system.SharedLibraryExtractPath=${natives.lwjgl}`, `-Dio.netty.native.workdir=${natives.netty}`,
    '-DFabricMcEmu= net.minecraft.client.main.Main ', '-cp', [...libraries.values(), join(mc, 'versions', base.id, `${base.id}.jar`)].join(';'), fabric.mainClass,
    '--username', 'Tester', '--version', base.id, '--gameDir', run, '--assetsDir', join(mc, 'assets'), '--assetIndex', base.assetIndex.id,
    '--uuid', '00000000000040008000000000000001', '--accessToken', '0', '--width', '1280', '--height', '720']
  const list = join(run, 'java.args'), out = openSync(log, 'w')
  writeFileSync(list, args.map((a) => `"${a.replaceAll('\\', '\\\\')}"`).join('\n'))
  spawn(join(process.env.JAVA_HOME, 'bin/java.exe'), ['-Dpsychomode.world=psychotest', '-Dpsychomode.fps=0', `@${list}`], { cwd: run, detached: true, windowsHide: true, stdio: ['ignore', out, out] }).unref()
}

/** Starts what Gradle has built. */
function startBuilt(fps) {
  const { java, args } = JSON.parse(readFileSync(join(root, 'build', 'launch.json'), 'utf8')), list = join(run, 'java.args')
  const now = args.map((a) => fps !== undefined && a.startsWith('-Dpsychomode.fps=') ? `-Dpsychomode.fps=${fps}` : a)
  writeFileSync(list, now.map((a) => `"${a.replaceAll('\\', '\\\\')}"`).join('\n'))
  // By these two the game is found again.
  const own = ['-Dpsychomode.world=psychotest', `@${list}`]
  if (!windows) return spawn(java, own, { cwd: run, detached: true, stdio: ['ignore', openSync(log, 'w'), openSync(log, 'a')] }).unref()
  create(commandLine(java, own), run)
}

/** What Windows runs, in the folder of a game; `settings` are variables as `NAME=value`. */
function commandLine(java, own, settings = []) {
  const set = settings.map((s) => `set "${s}"&& `).join('')
  return `cmd /c "${set}start "psychomode" /belownormal /b /wait "${java}" ${own.map((a) => `"${a}"`).join(' ')} > client.log 2>&1"`
}

/** Made by Windows itself, the process outlives the shell this runs in, and its console stays hidden. */
function create(line, dir) {
  const quote = (s) => `'${s.replaceAll("'", "''")}'`
  const start = `$s = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }
    (Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ${quote(line)}; CurrentDirectory = ${quote(dir)}; ProcessStartupInformation = $s }).ReturnValue`
  const failed = execFileSync('powershell', ['-NoProfile', '-Command', start], { windowsHide: true }).toString().trim()
  if (failed !== '0') throw new Error(`Windows did not start it: ${failed}`)
}

/** `built`: it is built already; `now`: only if there is room at once, or it ends with 3; `first`: ahead of all who wait. Other options are Gradle's. */
async function up(options) {
  const built = options.includes('built'), first = options.includes('first')
  const build = () => built || installed || ready(options.filter((o) => o !== 'now' && o !== 'first' && !o.startsWith('fps=')), first)
  // Who has a place keeps it, or each new build would go to the end of the line.
  const mine = places('game').find((file) => holder(file)?.root === me)
  if (mine) {
    writeFileSync(mine, JSON.stringify({ root: me, pid: process.pid }))
    await quit()
    await closeServer()
  } else {
    await down()
    // Before it has a place, which would stand empty meanwhile.
    if (!await build()) process.exit(1)
    if (!await take('game', { now: options.includes('now'), first })) process.exit(3)
  }
  if (clean) rmSync(run, { recursive: true, force: true })
  mkdirSync(run, { recursive: true })
  if (options.some((o) => o.includes('psychomode.show'))) throw new Error('the window stays hidden')
  quiet()
  // The bundled scripts and the settings as a new player gets them; dev/update.mjs keeps what is there.
  const keep = !!process.env.PSYCHOMODE_KEEP
  for (const old of keep ? ['client.log'] : ['psychomode/scripts', 'config/psychomode.json', 'client.log']) rmSync(join(run, old), { recursive: true, force: true })
  if (!clean && !keep) {
    // Script internals are on, as nobody is there to allow them.
    mkdirSync(join(run, 'config'), { recursive: true })
    writeFileSync(join(run, 'config', 'psychomode.json'), '{ "internals": true, "autostart": ["test/auto"] }')
    mkdirSync(join(run, 'psychomode', 'scripts', 'test'), { recursive: true })
    writeFileSync(join(run, 'psychomode', 'scripts', 'test', 'auto.ts'), "// @description Starts by itself, for the tests\n'started'\n")
  }
  writeFileSync(log, '')
  const asked = Date.now()
  if (installed) startInstalled()
  else {
    if (!await build()) {
      await down()
      process.exit(1)
    }
    startBuilt(options.find((o) => /^fps=\d+$/.test(o))?.slice(4))
  }
  const begun = Date.now()
  while (Date.now() - begun < 300_000) {
    await wait(1000)
    const said = readFileSync(log, 'utf8')
    if (/BUILD FAILED|Game crashed|has crashed|---- Minecraft Crash|Incompatible mods|Exception in thread "main"|^Error: /m.test(said)) {
      console.log(said.split('\n').filter((l) => /[eE]rror:|\^|symbol|location|ERROR|Exception|went wrong|at .*psychomode/.test(l)).slice(0, 60).join('\n'))
      await down()
      process.exit(1)
    }
    if (/Using graphics backend (?!OpenGL)/.test(said)) {
      for (const pid of games()) process.kill(pid, 'SIGKILL')
      throw new Error('it started without OpenGL and was stopped; try once more')
    }
    const agent = join(run, 'psychomode', 'agent.json')
    if (!existsSync(agent) || statSync(agent).mtimeMs < begun) continue
    const status = await text('status').catch(() => '')
    if (/ at -?\d/.test(status)) {
      await wait(2000)
      return console.log(`up after ${Math.round((Date.now() - asked) / 1000)} s${built || installed ? '' : `, ${Math.round((begun - asked) / 1000)} of them to build`}`)
    }
  }
  console.log('not up:', readFileSync(log, 'utf8').slice(-1500))
  await down()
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

/** Runs the clock of the game so many times as fast, and is done when it does. */
async function speed(times) {
  if (!(times >= 0.1 && times <= 50)) throw new Error('a speed from 0.1 to 50')
  const out = await ran({ name: 'dev speed', code: `// @background\nplayer.command('dev speed ${times}')\nawait tick(5)\n'set'` }, 20)
  if (!/^result: "set"$/m.test(out)) throw new Error(`the speed was not set: ${out}`)
}

/** What the tests share. */
async function library() {
  const dir = join(root, 'dev/tests/scripts')
  for (const file of readdirSync(dir)) {
    const said = await text('save', { name: `test/${file}`, code: readFileSync(join(dir, file), 'utf8') })
    if (!said.startsWith('Saved as ')) throw new Error(`${file}: ${said}`)
  }
}

/** Keeps all as it is now, or puts it back; much quicker than a new start. */
async function checkpoint(what, name) {
  if (!/^\w+$/.test(name ?? '')) throw new Error('a name of letters and digits')
  const said = join(run, 'checkpoints', 'last.txt'), begun = Date.now()
  rmSync(said, { force: true })
  // The answer may get lost with the world it came from.
  await text('run', { name: 'dev checkpoint', code: `// @background\nplayer.command('dev ${what} ${name}')`, wait: 2 }).catch(() => {})
  while (Date.now() - begun < 90_000) {
    await wait(150)
    const now = existsSync(said) ? readFileSync(said, 'utf8') : ''
    if (now.startsWith('failed')) throw new Error(now)
    if (now) return console.log(`${now} (${((Date.now() - begun) / 1000).toFixed(1)} s)`)
  }
  throw new Error(`no answer to ${what} ${name}`)
}

/** Saves, changes everything, loads, and compares; then once more after a new start. */
async function checkpoints(restart) {
  const ask = async (code) => {
    const out = await ran({ name: 'checkpoint test', code: `// @background\n${code}` }, 60)
    if (!/: done after/.test(out)) throw new Error(out)
    return out.match(/^result: (.*)$/m)?.[1]
  }
  const look = `const box = [...Array(9 * 6 * 9)].map((_, i) => ({ x: 196 + i % 9, y: 100 + Math.floor(i / 81), z: 196 + Math.floor(i / 9) % 9 }))
await until(() => box.every((p) => world.loaded(p)) && player.state().onGround, 400)
await tick(20)
const { x, y, z, health, food, level } = player.state()
JSON.stringify({ blocks: box.map((p) => world.block(p)), items: inventory.items(), me: [x, y, z].map((n) => Math.round(n * 10)), health, food, level, store: store.get(), memory: memory.get() })`
  const change = (n) => `import { arena, command } from './test/check.ts'
await arena({ stone: ${n}, iron_pickaxe: 1 })
command('setblock 202 101 202 chest', 'item replace block 202 101 202 container.3 with diamond ${n}', 'setblock 203 101 200 ${n > 9 ? 'gold_block' : 'air'}', 'tp @s 199.5 101 ${190 + n}.5', 'xp set @s ${n} levels')
store.set('n', { n: ${n} }); memory.set('checkpoint test', [${n}])
await tick(10)`
  await library()
  await ask(change(11))
  const before = await ask(look)
  await checkpoint('save', 'checked')
  let good = true
  for (const again of restart ? [false, true] : [false]) {
    await ask(change(7))
    if (await ask(look) === before) throw new Error('nothing has changed, so this proves nothing')
    if (again) { await up([]); await library() }
    await checkpoint('load', 'checked')
    const after = await ask(look), a = JSON.parse(JSON.parse(before)), b = JSON.parse(JSON.parse(after))
    const wrong = Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    for (const k of wrong) console.log(`${k}: ${JSON.stringify(a[k]).slice(0, 600)}\n  now ${JSON.stringify(b[k]).slice(0, 600)}`)
    const chest = await ask(`import { arena } from './test/check.ts'
await player.goTo({ x: 202, y: 101, z: 202 }, { touch: true })
await player.interact({ x: 202, y: 101, z: 202 }, { menu: true })
const n = container.state()!.items.filter((i) => i.id === 'diamond').reduce((sum, i) => sum + i.count, 0)
container.close()
n`)
    if (chest !== '11') wrong.push(`the chest has ${chest} diamonds`)
    console.log(wrong.length ? `FAIL checkpoints: ${wrong.join(', ')}` : `ok   checkpoints${again ? ', after a new start' : ''}`)
    good &&= !wrong.length
  }
  if (!good) process.exitCode = 1
  return good
}

/** How far the logs of the world and of the server have come, to tell later what they said since. */
const logs = () => [log, join(run, 'server', 'server.log')].map((file) => [file, existsSync(file) ? statSync(file).size : 0])

/** The seconds that a server stood still since then: the test world's by src/dev, the other by the game, at most every 15 s. */
const stalls = (since) => since.flatMap(([file, from]) => {
  if (!existsSync(file)) return []
  const all = readFileSync(file)
  return [...all.subarray(all.length < from ? 0 : from).toString().matchAll(file === log ? /the server stood still for (\d+) ms/g : /Can't keep up!.*Running (\d+)ms/g)].map((m) => +m[1] / 1000).filter((s) => s > 2)
})

/** All tests, shared among several games of this copy. */
async function suite(words) {
  const option = (name, or) => +(words.find((w) => w.startsWith(`${name}=`))?.split('=')[1] ?? or)
  const ahead = words.includes('first'), most = option('games', 3), begun = Date.now(), seconds = (since) => (Date.now() - since) / 1000
  await down()
  if (!await ready([], ahead)) { process.exitCode = 1; return }
  // How long each took the last time; of a new one its length says a little.
  const kept = join(suites, 'times.json'), tests = join(root, 'dev', 'tests')
  const took = existsSync(kept) ? JSON.parse(readFileSync(kept, 'utf8')) : {}, last = { ...took }
  const long = (f) => last[f] ?? statSync(join(tests, f)).size / 60
  const queue = readdirSync(tests).filter((f) => f.endsWith('.ts')).sort((a, b) => long(b) - long(a))
  const again = new Set(), bad = []
  let left = queue.length, proxied = false
  mkdirSync(join(suites, 'logs'), { recursive: true })
  /** Whether what is left is worth the start of one more game. */
  const worth = () => queue.reduce((sum, f) => sum + long(f), 0) > 60 * most
  writeFileSync(more, String(process.pid))

  /** Runs what is left in one game, until there is nothing more or someone else needs the place. */
  const plays = async (n) => {
    const dir = join(suites, String(n)), world = join(root, 'run', 'saves')
    // A new world is slow at first, as it is still being made.
    if (!existsSync(join(dir, 'saves')) && existsSync(world)) cpSync(world, join(dir, 'saves'), { recursive: true })
    const start = (...how) => other(dir, 'up', 'built', ...how)
    const up = await start(...ahead ? ['first'] : n > 1 ? ['now'] : [])
    if (up.code === 3) return
    if (up.code) throw new Error(`game ${n}: ${up.out}`)
    console.log(`game ${n} ${up.out.split('\n').at(-1)}`)
    try {
      if (!proxied) {
        proxied = true
        const p = await other(dir, 'proxy')
        console.log(p.out)
        if (!/^ok /m.test(p.out)) bad.push('the proxy')
      }
      while (queue.length && !(n > 1 && !ahead && waiting('game').length)) {
        const file = queue.shift(), since = Date.now()
        if (!worth()) rmSync(more, { force: true })
        const { code, out } = await other(dir, 'test', `speed=${option('speed', 1)}`, file.slice(0, -3))
        writeFileSync(join(suites, 'logs', `${file}.log`), out)
        left--
        if (!code) {
          took[file] = Math.round(seconds(since))
          console.log(`ok   ${file} (${took[file]} s, game ${n})`)
        } else if (/so this failure is no result/.test(out) && !again.has(file)) {
          again.add(file)
          queue.push(file)
          left++
          console.log(`     ${file} failed while the server stood still, so it runs once more`)
        } else {
          bad.push(file)
          console.log(`${out}\nFAILED ${file} (game ${n})`)
          if (/the game is gone/.test(out)) await start()
        }
      }
    } finally {
      await other(dir, 'down')
    }
  }
  const first = plays(1).then(() => true)
  // The others come and go with the room there is, and only while there is enough left to be worth a start.
  const others = Array.from({ length: most - 1 }, async (_, i) => {
    while (queue.length) {
      if (worth() && (ahead || !waiting('game').length)) await plays(i + 2)
      await wait(2000)
    }
  })
  await Promise.all([first, ...others])
  writeFileSync(kept, JSON.stringify(took, null, 2))
  console.log(`${bad.length ? `${bad.length} FAILED: ${bad.join(', ')}` : 'ALL OK'} after ${Math.round(seconds(begun))} s; what each said is in run/suite/logs`)
  process.exitCode = bad.length || left ? 1 : 0
}

/** Puts the world at the first failure of a test, with what was said, where `load` finds it, whichever game it was in. */
async function keep(name, out, begun, since) {
  const mine = join(run, 'checkpoints', 'failed'), what = `failed_${name.replace(/\W/g, '_')}`, to = join(root, 'run', 'checkpoints', what)
  try {
    // One that broke off without a failed check has kept nothing yet; on the server there is no world to keep.
    if (!existsSync(mine) || statSync(mine).mtimeMs < begun) await checkpoint('save', 'failed')
    rmSync(to, { recursive: true, force: true })
    cpSync(mine, to, { recursive: true })
    writeFileSync(join(to, 'test.log'), out)
    writeFileSync(join(to, 'client.log'), readFileSync(log).subarray(since[0][1]))
    console.log(`     ${name}: its world at the first failure is kept: \`up\`, then \`load ${what}\`; the logs are in run/checkpoints/${what}`)
  } catch (e) {
    console.log(`     ${name}: its world could not be kept: ${e.message}`)
  }
}

async function test(words) {
  // In the player's own mods, and at a distance, one after the other in the game that is up.
  if (!installed && run === join(root, 'run') && !words.some((w) => !/^((speed|games)=|first$)/.test(w))) return suite(words)
  const far = words.find((w) => w.startsWith('delay='))
  if (far || words.some((w) => w.startsWith('server/'))) await server({ delay: +(far?.slice(6) ?? 0) })
  else await home()
  const names = words.filter((w) => !/^((speed|delay)=|first$)/.test(w)), times = +(words.find((w) => w.startsWith('speed='))?.slice(6) ?? 1)
  const tests = join(root, 'dev', 'tests')
  // The bundled scripts as they are now, without a new start.
  const bundled = join(root, 'src/main/resources/psychomode/scripts')
  for (const file of readdirSync(bundled)) copyFileSync(join(bundled, file), join(run, 'psychomode/scripts', file))
  schematics(join(run, 'schematics'))
  await library()
  const files = names.length ? names.map((n) => `${n}.ts`) : readdirSync(tests).filter((f) => f.endsWith('.ts')).sort()
  let bad = names.length || await proxy() ? 0 : 1, unsure = 0
  for (const file of files) {
    // Each time, as a test may set the clock itself.
    await speed(times)
    const name = `test ${file.slice(0, -3).replace('/', ' ')}`, begun = Date.now(), since = logs()
    const gone = (e) => `the game is gone: ${e.cause ?? e}`
    const code = readFileSync(join(tests, file), 'utf8')
    let now = await text('run', { code, wait: 60, name }).catch(gone), out = now
    const runs = () => goesOn(now)
    // Each answer has only the lines that are new.
    while (runs() && Date.now() - begun < 900_000 / Math.min(3, Math.max(1, times))) out += `\n${now = await text('status', { script: name, wait: 60 }).catch(gone)}`
    // Or it would go on beside the next one.
    if (runs()) out += `\nstopped, as it took too long\n${await text('stop', { script: name }).catch(gone)}`
    const good = /^ALL OK$/m.test(out), stood = code.includes('dev stall') ? [] : stalls(since)
    if (!good) bad++
    if (!good && !far && !file.startsWith('server/')) await keep(file.slice(0, -3), out, begun, since)
    if (!good && stood.length) unsure++
    console.log(good && !names.length ? `ok   ${file} (${now.match(/after ([\d.]+ s)/)?.[1]})` : out)
    if (stood.length) console.log(`     ${file}: the server stood still for ${stood.map((s) => s.toFixed(1)).join(', ')} s${good ? '' : ', so this failure is no result: run it again'}`)
  }
  if (times !== 1) await speed(1).catch((e) => console.log(e.message))
  if (bad) console.log(`${bad} FAILED at ${times} times the speed${unsure ? `, ${unsure} of them while the server stood still` : ''}`)
  process.exitCode = bad ? 1 : 0
}

// The player's own game comes first.
setPriority(constants.priority.PRIORITY_BELOW_NORMAL)
const [what, ...rest] = process.argv.slice(2)
const marrowCommands = { build: marrowBuild, check: marrowCheck, mod: marrowMod, up: marrowUp, down: marrowDown, state: marrowState, log: marrowLog, shot: marrowShot, config: marrowConfig, cmd: marrowCmd, run: marrowRun, stop: marrowStop, test: marrowTest }
const commands = {
  build: () => build(rest),
  marrow: () => {
    if (!marrowCommands[rest[0]]) throw new Error(`marrow knows: ${Object.keys(marrowCommands).join(', ')}`)
    return marrowCommands[rest[0]](rest.slice(1))
  },
  room: () => room(rest),
  up: () => up(rest),
  installed: () => up([]),
  down,
  speed: () => speed(+rest[0]),
  save: () => checkpoint('save', rest[0]),
  load: () => checkpoint('load', rest[0]),
  checkpoints: () => checkpoints(true),
  server: () => server(Object.fromEntries(rest.map((w) => w.split('=')).map(([k, v]) => [k, +v]))),
  run: async () => console.log(await ran({ code: readFileSync(rest[0], 'utf8'), name: 'test' }, +(rest[1] ?? 60))),
  script: async () => console.log(await ran({ script: rest[0], args: JSON.parse(rest[1] ?? '{}') }, +(rest[2] ?? 60))),
  watch: () => watch(rest[0], +(rest[1] ?? 600)),
  status: async () => console.log(await text('status', rest[0] ? { script: rest[0] } : {})),
  stop: async () => console.log(await text('stop', rest[0] ? { script: rest[0] } : {})),
  shot: async () => writeFileSync(rest[0], Buffer.from((await call('screenshot')).data, 'base64')),
  proxy,
  test: () => test(rest),
}
if (!commands[what]) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 40).map((l) => l.slice(3)).join('\n'))
  process.exit(what ? 1 : 0)
}
await commands[what]()
