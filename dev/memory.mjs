#!/usr/bin/env node
// Damages and swaps the file of what is known of the test world, enters the world again, and looks at what the player
// is told and what is left.
//
//   node dev/memory.mjs       with the test game up; ends with ALL OK, and closes the game
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), run = resolve(root, process.env.PSYCHOMODE_RUN ?? 'run')
const log = join(run, 'client.log'), files = join(run, 'psychomode/memory'), saved = join(run, 'checkpoints/memory/memory')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0

async function script(code) {
  const { url, token } = JSON.parse(readFileSync(join(run, 'psychomode/agent.json'), 'utf8'))
  const response = await fetch(url, {
    method: 'POST', headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'run', arguments: { name: 'memory test', code: `// @background\n${code}`, wait: 30 } } }),
  })
  const out = (await response.json()).result.content[0].text
  if (!/: done after/.test(out)) throw new Error(out)
  return JSON.parse(out.match(/^result: (.*)$/m)?.[1] ?? 'null')
}
async function check(name, fn) {
  const got = await fn().catch((e) => e.message)
  if (got !== true) bad++
  console.log(got === true ? `ok   ${name}` : `FAIL ${name}: ${JSON.stringify(got)}`)
}
/** Enters the world again with what `change` made of the files, and gives what the chat said of it. */
async function again(change) {
  await change(saved)
  const from = statSync(log).size
  execFileSync(process.execPath, [join(root, 'dev/game.mjs'), 'load', 'memory'], { windowsHide: true })
  await wait(4000)
  return readFileSync(log).subarray(from).toString().split(/\r?\n/).filter((l) => l.includes('[CHAT]') && l.includes('Psychomode'))
}
const own = (dir) => readdirSync(dir).find((f) => /^world_psychotest_\w+\.\w{8}\.json$/.test(f))
const areas = () => script("memory.get('areas', 'none')")
const KEEP = [{ name: 'friend', use: 'keep out', dimension: 'overworld', from: { x: 1, y: 1, z: 1 }, to: { x: 2, y: 2, z: 2 } }]

// On the death screen a checkpoint never says that it is loaded.
if (!await script('player.state().health > 0')) throw new Error('the character is dead: run this before dev/wake.mjs')
for (const f of readdirSync(files)) if (/\.00000000\.json$|\.broken-/.test(f)) rmSync(join(files, f))
const before = await script("memory.get('areas') ?? null")
await script(`memory.set('areas', ${JSON.stringify(KEEP)})`)
await wait(2500)
await check('it is in a file that has the world in its name, and not its seed', async () => {
  const text = readFileSync(join(files, own(files)), 'utf8')
  return text.includes('friend') && !/\b4242\b/.test(text) || text.slice(0, 300)
})
execFileSync(process.execPath, [join(root, 'dev/game.mjs'), 'save', 'memory'], { windowsHide: true })
const mine = own(saved), good = readFileSync(join(saved, mine))

await check('in the world again, all is there and nothing is said', async () => {
  const said = await again(() => {}), now = await areas()
  return !said.length && now[0]?.name === 'friend' || [said, now]
})
await check('a file from before, by the name alone, goes on', async () => {
  const said = await again((dir) => renameSync(join(dir, own(dir)), join(dir, own(dir).replace(/\.\w{8}\.json$/, '.json')))), now = await areas()
  return !said.length && now[0]?.name === 'friend' && !!own(files) || [said, now, readdirSync(files)]
})
const reset = (dir) => { for (const f of readdirSync(dir)) rmSync(join(dir, f)); writeFileSync(join(dir, mine), good) }
await check('a damaged file is set aside, and the player is told', async () => {
  const said = await again((dir) => { reset(dir); writeFileSync(join(dir, own(dir)), good.subarray(0, good.length / 2)) }), now = await areas()
  const aside = readdirSync(files).find((f) => f.includes('.broken-'))
  return said.length === 1 && /keep out of/.test(said[0]) && said[0].includes(aside) && now === 'none' || [said, now, readdirSync(files)]
})
await check('another world under this name has none of it, and the player is told', async () => {
  const said = await again((dir) => { reset(dir); renameSync(join(dir, own(dir)), join(dir, own(dir).replace(/\.\w{8}\.json$/, '.00000000.json'))) }), now = await areas()
  return said.length === 1 && /another world/.test(said[0]) && now === 'none' || [said, now, readdirSync(files)]
})
await check('closing the game at once loses nothing', async () => {
  await again(reset)
  const file = join(files, mine)
  await script(`memory.set('areas', ${JSON.stringify(before ?? undefined) ?? 'undefined'}); memory.set('at the end', 'here'); player.command('dev quit'); 1`).catch(() => {})
  for (let i = 0; i < 60 && !readFileSync(file, 'utf8').includes('at the end'); i++) await wait(500)
  const text = readFileSync(file, 'utf8')
  return text.includes('at the end') && !text.includes('friend') && !existsSync(`${file}.part`) || text.slice(0, 300)
})
rmSync(join(run, 'checkpoints/memory'), { recursive: true, force: true })
console.log(bad ? `${bad} FAILED` : 'ALL OK')
process.exit(bad ? 1 : 0)
