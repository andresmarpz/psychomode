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

const open = (keep) => start(join(tmpdir(), 'opencode', `wake-${process.pid}`), { psychomode: { type: 'local', command: [proxy] } }, ['one', 'two'], keep)
let oc = await open(false)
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
  await check('but the same later, when it does not wait, does', async () => {
    const before = woken().length
    await fail('told at once', 0)
    if (!await until(() => woken().length > before, 75)) return 'nothing came'
    return woken()[before].user.includes('told at once') || woken().slice(before)
  })
  /** What the next event has, once everything has gone quiet. The most a minute allows are three, so it may take that long. */
  const next = async (what, folder) => {
    const before = woken().length
    await what()
    if (!await until(() => woken().length > before, 75)) return 'nothing came'
    await sleep(6000)
    const m = woken().slice(before).map((q) => JSON.parse(q.user.match(/```json\n(.*)\n```/s)[1]).data.events)
    return m.length === 1 ? m[0] : m
  }
  const begin = (name, code) => oc.code(`return await tools.psychomode.run({ name: '${name}', wait: 0, code: ${JSON.stringify(code)} })`)
  const set = async (code) => { const { structuredContent: r } = await tool('run', { name: 'setting', wait: 10, code: `// @internals\n// @background\n${code}\ntrue` }); if (r?.result !== true) throw new Error(JSON.stringify(r)) }
  await check('a question nobody hears does, and its answer goes on', async () => {
    const e = await next(() => begin('asker', "// @background\nawait tick(20)\nawait agent.ask('Which way?', { seconds: 100, otherwise: 'none', data: { n: 1 } })"))
    const id = e[0]?.text?.match(/^question (\d+), open for 100 s: Which way\? \{"n":1\}$/)?.[1]
    if (e.length !== 1 || e[0].kind !== 'question' || !id) return e
    const r = await oc.code(`return await tools.psychomode.answer({ question: ${id}, answer: 'left', wait: 5 })`)
    return r.state === 'done' && r.result === 'left' || r
  })
  await check('a question that was answered in time by itself does not', async () => {
    const before = woken().length
    await begin('asker', "// @background\nawait tick(20)\nawait agent.ask('And now?', { seconds: 1, otherwise: 'none' })")
    await sleep(9000)
    return woken().length === before || woken().slice(before)
  })
  await check('so does a script that gets nowhere, once, and one with no progress to tell does not', async () => {
    await set("java.type('dev.psychomode.agent.Progress').stuck = 6000")
    const e = await next(async () => { await begin('waiter', '// @background\nawait forever()'); await begin('worker', "// @background\nui.status('0 of 9', 0)\nfor (let i = 0; ; i++) { ui.status('looking ' + i, 0); await tick(10) }") })
    await sleep(15000)
    return e.length === 1 && e[0].kind === 'stuck' && e[0].script === 'Worker' && /^no progress for \d+ s, at 0 %: looking/.test(e[0].text) || e
  })
  await tool('stop', {})
  await check('and the end of a long job, with what it gave', async () => {
    await set("java.type('dev.psychomode.agent.Wake').worth = 1500")
    const e = await next(() => begin('builder', '// @background\nawait tick(60);\n({ placed: 24 })'))
    return e.length === 1 && e[0].kind === 'finished' && /^after \d+ s: \{"placed":24\}$/.test(e[0].text) || e
  })
  await check('and a death, together with what it did to the script', async () => {
    const e = await next(() => begin('walker', "await tick(20)\nplayer.command('kill @s')\nawait tick(5)\nawait player.goTo({ x: 300, y: 100, z: 300 })"))
    return e[0]?.kind === 'death' && e[0].script === 'Walker' && /^the character died at -?\d+ -?\d+ -?\d+$/.test(e[0].text) || e
  })
  await check('what happened while OpenCode was closed comes when it is open again', async () => {
    await oc.stop()
    await tool('run', { name: 'faller', wait: 0, code: "// @background\nawait tick(20)\nthrow new Error('while nobody looked')" })
    await sleep(8000)
    oc = await open(true)
    await until(() => woken().length, 120)
    await sleep(6000)
    return woken().length === 1 && woken()[0].user.includes('while nobody looked') || woken()
  })
} finally {
  await setting(false).catch(() => {})
  await oc.stop()
  child.stdin.end()
}
console.log(bad ? `${bad} FAILED` : 'ALL OK')
process.exit(bad ? 1 : 0)
