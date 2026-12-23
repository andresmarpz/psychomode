// A real Minecraft server on this computer for the test game, as far away as wished: what comes and goes waits on the way.
//
//   node dev/server.mjs <run folder>     serves until it is told to stop; dev/game.mjs starts and stops it
//
// Only this computer can reach it. Whoever runs it has to accept Minecraft's EULA; this script never does it for them.
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync, writeSync } from 'node:fs'
import { connect, createServer } from 'node:net'
import { constants, setPriority } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const VERSION = '26.4.1', HERE = '127.0.0.1'

/** Whether the EULA was accepted in this folder; without that nothing is downloaded or started. */
export function accepted(run) {
  const file = join(run, 'server', 'eula.txt')
  return existsSync(file) && /^eula=true\s*$/m.test(readFileSync(file, 'utf8'))
}
export const EULA = (run) => `The server needs your consent to Minecraft's EULA, https://aka.ms/MinecraftEULA. If you agree, write the line\neula=true\ninto ${join(run, 'server', 'eula.txt')} and start it again.`

/** What a server that runs has written down: where it is and how to talk to it. */
export function state(run) {
  try { return JSON.parse(readFileSync(join(run, 'server', 'state.json'), 'utf8')) } catch { return null }
}

/** Tells the server's host something: { delay, jitter }, { hold }, { command } or { stop }. Gives false when nobody is there. */
export function tell(run, what) {
  const s = state(run)
  if (!s) return Promise.resolve(false)
  return new Promise((done) => {
    const socket = connect(s.control, HERE, () => socket.write(`${JSON.stringify({ ...what, token: s.token })}\n`))
    socket.setTimeout(5000, () => { socket.destroy(); done(false) })
    socket.on('error', () => done(false))
    socket.once('data', (d) => { socket.end(); done(d.toString().trim() === 'ok') })
  })
}

const listen = (server) => new Promise((done, failed) => server.once('error', failed).listen(0, HERE, () => done(server.address().port)))

/** Who a player is on a server that asks nobody. */
function offline(name) {
  const h = createHash('md5').update(`OfflinePlayer:${name}`).digest()
  h[6] = h[6] & 0x0f | 0x30
  h[8] = h[8] & 0x3f | 0x80
  return h.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

async function download(jar) {
  const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} for ${url}`); return r }
  const { versions } = await (await get('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json')).json()
  const { downloads: { server } } = await (await get(versions.find((v) => v.id === VERSION).url)).json()
  const bytes = Buffer.from(await (await get(server.url)).arrayBuffer())
  if (createHash('sha1').update(bytes).digest('hex') !== server.sha1) throw new Error('the server is not the one that Mojang lists')
  writeFileSync(`${jar}.part`, bytes)
  renameSync(`${jar}.part`, jar)
}

/** Half of the delay on each way. What was sent first arrives first, as on a real line. */
function relay(from, to, line) {
  const queue = []
  let last = 0
  const send = (chunk) => {
    const now = Date.now()
    last = Math.max(last, line.held, now + line.delay / 2 + Math.random() * line.jitter / 2)
    queue.push(chunk)
    const next = () => { const c = queue.shift(); if (c) { if (!to.destroyed) to.write(c) } else to.end() }
    if (last <= now && queue.length === 1) next()
    else setTimeout(next, last - now)
  }
  from.on('data', send)
  from.on('end', () => send(null))
  from.on('error', () => to.destroy())
  from.on('close', () => setTimeout(() => to.destroy(), line.delay + line.jitter + 1000))
}

async function serve(run) {
  if (!accepted(run)) { console.log(EULA(run)); process.exit(3) }
  const dir = join(run, 'server'), jar = join(dir, 'server.jar'), file = join(dir, 'state.json')
  mkdirSync(dir, { recursive: true })
  rmSync(file, { force: true })
  if (!existsSync(jar)) await download(jar)

  const line = { delay: 0, jitter: 0, held: 0 }, token = randomBytes(16).toString('hex')
  // The server can't be asked for a free port, so one is looked for just before.
  const probe = createServer(), port = await listen(probe)
  await new Promise((done) => probe.close(done))
  const properties = {
    'server-ip': HERE, 'server-port': port, 'online-mode': false, 'enforce-secure-profile': false, 'white-list': false, 'spawn-protection': 0, 'level-seed': 4242,
    'view-distance': 6, 'simulation-distance': 6, 'max-players': 4, 'difficulty': 'normal', 'gamemode': 'survival', 'allow-flight': false,
    // The computer is busy: a slow tick is no reason to stop.
    'max-tick-time': -1, 'pause-when-empty-seconds': -1, 'enable-rcon': false, 'enable-query': false, 'motd': 'Psychomode test',
  }
  writeFileSync(join(dir, 'server.properties'), Object.entries(properties).map(([k, v]) => `${k}=${v}`).join('\n'))

  // The command would look the name up at Mojang, and make somebody else's account the operator.
  writeFileSync(join(dir, 'ops.json'), JSON.stringify([{ uuid: offline('Tester'), name: 'Tester', level: 4, bypassesPlayerLimit: false }]))

  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java'
  const child = spawn(java, ['-Xmx1G', '-jar', jar, 'nogui'], { cwd: dir, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
  setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL)
  const log = openSync(join(dir, 'server.log'), 'w')
  child.stderr.on('data', (d) => writeSync(log, d))
  child.on('exit', () => { rmSync(file, { force: true }); process.exit(0) })
  const up = new Promise((done) => createInterface({ input: child.stdout }).on('line', (l) => { writeSync(log, `${l}\n`); if (/: Done \(/.test(l)) done() }))
  await up
  const say = (command) => child.stdin.write(`${command}\n`)

  const front = await listen(createServer((client) => {
    const server = connect(port, HERE)
    for (const s of [client, server]) s.setNoDelay(true)
    relay(client, server, line)
    relay(server, client, line)
  }))
  const control = await listen(createServer((socket) => {
    socket.on('error', () => {})
    createInterface({ input: socket }).on('line', (l) => {
      let what
      try { what = JSON.parse(l) } catch { return socket.destroy() }
      if (what.token !== token) return socket.destroy()
      if (what.delay !== undefined) Object.assign(line, { delay: what.delay, jitter: what.jitter ?? 0 })
      // Nothing more gets through for so many milliseconds, and then all of it at once.
      if (what.hold) line.held = Date.now() + what.hold
      if (what.command) say(what.command)
      socket.write('ok\n')
      if (what.stop) say('stop')
    })
  }))
  writeFileSync(`${file}.part`, JSON.stringify({ address: `${HERE}:${front}`, control, token, host: process.pid, java: child.pid }))
  renameSync(`${file}.part`, file)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await serve(resolve(process.argv[2] ?? 'run'))
