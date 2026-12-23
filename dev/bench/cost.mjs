// What the mod costs the game's own thread, in the running test game: node dev/bench/cost.mjs [case ...]
// Start that with `up -Pfps=0`, or as `installed`, so that it draws as the player's does.
//
// For each case, 400 ticks long, each part the game calls: how often, and its times in microseconds. A frame at 60 fps
// has 16667 of them. The worst one may be the computer's and not the mod's, so the second worst stands beside it.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const game = fileURLToPath(new URL('../game.mjs', import.meta.url)), folder = mkdtempSync(join(tmpdir(), 'psychomode-cost-'))
const TICKS = 400
const root = fileURLToPath(new URL('../..', import.meta.url)), helpers = join(resolve(root, process.env.PSYCHOMODE_RUN ?? 'run'), 'psychomode/scripts/test')
mkdirSync(helpers, { recursive: true })
copyFileSync(join(root, 'dev/tests/scripts/check.ts'), join(helpers, 'check.ts'))
const wait = (seconds) => new Promise((r) => setTimeout(r, seconds * 1000))

/** Runs a script as an agent would; the one before it, if it still runs, is stopped by that. */
function run(code, seconds = 60) {
  const file = join(folder, 'case.ts')
  writeFileSync(file, code)
  const said = execFileSync(process.execPath, [game, 'run', file, String(seconds)], { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26 })
  if (/: failed|not run|FAIL/.test(said)) throw new Error(said)
  return said
}
const arena = "import { arena, command } from './test/check.ts'\nawait arena({ bread: 8 })\n"

/** 1000 blocks change every tick, by command blocks, as no script may run. */
const blocks = `
command('gamerule command_block_output false', 'scoreboard objectives add cost dummy')
const chain = ['scoreboard players add t cost 1', 'execute if score t cost matches 2.. run scoreboard players set t cost 0',
  'execute if score t cost matches 0 run fill 190 112 190 199 121 199 stone', 'execute if score t cost matches 1 run fill 190 112 190 199 121 199 air']
chain.reverse().forEach((c, i) => command('setblock ' + (199 - i) + ' 97 210 ' + (i === 3 ? 'repeating' : 'chain') + '_command_block[facing=east]{auto:1b,Command:"' + c + '"}'))
await tick(20)
`
const alone = (name) => `psychomodeDev.cost('${name}', ${TICKS})\n`
const during = (name, loop) => `${alone(name)}const end = ticks() + ${TICKS + 30}\n${loop}`
const CASES = {
  idle: { before: arena, code: alone('idle') },
  blocks: { before: arena + blocks, code: alone('blocks') },
  overlay: { before: arena, code: during('overlay', "ui.status('Half of it is done', 0.5)\nwhile (ticks() < end) await tick(20)") },
  walk: { before: arena, code: during('walk', `for (let i = 0; ticks() < end; i++) await player.goTo([{ x: 188, y: 101, z: 188 }, { x: 212, y: 101, z: 190 }, { x: 210, y: 101, z: 212 }][i % 3])`) },
  // A place in the sky, far off: it looks for a way until it gives up, again and again.
  search: { before: arena, code: during('search', `while (ticks() < end) { try { await player.goTo({ x: 330, y: 250, z: 330 }) } catch (e) { await tick() } }`) },
}

try {
  for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(CASES)) {
    const { before, code } = CASES[name]
    run(before)
    run(code)
    if (!code.includes('const end')) await wait((TICKS + 40) / 20)
    const said = run(`JSON.stringify(psychomodeDev.cost()['${name}'])`)
    const parts = JSON.parse(JSON.parse(said.match(/^result: (.*)$/m)?.[1] ?? 'null') ?? 'null')
    if (!parts) throw new Error(`nothing was measured: ${said}`)
    for (const [part, t] of Object.entries(parts)) {
      if (t.n) console.log(`${name.padEnd(8)} ${part.padEnd(12)} n ${String(t.n).padStart(6)}  ${['mean', 'median', 'p99', 'second', 'worst'].map((k) => `${k} ${t[k].toFixed(1).padStart(8)}`).join('  ')}`)
    }
    // Together over the time it ran, as part of all the thread has.
    const all = Object.values(parts).reduce((s, t) => s + (t.n ? t.n * t.mean : 0), 0)
    console.log(`${name.padEnd(8)} together ${(all / 1000 / (TICKS * 0.05)).toFixed(3)} ms a second`)
  }
} finally {
  rmSync(folder, { recursive: true, force: true })
}
