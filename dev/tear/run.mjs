// The tests with Tear, against the mod's own classes. First `gradlew tearHost` and, once, `npm ci` here.
//
//   node run.mjs                  all of them
//   node run.mjs planner          the properties of one file
//   node run.mjs turns [options]  the model of who holds the character; options as for `tear test`, such as --replay
//
// RUNS says how many worlds the planner gets.
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const cwd = fileURLToPath(new URL('.', import.meta.url))
const [only = '', ...options] = process.argv.slice(2)
const files = readdirSync(cwd).filter((f) => f.startsWith(only))
const run = (args, env = {}) => spawnSync(process.execPath, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true, env: { ...process.env, ...env } })
const short = (lines) => console.log(lines.map((l) => (l.length > 2000 ? `${l.slice(0, 2000)}...` : l)).join('\n'))
let failed = false

const properties = files.filter((f) => f.endsWith('.test.ts'))
if (properties.length) {
  const { status, stdout, stderr } = run(['--test', '--test-reporter=spec', ...properties])
  // A failure is told three times over; the first is enough.
  const told = (stdout + stderr).split('\n').filter((l) => !/^\s+at .*(node_modules|node:)/.test(l))
  const end = told.findIndex((l) => l.includes('propertyReport:'))
  short(end < 0 ? told : told.slice(0, end))
  failed ||= status !== 0
}
const bun = join(cwd, 'node_modules', 'bun', 'bin', 'bun.exe')
const { bin } = files.some((f) => f.endsWith('.tear.ts')) ? (await import('./node_modules/@anomaly/tear/package.json', { with: { type: 'json' } })).default : {}
for (const file of files.filter((f) => f.endsWith('.tear.ts'))) {
  const { status, stdout, stderr } = run([join(cwd, 'node_modules/@anomaly/tear', bin.tear ?? bin), 'test', file, ...(options.length ? options : ['--runs', '2000', '--max-steps', '25'])], { TEAR_BUN: process.env.TEAR_BUN ?? bun })
  short((stdout + stderr).split('\n'))
  failed ||= status !== 0
}
process.exit(failed ? 1 : 0)
