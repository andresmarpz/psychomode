#!/usr/bin/env node
// What an update does to the files of a player: starts the jar in build/libs twice, the second time over a folder as an
// older version and its player have left it.
//
//   node dev/update.mjs [older.jar]   after `node dev/game.mjs build build devClasses`; in run/installed; ends with ALL OK.
//                                     The first start is with the older jar, when there is one
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), run = join(root, 'run/installed')
const older = process.argv[2] && resolve(process.argv[2])
// Else each start would clear the scripts and settings away, as other tests want it.
const env = { ...process.env, PSYCHOMODE_RUN: 'run/installed', PSYCHOMODE_KEEP: '1' }
const game = (what, more) => execFileSync(process.execPath, [join(root, 'dev/game.mjs'), what], { stdio: 'inherit', env: { ...env, ...more } })
const say = (code) => { const f = join(run, 'say.ts'); writeFileSync(f, code); return execFileSync(process.execPath, [join(root, 'dev/game.mjs'), 'run', f], { encoding: 'utf8', env }) }
const mod = (...f) => join(run, 'psychomode', ...f), script = (name) => mod('scripts', name), settings = join(run, 'config/psychomode.json')
const read = (f) => readFileSync(f, 'utf8').replaceAll('\r\n', '\n'), ours = (name) => read(join(root, 'src/main/resources/psychomode/scripts', name))
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16)
let bad = 0
const check = (name, good) => { if (!good) bad++; console.log(good ? `ok   ${name}` : `FAIL ${name}`) }

for (const f of [mod(), settings, `${settings}.damaged`]) rmSync(f, { recursive: true, force: true })
try {
  game('installed', older ? { PSYCHOMODE_JAR: older } : {})
  if (!older) check('a first start brings all scripts', read(join(root, 'src/main/resources/psychomode/scripts/index.txt')).trim().split('\n').every((s) => read(script(s)) === ours(s)))
  say(`memory.set('areas', [{ name: 'ores', use: 'storage', dimension: 'overworld', from: { x: 1, y: 2, z: 3 }, to: { x: 4, y: 5, z: 6 } }])`)
  game('down')

  const token = JSON.parse(read(mod('agent.json'))).token, config = JSON.parse(read(settings)), old = '// @name Guard\n// of an older version\n', mine = `${ours('gather.ts')}// mine\n`
  writeFileSync(script('guard.ts'), old)
  config.installed['guard.ts'] = hash(old)
  config.placesPerSecond = 5
  writeFileSync(settings, JSON.stringify(config))
  writeFileSync(script('gather.ts'), mine)
  rmSync(script('wall.ts'))
  writeFileSync(script('my own.ts'), 'tick()\n')
  writeFileSync(script('api.d.ts'), '// of an older version\n')
  writeFileSync(mod('native', '0123456789abcdef-psychomode.dll'), 'of an older version')
  writeFileSync(mod('psychomode-mcp.exe'), 'of an older version')
  game('installed')
  check('one that the player has not changed is replaced', read(script('guard.ts')) === ours('guard.ts'))
  check('one that they have edited stays', read(script('gather.ts')) === mine)
  check('one that they have deleted stays away', !existsSync(script('wall.ts')))
  check('one of their own stays', read(script('my own.ts')) === 'tick()\n')
  check('the documentation is replaced', read(script('api.d.ts')).includes('declare const player'))
  check('the settings stay', JSON.parse(read(settings)).placesPerSecond === 5)
  const areas = say(`memory.get('areas', []).map((a) => a.name + a.to.z).join()`)
  if (!areas.includes('ores6')) console.log(areas)
  check('a marked area stays', areas.includes('ores6'))
  check('an agent is still set up', JSON.parse(read(mod('agent.json'))).token === token)
  check('the program for agents is replaced', readFileSync(mod('psychomode-mcp.exe')).length > 100_000)
  check('only the new engine is there', readdirSync(mod('native')).length === 1 && !existsSync(mod('native', '0123456789abcdef-psychomode.dll')))
} finally {
  game('down')
}

writeFileSync(settings, '{ "placesPerSecond": 5, "overl')
rmSync(script('guard.ts'))
writeFileSync(script('guard.ts'), ours('guard.ts'))
try {
  game('installed')
  const now = JSON.parse(read(settings))
  check('damaged settings are kept beside the new ones', read(`${settings}.damaged`).endsWith('"overl') && now.placesPerSecond === 8)
  check('and what is unchanged is known again', now.installed['guard.ts'] === hash(ours('guard.ts')) && !now.installed['gather.ts'])
} finally {
  game('down')
}
console.log(bad ? `${bad} FAILED` : 'ALL OK')
process.exit(bad ? 1 : 0)