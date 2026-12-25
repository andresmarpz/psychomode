#!/usr/bin/env node
// Plays an AI agent against the test game that is up: through psychomode-mcp.exe, and with what it gives and nothing else.
//
//   node dev/agent.mjs        after `node dev/game.mjs test asks`, which saves the helpers it uses; ends with ALL OK
import { spawn } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'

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
const tool = async (name, args = {}, agent = 'ses_one') => { const { result } = await ask('tools/call', { name, arguments: args, _meta: { 'ai.opencode/sessionID': agent } }); return { text: result.content[0].text, error: !!result.isError, data: result.structuredContent } }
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
const to = await agent.ask('Nothing more here. Where to?', { data: player.state().at, seconds: ${seconds}, otherwise: { x: 196, y: 101, z: 198 } })
await player.goTo(to)
player.state().at`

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
    const a = await timed('run', { name: 'teller', wait: 60, code: "await tick(10)\nconsole.log('just a line')\nawait tick(50)\nagent.tell('found diamonds', { n: 3 })\nawait tick(160)\nagent.tell('found gold')\nawait tick(120)\n'the end'" })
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
  await check('what is told in a loop comes together', async () => {
    const all = [await tool('run', { name: 'chatter', wait: 60, code: "for (let i = 0; i < 50; i++) { agent.tell(`step ${i};`); await tick(5) }" })]
    while (all.at(-1).text.startsWith('Chatter: running') && all.length < 60) all.push(await tool('status', { script: 'chatter', wait: 60 }))
    const text = all.map((a) => a.text).join('\n'), calls = all.length
    return calls <= 3 && Array.from({ length: 50 }, (_, i) => text.split(`step ${i};`).length === 2).every(Boolean) || [calls, text]
  })
  await check('a question does not wait for that', async () => {
    const a = await timed('run', { name: 'chatter', wait: 60, code: "agent.tell('first')\nawait tick(20)\nagent.tell('second')\nawait tick(20)\nawait agent.ask('And now?', { seconds: 20, otherwise: 0 })" }), b = await timed('status', { script: 'chatter', wait: 60 })
    await tool('stop', { script: 'chatter' })
    return a.text.includes('news: first') && b.text.includes('news: second') && b.text.includes('open question') && b.took < 4000 || [a, b]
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
  // Results as data: what Code Mode gets, and nothing else.
  const { tools } = (await ask('tools/list')).result
  /** What is wrong with a value by a schema. Nothing may be there that the schema does not name. */
  const against = (schema, v, at = '') => {
    const type = v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v
    if (schema.type && schema.type !== type) return [`${at} is ${type}`]
    if (schema.enum && !schema.enum.includes(v)) return [`${at} is ${v}`]
    if (type === 'array' && schema.items) return v.flatMap((x, i) => against(schema.items, x, `${at}[${i}]`))
    if (type !== 'object' || !schema.properties) return []
    return [...(schema.required ?? []).filter((k) => !(k in v)).map((k) => `${at}.${k} is missing`), ...Object.entries(v).flatMap(([k, x]) => schema.properties[k] ? against(schema.properties[k], x, `${at}.${k}`) : [`${at}.${k} is not in the schema`])]
  }
  const fits = (name, data) => against(tools.find((t) => t.name === name).outputSchema, data)
  await check('a script gives its result as data', async () => {
    const { data, text } = await tool('run', { name: 'gives', code: "console.log('one')\nconsole.warn('two')\nui.status('half', 0.5)\n;({ placed: 7, rate: 1.5, none: null, at: [{ x: 1 }] })" })
    return !fits('run', data).length && data.state === 'done' && data.progress === 0.5 && data.status === 'half' && isDeepStrictEqual(data.log, [{ level: 'info', text: 'one' }, { level: 'warning', text: 'two' }])
      && isDeepStrictEqual(data.result, { placed: 7, rate: 1.5, none: null, at: [{ x: 1 }] }) && /^result: \{"placed":7/m.test(text) || [fits('run', data), data, text]
  })
  await check('one that fails says why as data, and is no error of the tool', async () => {
    const { data, error } = await tool('run', { name: 'fails', code: "// @background\nconst nothing = 1\nawait player.goTo({ x: 200, y: 101, z: 200000 })" })
    return !error && !fits('run', data).length && data.state === 'failed' && data.error.name === 'NoPath' && data.error.message.startsWith('there is no way') && data.error.line === 3 && !('result' in data) || [error, fits('run', data), data]
  })
  await check('what a script shows the player is in its log', async () => {
    const { data } = await tool('run', { name: 'shows', code: "ui.toast('Wall', 'Out of cobblestone')\nui.toast('Done')" })
    return isDeepStrictEqual(data.log.map((l) => l.text), ['Wall: Out of cobblestone', 'Done']) || data
  })
  await check('a question is data too, and so is the status', async () => {
    const { data } = await tool('run', { name: 'asks-data', code: "// @background\nawait agent.ask('Which?', { data: { of: ['a', 'b'] }, seconds: 20, otherwise: null })", wait: 20 }), [q] = data.questions
    if (fits('run', data).length || q?.text !== 'Which?' || q.data.of[1] !== 'b') return [fits('run', data), data]
    const s = (await tool('status', { script: 'asks-data' })).data, all = (await tool('status')).data, a = (await tool('answer', { question: q.id, answer: 'b', wait: 20 })).data
    return !fits('status', s).length && !fits('status', all).length && !fits('answer', a).length && s.scripts.length === 1 && s.scripts[0].questions[0].id === q.id
      && all.player.dimension === 'overworld' && all.saved.some((f) => f.usage.startsWith('gather(')) && a.result === 'b' || [s, all, a]
  })
  await check('a value that is lost in a block is told of', async () => {
    const a = await tool('run', { name: 'lost', code: 'if (ticks() >= 0) {\n  5\n}' }), b = await tool('run', { name: 'nothing', code: 'ticks()\nundefined' })
    return a.data.result === null && /inside a block/.test(a.data.note) && a.text.includes('inside a block') && !b.data.note || [a, b]
  })
  await check('what is too long is left out, and it says so', async () => {
    const a = await tool('run', { name: 'long', code: "for (let i = 0; i < 300; i++) console.log(i + 'x'.repeat(200))\n'y'.repeat(200000)" })
    return !fits('run', a.data).length && !('result' in a.data) && /200002 characters/.test(a.data.note) && a.data.skipped + a.data.log.length === 300 && a.data.log.at(-1).text.startsWith('299x') || [a.data.note, a.data.skipped, a.data.log.length]
  })
  await check('it runs a script, and again with better options, by the numbers', async () => {
    const code = "await player.goTo({ x: 190, y: 101, z: 200 })\nconst from = ticks()\nawait player.goTo({ x: 210, y: 101, z: 200 }, { sprint: args.sprint })\n;({ ticks: ticks() - from })"
    await tool('run', { name: 'set', code: "import { arena } from './test/check.ts'\nawait arena()", wait: 40 })
    let best
    for (const args of [{ sprint: false }, { sprint: true }]) {
      const { data } = await tool('run', { name: 'walks', code, args, wait: 30 })
      if (data.state !== 'done') return data
      if (!best || data.result.ticks < best.ticks) best = { ...args, ticks: data.result.ticks }
    }
    return best.sprint || best
  })
  // New orders for a script that runs.
  const code = (name, text, wait = 40) => tool('run', { name, code: text, wait })
  const until = async (script, seen) => {
    for (let i = 0; i < 300; i++) {
      const { text } = await tool('status', { script })
      if (seen.test(text) || !/: (running|waiting|paused) /.test(text)) return text
      await new Promise((r) => setTimeout(r, 100))
    }
    return 'nothing'
  }
  await check('gather gets another block while it runs, stops with the first at once, and keeps out of areas', async () => {
    const set = await code('set', "import { arena, command } from './test/check.ts'\nawait arena()\ncommand('fill 191 101 212 209 101 212 oak_log', 'fill 197 101 190 201 101 190 birch_log')\nawait until(() => world.is({ x: 201, y: 101, z: 190 }, 'birch_log') && world.is({ x: 209, y: 101, z: 212 }, 'oak_log'), 100)\nconst marked = memory.get('areas')\nmemory.set('areas', [{ name: 'garden', use: 'keep out', dimension: 'overworld', from: { x: 197, y: 100, z: 190 }, to: { x: 198, y: 104, z: 190 } }])\n;({ marked: marked ?? null })")
    if (!/^Set: done/m.test(set.text)) return set
    const left = "const left = () => { let n = 0; for (let x = 191; x <= 209; x++) if (world.is({ x, y: 101, z: 212 }, 'oak_log')) n++; return n }\n"
    const number = (a) => JSON.parse(a.text.match(/^result: (.*)$/m)[1])
    await tool('run', { script: 'gather', args: { block: 'oak_log', count: 19, range: 30, builds: 'no' }, wait: 0 })
    // It works with bare hands, 3 seconds for each.
    const before = number(await code('watch', '// @background\n' + left + 'await until(() => left() <= 17, 600)\nleft()'))
    const sent = await tool('send', { script: 'gather', type: 'retarget', value: { block: 'birch_log', count: 5 }, wait: 60 })
    // Two of the five birch logs are in the area.
    const [after, oak, birch, kept] = number(await code('count', left + "[left(), inventory.count('oak_log'), inventory.count('birch_log'), [197, 198].every((x) => world.is({ x, y: 101, z: 190 }, 'birch_log'))]"))
    const { marked } = set.data.result
    await code('areas back', marked ? `memory.set('areas', ${JSON.stringify(marked)})` : "memory.set('areas')")
    return /^Gather: done/m.test(sent.text) && /^result: 3$/m.test(sent.text) && birch === 3 && kept && before - after <= 1 && oak === 19 - after || [before, after, oak, birch, kept, sent]
  })
  await check('a wall that changes has no holes, and leaves nothing else', async () => {
    const set = await code('set', "import { arena } from './test/check.ts'\nawait arena({ cobblestone: 128, dirt: 64 })\nawait player.look({ x: 200.5, y: 101, z: 203.5 })\nplayer.target()")
    if (!set.text.includes('"z":203')) return set
    await tool('run', { script: 'wall', args: { length: 6, height: 9 }, wait: 0 })
    const first = await until('wall', /(2[4-9]|3\d) of 54/), sent = await tool('send', { script: 'wall', type: 'retarget', value: { length: 9, height: 6 }, wait: 120 })
    const { text } = await code('count', "const wrong: string[] = []\nlet over = 0\nfor (let x = 185; x <= 215; x++) for (let z = 185; z <= 215; z++) for (let y = 101; y < 114; y++) {\n  const b = world.block({ x, y, z }), inside = z === 203 && x <= 200 && x > 191 && y < 107\n  if (inside ? b !== 'cobblestone' : b !== 'air' && !(b === 'cobblestone' && z === 203 && x <= 200 && x > 194 && y < 110)) wrong.push(`${b} ${x} ${y} ${z}`)\n}\nwrong")
    return /(2[4-9]|3\d) of 54/.test(first) && /^Wall: done/m.test(sent.text) && /^result: \[\]$/m.test(text) || [first, sent, text]
  })
  await check('guard takes a new range and goes on', async () => {
    await tool('run', { script: 'guard', wait: 0 })
    const a = await tool('send', { script: 'guard', type: 'retarget', value: { range: 8 } })
    return !a.error && a.text.includes('running') || a
  })
  await check('what a script can not take is refused, and says why', async () => {
    const all = [
      await tool('send', { script: 'guard', type: 'retarget', value: { rnge: 8 } }), await tool('send', { script: 'guard', type: 'retarget', value: { range: 'far' } }),
      await tool('send', { script: 'guard', type: 'retarget' }), await tool('send', { script: 'guard', type: 'dance' }),
    ]
    await tool('stop', { script: 'guard' })
    all.push(await tool('send', { script: 'guard', type: 'retarget', value: { range: 8 } }))
    const said = [/no option rnge in guard\(range/, /range must be a number, not far/, /takes new values/, /does not listen for "dance"/, /is not running/]
    return all.every((a, i) => a.error && said[i].test(a.text)) || all
  })
  await check('a script gets what was sent, and only that one', async () => {
    const listens = "on('go', (m) => console.log('got', JSON.stringify(m)))\nawait tick(100)"
    await tool('run', { name: 'one', code: '// @background\n' + listens, wait: 0 }); await tool('run', { name: 'two', code: '// @background\n' + listens, wait: 0 })
    const sent = await tool('send', { script: 'two', type: 'go', value: { to: [1, 'x', null] } })
    const one = await tool('status', { script: 'one', wait: 20 }), two = await tool('status', { script: 'two', wait: 20 })
    return !sent.error && !one.text.includes('got') && (sent.text + two.text).includes('got {"to":[1,"x",null]}') || [sent, one, two]
  })
  await check('a part of a script is changed, not sent again, and it keeps its args', async () => {
    const code = "// @background\nconst word = 'one'\nconsole.log(word, args.n)\nawait tick(args.wait)\nword + args.n"
    await tool('run', { name: 'edited', code, args: { n: 7, wait: 400 }, wait: 0 })
    const wrong = await tool('run', { name: 'edited', edit: [{ old: "const word = 'three'", new: 'x' }] })
    const still = await tool('status', { script: 'edited' })
    const typed = await tool('run', { name: 'edited', edit: [{ old: "'one'", new: 'nothing' }] })
    const got = await tool('run', { name: 'edited', edit: [{ old: "'one'", new: "'two'" }, { old: 'await tick(args.wait)\n', new: '' }] })
    const read = await tool('docs', { script: 'edited' })
    return wrong.error && /not in the code/.test(wrong.text) && still.text.includes('running') && typed.error && /not run/.test(typed.text) && got.data.result === 'two7' && read.text.includes("const word = 'two'") || [wrong, still, typed, got, read]
  })
  await check('a saved script runs with a change and stays as it was', async () => {
    await tool('save', { name: 'test/word', code: "// @description For dev/agent.mjs\n// @param word text a The word\nargs.word + '!'" })
    const got = await tool('run', { script: 'test/word', edit: [{ old: "'!'", new: "'?'" }] }), read = await tool('docs', { script: 'test/word' })
    return got.data?.result === 'a?' && read.text.includes("'!'") || [got, read]
  })
  await check('the docs name the bundled libraries, and a search finds what they export', async () => {
    const all = (await tool('docs')).text, found = (await tool('docs', { search: 'function gather' })).text
    return !all.includes('export async function gather') && all.includes('lib.ts') && /from '\.\/lib\.ts'[^]*export async function gather/.test(found) || [all.length, found.slice(0, 500)]
  })
} finally {
  child.stdin.end()
}
console.log(bad ? `${bad} FAILED` : 'ALL OK')
process.exitCode = bad ? 1 : 0
