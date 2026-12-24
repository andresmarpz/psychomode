// What `node dev/game.mjs marrow …` needs: Marrow's clone and build, and what a game with it is started from.
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** What a build makes; all of it lies in run/marrow/out. */
export const OUTPUTS = ['marrow.dll', 'marrow.exe', 'marrow-agent-core.jar', 'marrow-bridge-core.jar']
/** Raised when the steps below change, so that what was built before them is built again. */
const RECIPE = 1
/** The libraries of the game that Marrow's typed adapter is compiled against, as in its release workflow. */
const ADAPTER = ['failureaccess', 'guava', 'brigadier', 'datafixerupper', 'netty-buffer', 'netty-common', 'fastutil', 'joml', 'lwjgl', 'lwjgl-sdl', 'lwjgl-spvc', 'lwjgl-shaderc']

const sha1 = (data) => createHash('sha1').update(data).digest('hex')

/** A tool's folder from the environment, and the program in it. */
function tool(variable, program, what) {
  const dir = process.env[variable]
  if (!dir) throw new Error(`set ${variable} to the folder of ${what} (the one with bin/${program}.exe in it)`)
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
  const blood = tool('BLOOD_HOME', 'blood', 'Blood'), clang = tool('LLVM_HOME', 'clang', 'LLVM')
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

/** Clones, patches and builds; all it says goes to the log, and how long each step took also to the console. */
export async function make(p, log) {
  const { at, src, out, blood, clang, mc } = p
  for (const dir of [at, out]) mkdirSync(dir, { recursive: true })
  rmSync(join(at, 'build.key'), { force: true })
  const file = openSync(log, 'w'), begun = Date.now()
  const say = (line) => { console.log(line); writeSync(file, `${line}\n`) }
  const std = join(blood.dir, 'share', 'blood', 'std-store')
  const env = {
    ...process.env,
    Path: `${join(blood.dir, 'bin')};${join(clang.dir, 'bin')};${process.env.Path ?? process.env.PATH}`,
    BLOOD_CC: clang.exe,
    MARROW_BLOOD: blood.exe,
    ...existsSync(std) ? { BLOOD_STD_STORE: std } : {},
    MARROW_JDK25_HOME: process.env.JAVA_HOME,
    MARROW_MC264_CP: [mc.client, ...ADAPTER.map((n) => {
      const found = mc.libraries.find((l) => l.name === n)
      if (!found) throw new Error(`the game has no library ${n}`)
      return found.path
    })].join(';'),
    // Its tests would read the player's PrismLauncher.
    MARROW_PRISM_DIR: join(at, 'no-prism'),
    GIT_TERMINAL_PROMPT: '0',
  }
  delete env.PATH
  const run = async (program, args, cwd = src) => {
    const child = spawn(program, args, { cwd, env, windowsHide: true, stdio: ['ignore', file, file] })
    const code = await new Promise((done, fail) => child.on('error', fail).on('exit', done))
    if (code) {
      console.log(readFileSync(log, 'utf8').split('\n').slice(-30).join('\n'))
      throw new Error(`${program} ${args.join(' ')} ended with ${code}; the whole log is ${log}`)
    }
  }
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
