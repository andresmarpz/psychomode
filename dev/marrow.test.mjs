// What `marrow up` and the commands beside it do without any game: node --test dev/marrow.test.mjs
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { deflateRawSync } from 'node:zlib'
import { names } from './marrow-names.mjs'
import { HIDES, OUTPUTS, ask, borrow, checkScripts, clashes, logLine, pieces, refusePatched, stageMod, toolDir, undeclared, unhidden, watchdog, watched } from './marrow.mjs'

/** A jar with these files, deflated as `jar` does; checksums are left out, as nothing reads them. */
function jar(files) {
  const bodies = [], list = []
  let at = 0
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(text)), n = Buffer.from(name), local = Buffer.alloc(30), entry = Buffer.alloc(46)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(8, 8)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt16LE(n.length, 26)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(8, 10)
    entry.writeUInt32LE(data.length, 20)
    entry.writeUInt16LE(n.length, 28)
    entry.writeUInt32LE(at, 42)
    bodies.push(local, n, data)
    list.push(entry, n)
    at += 30 + n.length + data.length
  }
  const end = Buffer.alloc(22), central = Buffer.concat(list)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(central.length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...bodies, central, end])
}

const dir = mkdtempSync(join(tmpdir(), 'marrow-lock-'))
test.after(() => rmSync(dir, { recursive: true, force: true }))
const why = (files) => {
  const file = join(dir, 'host.jar')
  writeFileSync(file, jar(files))
  return unhidden(file)
}

const [agent, adapter] = Object.keys(HIDES), good = Object.fromEntries(Object.entries(HIDES).map(([n, words]) => [`${n}.class`, words.join(' ')]))

test('a jar with the patch and the check starts', () => {
  assert.equal(why(good), null)
})

test('the patch may lie in a class within the agent', () => {
  assert.equal(why({ ...good, [`${agent}.class`]: 'x', [`${agent}$Transformer.class`]: HIDES[agent].join(' ') }), null)
})

test('a jar that only knows GLFW does not start', () => {
  assert.match(why({ [`${agent}.class`]: 'org/lwjgl/glfw/GLFW', [`${adapter}.class`]: 'x' }), /nothing in it hides/)
})

for (const [name, words] of Object.entries(HIDES)) for (const word of words) test(`without ${word} in ${name} it does not start`, () => {
  assert.match(why({ ...good, [`${name}.class`]: words.filter((w) => w !== word).join(' ') }), new RegExp(`does not name ${word}`))
})

test('a host without the adapter for the game does not start', () => {
  assert.match(why({ [`${agent}.class`]: good[`${agent}.class`] }), /Mc264Adapter/)
})

const built = join(dirname(fileURLToPath(import.meta.url)), '..', 'run', 'marrow', 'out', 'marrow-agent-core.jar')
test('the host jar as built here hides its window', { skip: !existsSync(built) && 'nothing is built' }, () => {
  assert.equal(unhidden(built), null)
})

test('the mod is built in a workspace with their packages and ours, and nothing stale', () => {
  const root = join(dir, 'repo'), src = join(dir, 'src'), ws = join(dir, 'ws')
  const put = (file, text) => {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
  put(join(src, 'workspace.blood'), 'Workspace { members: [ "packages/sdk", "examples/vitals", "kits/vanilla", "packages/core/math" ] }')
  put(join(src, 'kits', 'vanilla', 'package.blood'), 'kit')
  put(join(src, 'packages', 'sdk', 'package.blood'), 'theirs')
  put(join(root, 'marrow', 'packages', 'pm_act', 'package.blood'), 'ours')
  put(join(root, 'marrow', 'packages', 'pm_engine', 'marrow.blood'), 'library')
  put(join(root, 'marrow', 'golden', 'schematic.txt'), 'golden')
  put(join(root, 'marrow', 'psychomode', 'marrow.blood'), 'mod')
  put(join(root, 'src', 'main', 'resources', 'psychomode', 'scripts', 'lib.ts'), 'bundled')
  put(join(root, 'src', 'main', 'resources', 'psychomode', 'api.d.ts'), 'api')
  put(join(root, 'dev', 'tests', 'scripts', 'check.ts'), 'check')
  put(join(ws, 'mods', 'psychomode', 'gone.blood'), 'stale')
  put(join(root, 'src', 'main', 'resources', 'psychomode', 'scripts', 'mine.ts'), 'bundled')
  put(join(root, 'src', 'main', 'resources', 'psychomode', 'api.d.ts'), 'api')
  put(join(root, 'dev', 'tests', 'scripts', 'try.ts'), 'live')
  stageMod(root, src, ws)
  assert.equal(readFileSync(join(ws, 'packages', 'sdk', 'package.blood'), 'utf8'), 'theirs')
  assert.equal(readFileSync(join(ws, 'packages', 'pm_act', 'package.blood'), 'utf8'), 'ours')
  assert.equal(readFileSync(join(ws, 'kits', 'vanilla', 'package.blood'), 'utf8'), 'kit')
  assert.equal(readFileSync(join(ws, 'mods', 'psychomode', 'marrow.blood'), 'utf8'), 'mod')
  assert.ok(!existsSync(join(ws, 'mods', 'psychomode', 'gone.blood')))
  assert.equal(readFileSync(join(ws, 'mods', 'pm_engine', 'marrow.blood'), 'utf8'), 'library')
  const members = readFileSync(join(ws, 'workspace.blood'), 'utf8').match(/"[^"]+"/g)
  assert.deepEqual(members, ['"packages/sdk"', '"kits/vanilla"', '"packages/core/math"', '"packages/pm_act"', '"mods/pm_engine"', '"mods/psychomode"'])
})

test('a build of the same sources is taken from another worktree, but not over work in the clone', () => {
  const trees = join(dir, 'trees'), git = (at, ...args) => execFileSync('git', ['-C', at, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { windowsHide: true, stdio: 'pipe' })
  const tree = (name, key) => {
    const root = join(trees, name), at = join(root, 'run', 'marrow'), src = join(at, 'src'), out = join(at, 'out')
    mkdirSync(out, { recursive: true })
    writeFileSync(join(root, '.git'), `gitdir: ${join(trees, 'home').replaceAll('\\', '/')}/.git/worktrees/${name}\n`)
    return { root, at, src, out, key }
  }
  const fill = (p) => {
    mkdirSync(p.src)
    git(p.src, 'init', '-q')
    writeFileSync(join(p.src, 'a.txt'), 'theirs\n')
    git(p.src, 'add', '.')
    git(p.src, 'commit', '-q', '-m', 'a')
    for (const f of OUTPUTS) writeFileSync(join(p.out, f), `${p.key} ${f}`)
    writeFileSync(join(p.at, 'build.key'), p.key)
    // Of a clone without changes: what `status` and `diff` say is empty.
    writeFileSync(join(p.at, 'changes.key'), createHash('sha1').update('').digest('hex'))
  }
  const other = tree('other', 'one'), mine = tree('mine', 'two')
  fill(other)
  assert.equal(borrow(mine), null, 'another key')
  assert.equal(existsSync(mine.src), false)
  mine.key = 'one'
  assert.equal(borrow(mine), other.root)
  assert.equal(readFileSync(join(mine.out, 'marrow.dll'), 'utf8'), 'one marrow.dll')
  assert.equal(readFileSync(join(mine.at, 'build.key'), 'utf8'), 'one')
  rmSync(join(mine.at, 'build.key'))
  writeFileSync(join(mine.src, 'a.txt'), 'my work\n')
  assert.equal(borrow(mine), null, 'work in the clone')
  assert.equal(readFileSync(join(mine.src, 'a.txt'), 'utf8'), 'my work\n')
})

test('a tool is where the variable says, or a file of this copy, or one of its checkout', () => {
  const main = join(dir, 'main'), tree = join(dir, 'trees', 'one')
  const put = (file, text) => {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
  put(join(tree, '.git'), `gitdir: ${main.replaceAll('\\', '/')}/.git/worktrees/one\n`)
  assert.equal(toolDir(tree, 'BLOOD_HOME', {}), null)
  put(join(main, 'run', 'marrow', 'tools.json'), '{ "BLOOD_HOME": "of-main", "LLVM_HOME": "llvm-main" }')
  assert.equal(toolDir(tree, 'BLOOD_HOME', {}), 'of-main')
  put(join(tree, 'run', 'marrow', 'tools.json'), '{ "BLOOD_HOME": "of-tree" }')
  assert.equal(toolDir(tree, 'BLOOD_HOME', {}), 'of-tree')
  assert.equal(toolDir(tree, 'LLVM_HOME', {}), 'llvm-main')
  assert.equal(toolDir(tree, 'BLOOD_HOME', { BLOOD_HOME: 'said' }), 'said')
})

test('the game is asked at its port with its token, which no error shows', async () => {
  const seen = [], token = 'not-to-be-shown'
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const part of req) body += part
    seen.push([req.method, req.url, req.headers.authorization, body])
    const image = req.url === '/screenshot'
    res.writeHead(req.url === '/bad' ? 400 : 200, { 'Content-Type': image ? 'image/png' : 'application/json' })
    res.end(image ? 'PNG' : '{"ok":true}')
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const game = join(dir, 'game'), control = join(game, '.marrow', 'control.json')
  try {
    await assert.rejects(ask(game, '/state'), /is the game up/)
    mkdirSync(dirname(control), { recursive: true })
    writeFileSync(control, `{"port": ${server.address().port}, "token": "${token}"`)
    await assert.rejects(ask(game, '/state'), (e) => !e.message.includes(token))
    writeFileSync(control, JSON.stringify({ port: server.address().port, token }))
    assert.deepEqual(await ask(game, '/state'), { ok: true })
    assert.deepEqual(await ask(game, '/config', { key: 'a', value: 'b c' }), { ok: true })
    assert.equal((await ask(game, '/screenshot')).toString(), 'PNG')
    await assert.rejects(ask(game, '/bad'), (e) => /400/.test(e.message) && !e.message.includes(token))
    assert.deepEqual(seen[1], ['POST', '/config', `Bearer ${token}`, '{"key":"a","value":"b c"}'])
    assert.equal(seen[0][0], 'GET')
  } finally {
    server.close()
  }
})

test('a log line says who and how bad', () => {
  assert.equal(logLine({ level: 0, mod_id: 'psychomode', msg: 'loaded', trap_msg: '' }), 'info psychomode: loaded')
  assert.equal(logLine({ level: 2, mod_id: 'x', msg: 'trapped', trap_msg: 'out of bounds' }), 'error x: trapped (out of bounds)')
})

/** Waits until the watchdog of a folder has said something. */
async function says(game, what) {
  for (let i = 0; i < 200; i++) {
    if (what.test(watched(game))) return
    await new Promise((r) => setTimeout(r, 100))
  }
  assert.fail(`the watchdog did not say ${what}:\n${watched(game)}`)
}

// A stand-in for the game: a powershell with the game's words on its command line, and with `show` a window of one pixel
// far off every screen, which takes no focus and is in no task bar.
const STAND_IN = `param([string]$show)
if ($args -or $show) {}
if ($env:STAND_IN_SHOWS) {
  Add-Type -Name W -Namespace S -MemberDefinition '[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern System.IntPtr CreateWindowEx(int ex, string c, string n, uint style, int x, int y, int w, int h, System.IntPtr p, System.IntPtr m, System.IntPtr i, System.IntPtr l);'
  $null = [S.W]::CreateWindowEx(0x08000080, 'STATIC', 'stand-in', [uint32]'0x90000000', -32000, -32000, 1, 1, 0, 0, 0, 0)
}
Start-Sleep -Seconds ([int]$env:STAND_IN_SECONDS)
`

test('the watchdog watches only the game of its folder, ends with it, and kills one that shows a window', { skip: process.platform !== 'win32' && 'Windows only', timeout: 90_000 }, async () => {
  const script = join(dir, 'stand-in.ps1')
  writeFileSync(script, STAND_IN)
  const children = []
  const run = (args, env) => {
    const child = spawn('powershell', args, { windowsHide: true, stdio: 'ignore', env: { ...process.env, ...env } })
    children.push(child)
    return { child, ended: new Promise((r) => child.on('exit', r)) }
  }
  const game = (folder, seconds, shows) => run(['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Dpsychomode.marrow=true', `@${folder}\\java.args`],
    { STAND_IN_SECONDS: String(seconds), STAND_IN_SHOWS: shows ? '1' : '' })
  const folder = (name) => {
    const at = join(dir, name)
    mkdirSync(at, { recursive: true })
    return at
  }
  try {
    const quiet = folder('quiet'), loud = folder('loud')
    const other = game(loud, 30)
    const watch = run(watchdog(quiet, '-Image', 'powershell.exe'))
    await says(quiet, / watching /)
    const mine = game(quiet, 3)
    await says(quiet, new RegExp(`game ${mine.child.pid} began`))
    assert.equal(await watch.ended, 0)
    assert.match(watched(quiet), new RegExp(`game ${mine.child.pid} ended`))
    assert.equal(other.child.exitCode, null, 'the game of another folder was left alone')
    other.child.kill()
    await other.ended

    const eye = run(watchdog(loud, '-Image', 'powershell.exe'))
    await says(loud, / watching /)
    const shown = game(loud, 30, true)
    assert.equal(await eye.ended, 2)
    assert.match(watched(loud), new RegExp(`KILLED ${shown.child.pid} .*'stand-in' 1x1`))
    await shown.ended
  } finally {
    for (const c of children) if (c.exitCode === null) c.kill()
  }
})

test('a script is cut into pieces that a setting takes, between characters', () => {
  const code = `${'a'.repeat(239)}é${'ü'.repeat(200)}\nconsole.log('✓')`
  const cut = pieces(code)
  assert.equal(cut.join(''), code)
  assert.ok(cut.every((p) => Buffer.byteLength(p) <= 240 && p.length > 0))
  assert.equal(cut[0], 'a'.repeat(239))
})

test('the list of functions that the mod for Marrow knows is the one of the Java mod', () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const written = readFileSync(join(root, 'marrow', 'psychomode', 'names.blood'), 'utf8').replaceAll('\r\n', '\n')
  assert.equal(written, names(root), 'run `node dev/marrow-names.mjs`')
})

test('only the pack for test games has the testkit', () => {
  const real = fileURLToPath(new URL('..', import.meta.url)), src = join(dir, 'kit-src'), ws = join(dir, 'kit-ws')
  for (const tree of ['packages', 'kits']) mkdirSync(join(src, tree), { recursive: true })
  writeFileSync(join(src, 'workspace.blood'), 'Workspace { members: ["packages/sdk"] }')
  const calls = () => readFileSync(join(ws, 'mods', 'psychomode', 'dev_calls.blood'), 'utf8')
  stageMod(real, src, ws)
  assert.doesNotMatch(calls(), /psychomodeDev/)
  assert.ok(!existsSync(join(ws, 'mods', 'psychomode', 'dev_tests.blood')))
  stageMod(real, src, ws, undefined, { testkit: true })
  assert.match(calls(), /psychomodeDev\.command/)
})

/** A pack with these assets and nothing else, laid out as Marrow's packages/core/pack writes one. */
function pack(files) {
  const names = Object.keys(files), n = names.length, table = 320, strings = Math.ceil((table + 32 * n) / 64) * 64, blobs = []
  const image = Buffer.alloc(strings)
  image.write('CLOTIMG1')
  image.writeUInt32LE(table / 64, 64 + 4 * 16)
  image.writeUInt32LE(n, 68 + 4 * 16)
  image.writeUInt32LE(strings / 64, 64 + 9 * 16)
  let at = 0
  const add = (text) => { const b = Buffer.from(text), here = at; blobs.push(b); at += b.length; return [here, b.length] }
  names.forEach((name, i) => {
    const [nameAt, nameLong] = add(name), [dataAt, dataLong] = add(files[name])
    image.writeUInt32LE(nameAt, table + 8 * n + 4 * i)
    image.writeUInt32LE(nameLong, table + 12 * n + 4 * i)
    image.writeBigUInt64LE(BigInt(dataAt), table + 16 * n + 8 * i)
    image.writeUInt32LE(dataLong, table + 24 * n + 4 * i)
  })
  return Buffer.concat([image, ...blobs])
}

test('a patched Marrow fuses no pack in CI', () => {
  assert.throws(() => refusePatched(['0001.patch'], { CI: 'true' }), /no pack is fused/)
  refusePatched(['0001.patch'], {})
  refusePatched([], { CI: 'true' })
})

test('a pack is refused that has no script under the name the mod asks for', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..')
  const at = 'assets/psychomode/scripts/'
  const whole = { [`${at}index.txt`]: 'a.ts\r\nb.ts\n', [`${at}a.ts`]: '1', [`${at}b.ts`]: '2' }
  checkScripts(root, pack(whole))
  const other = Object.fromEntries(Object.entries(whole).map(([name, text]) => [name.replace('assets/psychomode/', 'psychomode:'), text]))
  assert.throws(() => checkScripts(root, pack(other)), /no list of scripts/)
  assert.throws(() => checkScripts(root, pack({ ...whole, [`${at}index.txt`]: 'a.ts\nc.ts\n' })), /lacks.*c\.ts/)
  assert.throws(() => checkScripts(root, pack({ ...whole, [`${at}dev.txt`]: 'test/d.ts\n' })), /lacks.*test\/d\.ts/)
})

test('a name that two files of the mod declare is found, but not in a file that the testkit replaces', () => {
  const mod = join(dir, 'clash-mod'), kit = join(dir, 'clash-kit')
  mkdirSync(mod)
  mkdirSync(kit)
  writeFileSync(join(mod, 'a.blood'), 'const MOST: u32 = 1u32\npub fn A.new() {}\nfn one() {\n    fn_like()\n}\n')
  writeFileSync(join(mod, 'b.blood'), 'pub const MOST: u32 = 2u32\npub fn B.new() {}\n')
  writeFileSync(join(kit, 'b.blood'), 'priv fn one() {}\n')
  assert.deepEqual(clashes(mod), ['MOST is in a.blood and in b.blood'])
  assert.deepEqual(clashes(mod, kit), ['one is in a.blood and in b.blood'])
})

test('a package that is used but not named in the deps is found', () => {
  const at = join(dir, 'deps')
  mkdirSync(at)
  writeFileSync(join(at, 'package.blood'), 'Package {\n    name: "x"\n    deps: [\n        Dep { name: "pm_act", caps: [] },\n    ]\n}\n')
  writeFileSync(join(at, 'a.blood'), '// as pm_nav.way does\nfn one() { pm_act.turn(pm_host.Value.Null) }\n')
  assert.deepEqual(undeclared(at), ['pm_host'])
})
