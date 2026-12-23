#!/usr/bin/env node
// Plays an AI agent against the test game that is up: through psychomode-mcp.exe, and with what it gives and nothing else.
//
//   node dev/agent.mjs        after `node dev/game.mjs test asks`, which saves the helpers it uses; ends with ALL OK
import { spawn } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const child = spawn(join(resolve(root, process.env.PSYCHOMODE_RUN ?? 'run'), 'psychomode', 'psychomode-mcp.exe'), [], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true })
const answers = new Map()
createInterface({ input: child.stdout }).on('line', (l) => { const a = JSON.parse(l); answers.get(a.id)?.(a) })
let id = 0, bad = 0
const ask = (method, params) => new Promise((done, reject) => {
  answers.set(++id, done)
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  setTimeout(() => reject(new Error(`no answer to ${method}`)), 90_000).unref()
})
/** `agent` is the session that OpenCode would name. */
const tool = async (name, args = {}, agent = 'ses_one') => { const { result } = await ask('tools/call', { name, arguments: args, _meta: { 'ai.opencode/sessionID': agent } }); return { text: result.content[0].text, error: !!result.isError } }
/** Asks for the status of a script until there is an open question, as an agent would. */
async function question(script) {
  for (let i = 0; i < 100; i++) {
    const { text } = await tool('status', { script }), m = text.match(/^open question (\d+), for (\d+) s more: (.*)$/m)
    if (m) return { id: +m[1], left: +m[2], text: m[3] }
    if (!/: (running|waiting|paused) /.test(text)) throw new Error(`it ended: ${text}`)
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('it never asked')
}
async function check(name, fn) {
  const got = await fn().catch((e) => e.message)
  if (got !== true) bad++
  console.log(got === true ? `ok   ${name}` : `FAIL ${name}: ${JSON.stringify(got)}`)
}
const walks = (seconds) => `import { arena } from './test/check.ts'
await arena()
const to = await agent.ask('Nothing more here. Where to?', { data: player.state().block, seconds: ${seconds}, otherwise: { x: 196, y: 101, z: 198 } })
await player.goTo(to)
player.state().block`

try {
  await check('the tool is there', async () => (await ask('tools/list')).result.tools.some((t) => t.name === 'answer'))
  let first
  await check('a script asks where to go on, and goes there', async () => {
    await tool('run', { name: 'asker', code: walks(60), wait: 0 })
    first = await question('asker')
    if (!/^Nothing more here\. Where to\? \{"x":200,"y":101,"z":200\}$/.test(first.text) || first.left > 60 || first.left < 40) return first
    const { text } = await tool('answer', { question: first.id, answer: { x: 205, y: 101, z: 203 }, wait: 30 })
    return /^result: \{"x":205,"y":101,"z":203\}$/m.test(text) || text
  })
  await check('a second answer is refused, and says why', async () => { const a = await tool('answer', { question: first.id, answer: 1 }); return a.error && a.text.includes('it was answered') || a })
  await check('run comes back as soon as there is a question', async () => {
    const at = Date.now(), { text } = await tool('run', { name: 'asker', code: walks(5), wait: 60 }), took = Date.now() - at
    return /^open question \d+, for [2-5] s more/m.test(text) && text.split('Nothing more here').length === 2 && took < 15_000 || [took, text]
  })
  await check('with nobody there it takes otherwise in time', async () => {
    for (let i = 0; i < 60; i++) {
      const { text } = await tool('status', { script: 'asker', wait: 30 })
      if (!text.includes('open question')) return /^result: \{"x":196,"y":101,"z":198\}$/m.test(text) || text
      await new Promise((r) => setTimeout(r, 200))
    }
    return 'the question stays open'
  })
  await check('a late answer is refused', async () => { const a = await tool('answer', { question: first.id + 1, answer: 1 }); return a.error && a.text.includes('its time was over') || a })
  await check('so is one to a script that was stopped', async () => {
    await tool('run', { name: 'asker', code: walks(60), wait: 0 })
    const q = await question('asker')
    await tool('stop', { script: 'asker' })
    const a = await tool('answer', { question: q.id, answer: 1 })
    return a.error && /the script has ended|does not wait/.test(a.text) || a
  })
  await check('and one to no question', async () => { const a = await tool('answer', { question: 9999, answer: 1 }); return a.error && a.text.includes('there is no question') || a })
  await check('a question of a script that another one calls shows there', async () => {
    const saved = await tool('save', { name: 'test/asks-back', code: "// @description Asks, for dev/agent.mjs\nconst said = await agent.ask('Which one?', { seconds: 60, otherwise: 'none' })\n'it was ' + said" })
    if (saved.error) return saved
    await tool('run', { name: 'asker', code: "await scripts.call('test/asks-back')", wait: 0 })
    const q = await question('asker'), { text } = await tool('answer', { question: q.id, answer: 'the red one', wait: 10 })
    return /^asker: done/i.test(text) && text.includes('result: "it was the red one"') || text
  })
  // What wakes an agent.
  const timed = async (...call) => { const at = Date.now(), { text } = await tool(...call); return { text, took: Date.now() - at } }
  await check('a line in the log wakes nobody, something told does', async () => {
    const a = await timed('run', { name: 'teller', wait: 60, code: "await tick(10)\nconsole.log('just a line')\nawait tick(50)\nagent.tell('found diamonds', { n: 3 })\nawait tick(160)\nagent.tell('found gold')\nawait tick(60)\n'the end'" })
    return /^news: found diamonds \{"n":3\}$/m.test(a.text) && a.text.includes('just a line') && a.text.includes('running') && a.took > 2500 && a.took < 9000 || a
  })
  await check('the same news does not wake it again', async () => { const a = await timed('status', { script: 'teller', wait: 2 }); return !a.text.includes('diamonds') && a.took > 1900 || a })
  await check('another agent hears it too', async () => { const a = await timed('status', { script: 'teller', wait: 30 }, 'ses_two'); return a.text.includes('news: found diamonds') && a.took < 1500 || a })
  await check('it can wait for news of any script', async () => { const a = await timed('status', { wait: 60 }); return a.text.includes('news: found gold') && !a.text.includes('Saved scripts') && a.took < 12_000 || a })
  await check('and hears of the end', async () => { const a = await timed('status', { wait: 60 }); return /^Teller: done/m.test(a.text) && a.text.includes('result: "the end"') && a.took < 9000 || a })
  await check('with nothing running there is nothing to wait for', async () => { const a = await timed('status', { wait: 30 }); return !a.text.includes('Teller') && a.took < 1500 || a })
  await check('what a script tells that another one calls comes through', async () => {
    const saved = await tool('save', { name: 'test/tells', code: "// @description Tells something, for dev/agent.mjs\nagent.tell('halfway')\nawait tick(40)\n'back'" })
    if (saved.error) return saved
    const a = await timed('run', { name: 'teller', code: "await scripts.call('test/tells')", wait: 30 })
    return a.text.includes('news: test/tells: halfway') && a.took < 1900 || a
  })
  await check('it hears that the player took the controls, and gave them back', async () => {
    const a = await timed('run', { name: 'keys', wait: 30, code: "// @background\nimport { arena } from './test/check.ts'\nawait arena()\n// The keys take over only from a script that has the character.\nscripts.run('test/walk')\nawait tick(30)\nplayer.command('dev key w 6')\nawait tick(60)\nplayer.command('dev key h 1')\nawait tick(60)\nscripts.stop('test/walk')\n'over'" }), b = await timed('status', { script: 'keys', wait: 30 })
    return a.text.includes('news: the player has taken the controls') && b.text.includes('news: the player has given the controls back') && b.text.includes('running') || [a, b]
  })
  await check('and of a death', async () => {
    const a = await timed('run', { name: 'dies', wait: 40, code: "// @background\nimport { arena } from './test/check.ts'\nawait arena()\nplayer.command('kill @s')\nconst at = await next('death', 100)\nawait tick(60)\nawait arena()\n;({ at, dead: player.state().dead })" }), b = await timed('status', { script: 'dies', wait: 60 })
    const news = a.text.match(/^news: the character died at (\S+) (\S+) (\S+)$/m), { at, dead } = JSON.parse(b.text.match(/^result: (.*)$/m)?.[1] ?? '{}')
    return news && at && !dead && [at.x, at.y, at.z].every((v, i) => Math.floor(v) === +news[i + 1]) || [a, b]
  })
} finally {
  child.stdin.end()
}
console.log(bad ? `${bad} FAILED` : 'ALL OK')
process.exitCode = bad ? 1 : 0
