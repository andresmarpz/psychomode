#!/usr/bin/env node
// What moves the character fails for two seconds while a script walks: nothing may go on, least of all the legs.
//
//   node dev/broken.mjs       after `node dev/game.mjs test asks`, which saves the helpers it uses; ends with ALL OK.
//                             Once for each game, as the log has it only once for each world
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const run = resolve(dirname(fileURLToPath(import.meta.url)), '..', process.env.PSYCHOMODE_RUN ?? 'run')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0

async function tool(name, args = {}) {
  const { url, token } = JSON.parse(readFileSync(join(run, 'psychomode/agent.json'), 'utf8'))
  const response = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })
  return (await response.json()).result.content[0].text
}
function check(name, good, got) {
  if (!good) bad++
  console.log(good ? `ok   ${name}` : `FAIL ${name}: ${JSON.stringify(got)}`)
}
/** Without a script, as none lives while it fails. */
const at = async () => { const s = await tool('status'), m = s.match(/ at (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/); if (!m) throw new Error(s); return m.slice(1).map(Number) }
const far = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2])
const log = () => readFileSync(join(run, 'client.log'), 'utf8').split('moving the character went wrong').length - 1

const before = log()
await tool('run', { name: 'walker', wait: 0, code: `// @internals
import { arena } from './test/check.ts'
await arena()
player.command('tp @s 188.5 101 200.5 -90 0')
await tick(20)
const way = player.goTo({ x: 212, y: 101, z: 200 })
await tick(15)
psychomodeDev.breakBody(40)
await way
'it went on'` })
let status = ''
for (let i = 0; i < 100 && log() === before; i++) await wait(50)
await wait(400)
const first = await at()
status = await tool('status', { script: 'walker' })
await wait(900)
const second = await at()
check('it was on its way', first[0] > 189 && first[0] < 208, first)
check('the script is stopped', /: stopped/.test(status), status)
check('and the character stands still while it still fails', far(first, second) < 0.3, [first, second])
await wait(1200)
const after = await tool('run', { name: 'after', wait: 20, code: `// @internals
// @background
const mc = java.type('net.minecraft.client.Minecraft').getInstance(), KeyMapping = java.type('net.minecraft.client.KeyMapping')
const toast = mc.gui.toastManager().getToast(java.type('net.minecraft.client.gui.components.toasts.SystemToast'), java.get(java.type('dev.psychomode.Psychomode'), 'TOAST'))
const down = [mc.options.keyUp, mc.options.keyDown, mc.options.keyLeft, mc.options.keyRight, mc.options.keyJump, mc.options.keySprint].filter((k: any) => k.isDown()).length
const from = player.pos(), key = java.get(mc.options.keyUp, 'key')
KeyMapping.set(key, true)
await tick(15)
KeyMapping.set(key, false)
await tick(5)
const to = player.pos()
await player.goTo({ x: 200, y: 101, z: 200 })
const { x, z } = player.pos()
JSON.stringify({ told: toast !== null, down, walked: Math.hypot(to.x - from.x, to.z - from.z), there: Math.hypot(x - 200.5, z - 200.5) < 1.5 })` })
const got = JSON.parse(JSON.parse(after.match(/^result: (.*)$/m)?.[1] ?? '"{}"'))
check('the player is told', got.told === true, after)
check('no key is down', got.down === 0, after)
check('the player walks with their own key', got.walked > 1, after)
check('and the next script plays as before', got.there === true, after)
check('it is logged once', log() === before + 1, log() - before)
console.log(bad ? `${bad} FAILED` : 'ALL OK')
process.exit(bad ? 1 : 0)
