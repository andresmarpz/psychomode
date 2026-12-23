#!/usr/bin/env node
// Events that wake an agent, from the test game that is up through a private OpenCode (dev/opencode.mjs) to a session
// that it starts. The model is a stand-in, so it costs nothing. Ends with ALL OK.
//
//   node dev/wake.mjs
import { spawn } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { start } from './opencode.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const proxy = join(resolve(root, process.env.PSYCHOMODE_RUN ?? 'run'), 'psychomode', 'psychomode-mcp.exe')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0
async function check(name, fn) {
  const got = await fn().catch((e) => e.message)
  if (got !== true) bad++
  console.log(got === true ? `ok   ${name}` : `FAIL ${name}: ${JSON.stringify(got)}`)
}

// Another agent, to change the settings of the test game with.
const child = spawn(proxy, [], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true }), answers = new Map()
createInterface({ input: child.stdout }).on('line', (l) => { const a = JSON.parse(l); answers.get(a.id)?.(a.result) })
let id = 0
const tool = (name, args) => new Promise((done) => { answers.set(++id, done); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }) + '\n') })
async function setting(on) {
  const { structuredContent: r } = await tool('run', { name: 'setting', wait: 10, code: `// @internals\n// @background\nconst c = java.type('dev.psychomode.Config').get()\nc.wake = ${on}\nc.wake` })
  if (r?.result !== on) throw new Error(`the setting is ${JSON.stringify(r)}`)
}

const oc = await start(join(tmpdir(), 'opencode', `wake-${process.pid}`), { psychomode: { type: 'local', command: [proxy] } }, ['one', 'two'])
const woken = () => oc.asked.filter((q) => q.user.startsWith('WOKEN') && q.answer === undefined)
/** Starts a script that fails after a while, as an agent that does not wait or one that does. */
const fail = (text, wait, folder) => oc.code(`return await tools.psychomode.run({ name: 'faller', wait: ${wait}, code: ${JSON.stringify(`// @background\nawait tick(20)\nthrow new Error('${text}')`)} })`, folder)
const until = async (test, seconds) => { for (let i = 0; i < seconds * 10 && !test(); i++) await sleep(100); return test() }

try {
  await check('an agent can make an automation of it, in two projects', async () => {
    for (const f of ['one', 'two']) {
      const a = await oc.code(`return await tools.automation.create({ name: 'Wake ${f}', trigger: { type: 'event', server: 'psychomode', event: 'attention' }, action: { type: 'prompt', prompt: ${JSON.stringify(`WOKEN in ${f}\nCODE\nreturn await tools.psychomode.status({ script: 'faller' })\nEND`)}, to: { subagent: 'general' } } })`, f)
      if (a.status !== 'active') return a
    }
    await sleep(3000)
    return true
  })
  await check('turned off, nothing wakes', async () => {
    await setting(false)
    await fail('while it is off', 0)
    await sleep(9000)
    return woken().length === 0 || woken()
  })
  await setting(true)
  await check('what happened while it was off stays there', async () => { await sleep(6000); return woken().length === 0 || woken() })
  await check('a script that fails when nobody waits starts one agent', async () => {
    await fail('no way there', 0)
    if (!await until(() => woken().length, 20)) return 'nothing came'
    await sleep(8000)
    const all = woken(), m = all[0].user.match(/```json\n(.*)\n```/s), event = m && JSON.parse(m[1])
    const e = event?.data.events
    return all.length === 1 && e.length === 1 && e[0].kind === 'failed' && e[0].script === 'Faller' && e[0].text.includes('no way there') && event.data.description === 'failed: Faller' || all
  })
  await check('and its tools reach the game', async () => {
    const a = oc.asked.find((q) => q.user.startsWith('WOKEN') && q.answer !== undefined)
    const r = a && JSON.parse(a.answer)
    return r?.scripts?.[0]?.state === 'failed' && r.scripts[0].error.message === 'no way there' || a || 'it called nothing'
  })
  await check('the same failure again wakes nobody', async () => {
    const before = woken().length
    await fail('no way there', 0)
    await sleep(9000)
    return woken().length === before || woken().slice(before)
  })
  await check('nor does one that the agent waited for', async () => {
    const before = woken().length, r = await fail('told at once', 10)
    await sleep(9000)
    return r.state === 'failed' && woken().length === before || [r, woken().slice(before)]
  })
} finally {
  await setting(false).catch(() => {})
  await oc.stop()
  child.stdin.end()
}
console.log(bad ? `${bad} FAILED` : 'ALL OK')
process.exit(bad ? 1 : 0)
