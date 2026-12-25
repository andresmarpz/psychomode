// What `node dev/game.mjs marrow …` needs: Marrow's clone and build, and what a game with it is started from.
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, copyFileSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateRawSync } from 'node:zlib'

/** What a build makes; all of it lies in run/marrow/out. */
export const OUTPUTS = ['marrow.dll', 'marrow.exe', 'marrow-agent-core.jar', 'marrow-bridge-core.jar']
/** Raised when the steps below change, so that what was built before them is built again. */
const RECIPE = 1

/** What the host's classes name when they hide SDL's windows. Without it a game of 26.4 comes up over what the player does. */
const CHECK = 'requireHeadlessWindowingPatched'
export const HIDES = {
  'com/marrow/hostcore/HostCoreAgent': ['org/lwjgl/sdl/SDLVideo', 'SDL_ShowWindow', 'org/lwjgl/sdl/SDLMouse', 'SDL_SetWindowRelativeMouseMode', CHECK],
  'com/marrow/mc264/Mc264Adapter': [CHECK],
}

const sha1 = (data) => createHash('sha1').update(data).digest('hex')

/** The files in a jar, each with a way to read it. */
function entries(jar) {
  const zip = readFileSync(jar), end = zip.lastIndexOf('PK\x05\x06', zip.length, 'latin1'), all = new Map()
  if (end < 0) throw new Error(`${jar} is no jar`)
  for (let at = zip.readUInt32LE(end + 16), left = zip.readUInt16LE(end + 10); left--;) {
    const name = zip.toString('utf8', at + 46, at + 46 + zip.readUInt16LE(at + 28))
    const method = zip.readUInt16LE(at + 10), size = zip.readUInt32LE(at + 20), header = zip.readUInt32LE(at + 42)
    all.set(name, () => {
      const from = header + 30 + zip.readUInt16LE(header + 26) + zip.readUInt16LE(header + 28), data = zip.subarray(from, from + size)
      return method ? inflateRawSync(data) : data
    })
    at += 46 + zip.readUInt16LE(at + 28) + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  return all
}

/**
 * Why a game with this host jar would show its window, or null when the jar has both halves of what hides it: the agent
 * patches SDL, and the adapter ends the start when that did not happen. It reads the jar, not the game, so it can't tell
 * whether the patch works.
 */
export function unhidden(jar) {
  const all = entries(jar)
  for (const [name, words] of Object.entries(HIDES)) {
    const code = Buffer.concat([...all.keys()].filter((n) => n === `${name}.class` || n.startsWith(`${name}$`)).map((n) => all.get(n)()))
    const missing = words.filter((s) => !code.includes(s))
    if (missing.length) return `${name} of ${jar} does not name ${missing.join(' or ')}: nothing in it hides SDL windows`
  }
  return null
}
const DEV_AGENT = 'dev-commands.jar'

/** Makes the test games' own Java agent, which gives their server `dev stall` and `dev use`, never in the player's pack. */
export function devAgent(root, { mc }, host) {
  const made = join(host, 'dev-agent'), bin = (name) => join(process.env.JAVA_HOME, 'bin', `${name}.exe`)
  const quoted = (path) => `"${path.replaceAll('\\', '/')}"`
  rmSync(made, { recursive: true, force: true })
  mkdirSync(join(made, 'classes'), { recursive: true })
  const list = join(made, 'javac.args'), manifest = join(made, 'MANIFEST.MF')
  writeFileSync(list, ['-d', quoted(join(made, 'classes')), '-cp', quoted([...mc.libraries.map((l) => l.path), mc.client].join(';')),
    quoted(join(root, 'marrow', 'testkit', 'agent', 'DevCommands.java'))].join('\n'))
  execFileSync(bin('javac'), [`@${list}`], { windowsHide: true })
  writeFileSync(manifest, 'Premain-Class: DevCommands\n')
  execFileSync(bin('jar'), ['--create', '--file', join(host, DEV_AGENT), '--manifest', manifest, '-C', join(made, 'classes'), '.'], { windowsHide: true })
}

/** How the game starts with Marrow, its folder `dir` and the host's files in `host`: java, and its arguments. */
export function launch({ mc }, dir, host) {
  const natives = (name) => join(dir, 'natives', name)
  const args = [
    '-Xmx3G', '-Xss8m', '--enable-native-access=ALL-UNNAMED', '--add-exports', 'java.base/jdk.internal.misc=ALL-UNNAMED',
    ...['java.library.path=java', 'jna.tmpdir=jna', 'org.lwjgl.system.SharedLibraryExtractPath=lwjgl', 'io.netty.native.workdir=netty'].map((w) => `-D${w.split('=')[0]}=${natives(w.split('=')[1])}`),
    `-javaagent:${join(host, 'marrow-agent-core.jar')}`,
    `-javaagent:${join(host, DEV_AGENT)}`,
    `-Dmarrow.gamedir=${dir}`, `-Dmarrow.dll=${join(host, 'marrow.dll')}`, `-Dmarrow.mc=${mc.version}`, '-Dmarrow.agent=true',
    // Never off: a test game stays out of the player's way.
    '-Dmarrow.headless=true',
    '-cp', [...mc.libraries.map((l) => l.path), mc.client].join(';'), mc.main,
    '--username', 'Tester', '--version', mc.version, '--versionType', 'release', '--gameDir', dir, '--assetsDir', mc.assets, '--assetIndex', mc.index,
    '--uuid', '00000000000040008000000000000001', '--accessToken', '0', '--width', '1280', '--height', '720', '--quickPlaySingleplayer', 'psychotest',
  ]
  return { java: join(process.env.JAVA_HOME, 'bin', 'java.exe'), args }
}

/** The checkout that a worktree belongs to, or null in the checkout itself. */
function checkout(root) {
  try {
    return readFileSync(join(root, '.git'), 'utf8').match(/^gitdir: (.+?)[\\/]\.git[\\/]worktrees[\\/]/m)?.[1] ?? null
  } catch {
    return null
  }
}

/**
 * The folder of a tool: the variable, or what `run/marrow/tools.json` of this copy says, such as
 * `{ "BLOOD_HOME": "...", "LLVM_HOME": "..." }`, or else the one of the checkout that this worktree belongs to.
 */
export function toolDir(root, variable, env = process.env) {
  if (env[variable]) return env[variable]
  for (const at of [root, checkout(root)]) {
    const file = at && join(at, 'run', 'marrow', 'tools.json')
    if (!file || !existsSync(file)) continue
    const dir = JSON.parse(readFileSync(file, 'utf8'))[variable]
    if (dir) return dir
  }
  return null
}

/** A tool's folder, and the program in it. */
function tool(root, variable, program, what) {
  const dir = toolDir(root, variable)
  if (!dir) throw new Error(`set ${variable} to the folder of ${what} (the one with bin/${program}.exe in it), or name it in run/marrow/tools.json`)
  const exe = join(dir, 'bin', `${program}.exe`)
  if (!existsSync(exe)) throw new Error(`${variable} is ${dir}, and there is no bin/${program}.exe in it`)
  return { dir, exe }
}

/** The client of the version in gradle.properties and its libraries, as Loom's Gradle left them on this computer. */
export function game(root) {
  const version = readFileSync(join(root, 'gradle.properties'), 'utf8').match(/^minecraft_version=(.+)$/m)[1].trim()
  const gradle = process.env.GRADLE_USER_HOME ?? join(homedir(), '.gradle'), loom = join(gradle, 'caches', 'fabric-loom')
  const info = join(loom, version, 'mojang_minecraft_info.json')
  const missing = (what) => new Error(`${what} is not in the Gradle caches; \`node dev/game.mjs build classes\` fetches it`)
  if (!existsSync(info)) throw missing(`Minecraft ${version}`)
  const said = JSON.parse(readFileSync(info, 'utf8'))
  const client = join(loom, version, 'minecraft-client.jar')
  if (!existsSync(client) || sha1(readFileSync(client)) !== said.downloads.client.sha1) throw missing('the unchanged client jar')
  const allowed = (l) => !l.rules || l.rules.reduce((ok, r) => (!r.os || (r.os.name === 'windows' && !r.os.arch) ? r.action === 'allow' : ok), false)
  const libraries = said.libraries.filter(allowed).filter((l) => !/:natives-windows-arm64$/.test(l.name)).map((l) => {
    const [group, name, v] = l.name.split(':'), file = l.downloads.artifact.path.split('/').at(-1)
    const dir = join(gradle, 'caches', 'modules-2', 'files-2.1', group, name, v)
    const path = (existsSync(dir) ? readdirSync(dir) : []).map((hash) => join(dir, hash, file)).find((p) => existsSync(p) && sha1(readFileSync(p)) === l.downloads.artifact.sha1)
    if (!path) throw missing(l.name)
    return { name, path }
  })
  // Loom names the index after both.
  const assets = join(loom, 'assets'), index = `${version}-${said.assetIndex.id}`
  if (!existsSync(join(assets, 'indexes', `${index}.json`))) throw missing('the assets index')
  return { version, client, libraries, assets, index, main: said.mainClass }
}

/** The commit and the patches that Marrow is built from. */
function upstream(root) {
  const [, url, commit] = readFileSync(join(root, 'marrow', 'UPSTREAM'), 'utf8').match(/^marrow (\S+) ([0-9a-f]{8,40})$/m) ?? []
  if (!commit) throw new Error('marrow/UPSTREAM has no line `marrow <url> <commit>`')
  const dir = join(root, 'marrow', 'patches')
  const patches = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.patch')).sort().map((f) => join(dir, f)) : []
  return { url, commit, patches }
}

/** All that a build depends on, and what it needs. */
export function plan(root) {
  const blood = tool(root, 'BLOOD_HOME', 'blood', 'Blood'), clang = tool(root, 'LLVM_HOME', 'clang', 'LLVM')
  if (!process.env.JAVA_HOME) throw new Error('set JAVA_HOME to a JDK 25')
  const at = join(root, 'run', 'marrow'), mc = game(root), from = upstream(root)
  const stamp = (file) => `${file} ${statSync(file).size} ${statSync(file).mtimeMs}`
  const h = createHash('sha1')
  for (const part of [RECIPE, from.url, from.commit, stamp(blood.exe), stamp(clang.exe), process.env.JAVA_HOME, mc.client, ...mc.libraries.map((l) => l.path)]) h.update(`${part}\n`)
  for (const patch of from.patches) h.update(readFileSync(patch))
  return { root, at, src: join(at, 'src'), out: join(at, 'out'), key: h.digest('hex'), blood, clang, mc, ...from }
}

/** Whether what is in run/marrow/out was built from these sources. */
export const built = ({ at, out, key }) => existsSync(join(at, 'build.key')) && readFileSync(join(at, 'build.key'), 'utf8') === key && OUTPUTS.every((f) => existsSync(join(out, f)))

/** What the clone `src` has that its commit has not; after our own patches that is what we put there. */
function changed(src, env = process.env) {
  const git = (...args) => execFileSync('git', ['-C', src, ...args], { env, windowsHide: true, maxBuffer: 1 << 26 }).toString()
  return sha1(git('status', '--porcelain') + git('diff', 'HEAD', '--binary'))
}

/**
 * Takes a finished build of the same sources from another worktree on this computer, instead of a quarter of an hour of
 * the one place there is for builds. Gives the folder it came from, or null.
 */
export function borrow(p) {
  const home = checkout(p.root), beside = dirname(p.root)
  const others = [...home ? [home, ...readdirSync(beside).map((name) => join(beside, name))] : []].filter((at) => at !== p.root)
  const left = join(p.at, 'changes.key')
  for (const other of others) {
    const from = { at: join(other, 'run', 'marrow'), out: join(other, 'run', 'marrow', 'out'), key: p.key }
    if (!built(from) || !existsSync(join(from.at, 'changes.key')) || !existsSync(join(from.at, 'src', '.git'))) continue
    // Work in the clone that no build made is not written over; the build says so.
    if (existsSync(p.src) && !(existsSync(left) && readFileSync(left, 'utf8') === changed(p.src))) return null
    for (const old of [join(p.at, 'build.key'), left, p.src]) rmSync(old, { recursive: true, force: true, maxRetries: 5 })
    mkdirSync(p.out, { recursive: true })
    try {
      cpSync(join(from.at, 'src'), p.src, { recursive: true, preserveTimestamps: true })
      for (const f of OUTPUTS) copyFileSync(join(from.out, f), join(p.out, f))
      copyFileSync(join(from.at, 'changes.key'), left)
    } catch (error) {
      console.log(`could not take the build of ${other}: ${error.message}`)
      rmSync(p.src, { recursive: true, force: true, maxRetries: 5 })
      return null
    }
    // It may have begun another build meanwhile: that takes its key away first.
    if (built(from) && readFileSync(left, 'utf8') === changed(p.src)) {
      writeFileSync(join(p.at, 'build.key'), p.key)
      return other
    }
    rmSync(p.src, { recursive: true, force: true, maxRetries: 5 })
  }
  return null
}
/** What Blood and Marrow's command line see. */
function environment({ at, blood, clang }) {
  const std = join(blood.dir, 'share', 'blood', 'std-store')
  const env = {
    ...process.env,
    Path: `${join(blood.dir, 'bin')};${join(clang.dir, 'bin')};${process.env.Path ?? process.env.PATH}`,
    BLOOD_CC: clang.exe,
    MARROW_BLOOD: blood.exe,
    ...existsSync(std) ? { BLOOD_STD_STORE: std } : {},
    MARROW_JDK25_HOME: process.env.JAVA_HOME,
    // Its tests would read the player's PrismLauncher.
    MARROW_PRISM_DIR: join(at, 'no-prism'),
    GIT_TERMINAL_PROMPT: '0',
  }
  delete env.PATH
  return env
}

/** Runs one program after another, all into the log; the end of it is shown when one fails. */
function runner(file, log, env) {
  return async (program, args, cwd) => {
    const child = spawn(program, args, { cwd, env, windowsHide: true, stdio: ['ignore', file, file] })
    const code = await new Promise((done, fail) => child.on('error', fail).on('exit', done))
    if (code) {
      console.log(readFileSync(log, 'utf8').split('\n').slice(-30).join('\n'))
      throw new Error(`${program} ${args.join(' ')} ended with ${code}; the whole log is ${log}`)
    }
  }
}

/**
 * Our mod and the libraries it brings, fused: Marrow loads `pack.clot` from the game's folder. Not a `.bmod.dll` in
 * `mods`: Marrow (at 1663bc51) loads one built from several mods as a single slot, so all but the first get no services.
 */
export const MOD = 'pack.clot'

/** The name the finished pack is built under: its Marrow is patched, so a copy of the file says what it is. */
export const BUILT_MOD = 'pack-test-only.clot'
/** Those that check Marrow in a game; each goes alone into `mods`, in place of ours. */
export const CHECKS = ['probe', 'clock', 'courses']

/** What a manifest leaves out of its sources it names from the workspace, so that moves with the package. */
function moved(dir, from, to) {
  const file = join(dir, 'package.blood')
  if (existsSync(file)) writeFileSync(file, readFileSync(file, 'utf8').replaceAll(`\"${from}/`, `\"${to}/`))
}

/**
 * What the mod reads with `marrow.Assets`: the bundled scripts, and for test games, which are all that is built so
 * far, the scripts of the live tests under `test/`, listed in dev.txt.
 */
function stageAssets(root, assets) {
  const scripts = join(assets, 'scripts'), bundled = join(root, 'src', 'main', 'resources', 'psychomode')
  cpSync(join(bundled, 'scripts'), scripts, { recursive: true })
  cpSync(join(bundled, 'api.d.ts'), join(assets, 'api.d.ts'))
  const tests = join(root, 'dev', 'tests', 'scripts')
  cpSync(tests, join(scripts, 'test'), { recursive: true })
  writeFileSync(join(scripts, 'dev.txt'), readdirSync(tests).map((f) => `test/${f}\n`).join(''))
}

/**
 * A workspace for the mod in `ws`: Marrow's packages from `src` with ours beside them. Its build finds a package only
 * in the tree of its SDK, and ours does not lie in that one. The mod goes into `mods`, and with it each package of ours
 * that has a `marrow.blood`: a library with native code has to be in the pack.
 */
export function stageMod(root, src, ws, check, { testkit = false } = {}) {
  rmSync(ws, { recursive: true, force: true })
  // Marrow's runtime depends on its kits, so they are members as well.
  for (const dir of ['packages', 'kits']) cpSync(join(src, dir), join(ws, dir), { recursive: true })
  const theirs = readFileSync(join(src, 'workspace.blood'), 'utf8').match(/"(packages|kits)\/[^"]+"/g)
  const ours = readdirSync(join(root, 'marrow', 'packages')).map((name) => {
    const from = join(root, 'marrow', 'packages', name)
    const at = existsSync(join(from, 'marrow.blood')) ? `mods/${name}` : `packages/${name}`
    cpSync(from, join(ws, at), { recursive: true })
    if (at.startsWith('mods/')) moved(join(ws, at), `packages/${name}`, at)
    return `"${at}"`
  })
  cpSync(join(root, 'marrow', 'psychomode'), join(ws, 'mods', 'psychomode'), { recursive: true })
  moved(join(ws, 'mods', 'psychomode'), 'psychomode', 'mods/psychomode')
  stageAssets(root, join(ws, 'mods', 'psychomode', 'assets', 'psychomode'))
  // Where the tests of a package look for what the Java original made of its cases.
  const golden = join(root, 'marrow', 'golden')
  for (const f of readdirSync(golden)) if (f.endsWith('.txt')) cpSync(join(golden, f), join(ws, 'golden', f))
  // Files of the testkit take the place of the mod's own of the same name.
  if (testkit) cpSync(join(root, 'marrow', 'testkit', 'psychomode'), join(ws, 'mods', 'psychomode'), { recursive: true })
  if (check) cpSync(join(root, 'marrow', check), join(ws, check), { recursive: true })
  const members = [...theirs, ...ours, '"mods/psychomode"', ...(check ? [`"${check}"`] : [])].map((w) => `        ${w},`)
  writeFileSync(join(ws, 'workspace.blood'), `Workspace {\n    members: [\n${members.join('\n')}\n    ]\n}\n`)
}

/** The pack for test games, with the stand-ins of `marrow/testkit`. It is never released, hence its own name. */
export const TEST_MOD = 'pack-test.clot'

/**
 * Names that two files of a mod declare, a line each. The compiler refuses them too, but only after the wait for a
 * build. A file in a later folder takes the place of one with its name, as `stageMod` copies them.
 */
export function clashes(...folders) {
  const files = new Map(), seen = new Map(), out = []
  for (const dir of folders) for (const f of readdirSync(dir)) if (f.endsWith('.blood')) files.set(f, join(dir, f))
  for (const [file, path] of files) {
    for (const [, name] of readFileSync(path, 'utf8').matchAll(/^(?:(?:pub|priv) )?(?:fn|const|struct|enum|bundle) ([\w.]+)/gm)) {
      if (seen.has(name)) out.push(`${name} is in ${seen.get(name)} and in ${file}`)
      else seen.set(name, file)
    }
  }
  return out
}

/**
 * The packages of ours that the files of a folder use and its package.blood does not name. `blood check` lets them
 * pass; only fusing the pack refuses them, after the wait for a build.
 */
export function undeclared(dir) {
  const named = new Set([...readFileSync(join(dir, 'package.blood'), 'utf8').matchAll(/Dep \{ name: "(\w+)"/g)].map((m) => m[1])), out = new Set()
  for (const f of readdirSync(dir)) if (f.endsWith('.blood') && f !== 'package.blood') {
    const code = readFileSync(join(dir, f), 'utf8').replace(/\/\/.*$/gm, '')
    for (const [, name] of code.matchAll(/\b(pm_[a-z]+)\./g)) if (!named.has(name)) out.add(name)
  }
  return [...out].sort()
}

/** The assets of a finished pack by name, read from its table (Marrow's packages/core/pack). */
export function packAssets(pack) {
  if (pack.toString('latin1', 0, 8) !== 'CLOTIMG1') throw new Error('that is no pack of Marrow')
  const section = (i) => ({ from: pack.readUInt32LE(64 + i * 16) * 64, count: pack.readUInt32LE(68 + i * 16) })
  const { from, count } = section(4), strings = section(9).from
  const column = (before, width, i) => from + before * count + width * i
  return new Map(Array.from({ length: count }, (_, i) => {
    const name = strings + pack.readUInt32LE(column(8, 4, i)), length = pack.readUInt32LE(column(12, 4, i))
    const data = strings + Number(pack.readBigUInt64LE(column(16, 8, i)))
    return [pack.toString('utf8', name, name + length), pack.subarray(data, data + pack.readUInt32LE(column(24, 4, i)))]
  }))
}

/**
 * Fails unless the pack has the scripts under the names that the mod asks for. The mod's own tests give it assets under
 * whatever names it asks for, so they pass also when Marrow keeps them under others.
 */
export function checkScripts(root, pack) {
  const asked = readFileSync(join(root, 'marrow', 'psychomode', 'sources.blood'), 'utf8').match(/^const SCRIPTS: str = "([^"]*)"/m)?.[1]
  if (asked === undefined) throw new Error('sources.blood no longer says where scripts are as `const SCRIPTS: str`')
  const has = packAssets(pack), lines = (name) => has.get(asked + name)?.toString().split('\n').map((l) => l.trim()).filter(Boolean)
  const bundled = lines('index.txt')
  if (!bundled?.length) throw new Error(`the pack has no list of scripts at ${asked}index.txt: the mod would find none`)
  const gone = [...bundled, ...lines('dev.txt') ?? []].filter((file) => !has.has(asked + file))
  if (gone.length) throw new Error(`the pack lacks, under ${asked}: ${gone.join(', ')}`)
}

/** Types and ownership of the mod, or of `what`, and its tests, in a workspace of its own: seconds, and beside any build. */
export async function checkMod(p, log, { testkit = false, what = 'psychomode' } = {}) {
  const ws = join(p.at, 'checkws')
  stageMod(p.root, p.src, ws, undefined, { testkit })
  const file = openSync(log, 'w')
  try {
    await runner(file, log, environment(p))(p.blood.exe, ['--no-color', '--db', join(p.at, 'blooddb-check'), 'check', what], ws)
  } finally {
    closeSync(file)
  }
}

// The engine for test games until the official one can pause: frozen, and its tests need its own native library.
const STAND_INS = ['pm_engine', 'pm_script', 'pm_text']

/** The packages of ours that have tests, without the stand-ins. */
export function tested(root) {
  const all = join(root, 'marrow', 'packages')
  return readdirSync(all).filter((name) => !STAND_INS.includes(name) && existsSync(join(all, name, 'package.blood')) && readdirSync(join(all, name)).some((f) => f.endsWith('.blood') && /^test /m.test(readFileSync(join(all, name, f), 'utf8'))))
}

/**
 * A patched Marrow lets a mod call native code, which only our test games may do (`marrow/patches/README.md`). So
 * nothing automated may make a pack with it that could end up with others.
 */
export function refusePatched(patches, env = process.env) {
  if (env.CI && patches.length) throw new Error(`CI is set and Marrow has ${patches.length} of our patches: no pack is fused. It would be for test games only (marrow/patches/README.md)`)
}

/** Tests the mod against Marrow's simulated host, unless not asked to, and fuses it into run/marrow/out. */
export async function makeMod(p, log, { test = true, check, testkit = false } = {}) {
  const { root, at, src, out, blood } = p, ws = join(at, 'modws'), db = join(at, 'blooddb-mod')
  stageMod(root, src, ws, check, { testkit })
  const file = openSync(log, 'w'), run = runner(file, log, environment(p))
  try {
    // A check has nothing to test without a game.
    if (check) return await run(join(out, 'marrow.exe'), ['build', check, '--sdk', ws, '--db', `${db}-build`, '-o', join(out, `${check}.bmod.dll`)], ws)
    // The packages have tests of their own, which testing the mod does not run. They are the same for both packs.
    // Blood tests all that depends on a package with it, the stand-in engine too, so each is asked for by name.
    const own = testkit ? [] : tested(root)
    if (test) for (const what of [...own, 'psychomode']) await run(blood.exe, ['--no-color', '--db', db, 'test', what, '-k', `${what}.`, '--timeout', '300'], ws)
    refusePatched(p.patches)
    const fuse = ['fuse', 'mods', '--compile', '--allow-host-caps', '--no-export-content', '--sdk', ws, '-o', join(out, testkit ? TEST_MOD : BUILT_MOD)]
    await run(join(out, 'marrow.exe'), fuse, ws)
    checkScripts(root, readFileSync(join(out, testkit ? TEST_MOD : BUILT_MOD)))
  } finally {
    closeSync(file)
  }
}

/** Clones, patches and builds; all it says goes to the log, and how long each step took also to the console. */
export async function make(p, log) {
  const { at, src, out, blood, clang, mc } = p
  for (const dir of [at, out]) mkdirSync(dir, { recursive: true })
  rmSync(join(at, 'build.key'), { force: true })
  const file = openSync(log, 'w'), begun = Date.now()
  const say = (line) => { console.log(line); writeSync(file, `${line}\n`) }
  const env = environment(p)
  // Marrow's adapter needs more of them with almost every version, so it gets all the game has.
  env.MARROW_MC264_CP = [mc.client, ...mc.libraries.map((l) => l.path)].join(';')
  const start = runner(file, log, env), run = (program, args, cwd = src) => start(program, args, cwd)
  const step = async (name, work) => {
    const since = Date.now()
    say(`--- ${name}`)
    await work()
    say(`${name}: ${Math.round((Date.now() - since) / 1000)} s`)
  }
  const git = (...args) => execFileSync('git', ['-C', src, ...args], { env, windowsHide: true, maxBuffer: 1 << 26 }).toString()
  /** What differs from the commit; after our own patches that is what we put there. */
  const changes = () => sha1(git('status', '--porcelain') + git('diff', 'HEAD', '--binary'))
  const left = join(at, 'changes.key')
  let ours = false
  try {
    await step('sources', async () => {
      // Its build script refuses CRLF.
      if (!existsSync(join(src, '.git'))) await run('git', ['clone', '--no-checkout', '-c', 'core.autocrlf=false', '-c', 'core.eol=lf', p.url, src], at)
      else if (existsSync(left) && readFileSync(left, 'utf8') !== changes()) throw new Error(`${src} has changes that no build made; keep them as a patch or remove them`)
      try { git('cat-file', '-e', `${p.commit}^{commit}`) } catch { await run('git', ['fetch', 'origin']) }
      await run('git', ['checkout', '--force', '--detach', p.commit])
      await run('git', ['clean', '-fd'])
      rmSync(left, { force: true })
      for (const patch of p.patches) await run('git', ['apply', '--whitespace=nowarn', patch])
      writeFileSync(left, changes())
      ours = true
    })
    const compile = (...args) => run(blood.exe, ['--no-color', '--db', join(at, 'blooddb'), 'build', ...args])
    await step('runtime dll', () => compile('runtime', '--cdylib', '--opt=2', '-o', join(out, 'marrow.dll')))
    await step('command line', () => compile('cli.main', '--opt=2', '-o', join(out, 'marrow.exe')))
    await step('host jars', async () => {
      await run('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(src, 'host', 'src', 'build-core.ps1')])
      for (const jar of ['marrow-agent-core.jar', 'marrow-bridge-core.jar']) copyFileSync(join(src, 'host', 'build', jar), join(out, jar))
    })
    writeFileSync(join(at, 'build.key'), p.key)
    say(`Marrow ${p.commit} with ${p.patches.length} patches built after ${Math.round((Date.now() - begun) / 1000)} s`)
  } finally {
    // Also after a failed step: what it left in the clone is no work of anyone's.
    if (ours) writeFileSync(left, changes())
    closeSync(file)
  }
}

/** What ends a game with Marrow that shows itself; it runs beside the game, started before it. */
export const WATCHDOG = join(dirname(fileURLToPath(import.meta.url)), 'marrow-watchdog.ps1')
export const watchdog = (dir, ...more) => ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', WATCHDOG, '-Dir', dir, ...more]
/** What the watchdog of a game's folder has written. While it writes, nobody else can open the file: try again then. */
export function watched(dir) {
  const file = join(dir, 'watchdog.log')
  for (let left = 50; ; left--) {
    try {
      return existsSync(file) ? readFileSync(file, 'utf8') : ''
    } catch (error) {
      if (error.code !== 'EBUSY' || !left) throw error
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)
    }
  }
}

/**
 * Asks Marrow's agent in the game of `dir`: with a body it posts that. The port and the token are the game's own, from
 * `.marrow/control.json`; the token goes nowhere but into the request.
 */
export async function ask(dir, path, body) {
  let control
  try {
    control = JSON.parse(readFileSync(join(dir, '.marrow', 'control.json'), 'utf8'))
  } catch {
    // Without what the file said: it holds the token.
    throw new Error(`there is no readable .marrow/control.json in ${dir}; is the game up?`)
  }
  const response = await fetch(`http://127.0.0.1:${control.port}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${control.token}`, ...body && { 'Content-Type': 'application/json' } },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  })
  const data = Buffer.from(await response.arrayBuffer())
  if (!response.ok) throw new Error(`${path}: ${response.status} ${data.toString().slice(0, 300)}`)
  return response.headers.get('content-type')?.includes('json') ? JSON.parse(data.toString()) : data
}

/** A line of `GET /logs`: all that mods, the runtime and the agent logged, which Marrow writes into no file. */
export const logLine = ({ level, mod_id, msg, trap_msg }) => `${['info', 'warn', 'error'][level] ?? level} ${mod_id}: ${msg}${trap_msg ? ` (${trap_msg})` : ''}`

// ---------- scripts, which the mod takes through its settings ----------

/** A setting takes 256 bytes; a script goes in pieces of at most so many, none of which cuts a character. */
export function pieces(code, max = 240) {
  const out = []
  let piece = '', size = 0
  for (const c of code) {
    const bytes = Buffer.byteLength(c)
    if (size + bytes > max) out.push(piece), piece = '', size = 0
    piece += c
    size += bytes
  }
  if (piece) out.push(piece)
  return out
}

/** Has the mod run `code`; `tag` marks its lines in the log. */
export async function sendScript(dir, tag, name, code) {
  const parts = pieces(code)
  if (parts.length > 900) throw new Error(`${name} is too long to be sent: ${Buffer.byteLength(code)} bytes`)
  for (const [i, value] of parts.entries()) await ask(dir, '/config', { key: `psychomode.code.${i}`, value })
  await ask(dir, '/config', { key: 'psychomode.run', value: `${tag} ${parts.length} ${name.replaceAll(' ', '_')}` })
}

/** Has the mod stop all scripts. */
export const stopScripts = (dir, tag) => ask(dir, '/config', { key: 'psychomode.run', value: `${tag} stop` })

/**
 * Follows the script of `tag` from the log entry `since` until it ends or `seconds` pass. `show` gets each of its lines
 * without the mark. Gives how it ended: `done`, `failed`, `stopped`, or `going` when the time was up.
 */
export async function followScript(dir, tag, since, seconds, show) {
  const mark = `psychomode: ${tag} `, until = Date.now() + seconds * 1000
  while (true) {
    // One connection that a busy computer drops is not the end of the script; a game that is gone answers none of them.
    let said
    for (let tries = 0; !said; tries++) {
      try {
        said = await ask(dir, `/logs?since=${since}`)
      } catch (error) {
        if (tries === 5) throw error
        await new Promise((done) => setTimeout(done, 1000))
      }
    }
    const { entries, next_seq } = said
    since = next_seq
    for (const { msg } of entries) {
      if (!msg.startsWith(mark)) continue
      const line = msg.slice(mark.length)
      show(line)
      const ended = line.match(/^(done|failed|stopped)\b/)?.[1]
      if (ended) return ended
    }
    if (Date.now() >= until) return 'going'
    await new Promise((done) => setTimeout(done, 200))
  }
}
