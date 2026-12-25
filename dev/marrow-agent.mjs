// What an agent does with a game on Marrow, through the real proxy. Start a test game first (`marrow up`) and build the
// proxy (`cargo build --release` in native/mcp), then: node dev/marrow-agent.mjs [game folder]
// Every step prints what the agent got and how long it took. Ends in ALL OK, or says which step did not hold.
import { spawn } from 'node:child_process'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'

const game = resolve(process.argv[2] ?? join('run', 'marrow', 'game'))
const exe = join('native', 'mcp', 'target', 'release', process.platform === 'win32' ? 'psychomode-mcp.exe' : 'psychomode-mcp')
const proxy = spawn(resolve(exe), ['--game', game], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true })
const answers = new Map(), events = []
createInterface({ input: proxy.stdout }).on('line', (line) => {
  const said = JSON.parse(line)
  if (said.method === 'notifications/events/event') events.push(said.params)
  answers.get(said.id)?.(said)
})

let last = 0
function send(method, params) {
  const id = ++last
  proxy.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
  return id
}
const ask = (method, params) => new Promise((done) => answers.set(send(method, params), done))
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

async function call(name, args = {}) {
  const from = Date.now()
  const { result, error } = await ask('tools/call', { name, arguments: args })
  if (error) throw new Error(`${name}: ${error.message}`)
  const text = result.content.map((part) => part.text).join('\n')
  console.log(`--- ${name} ${JSON.stringify(args)}: ${Date.now() - from} ms\n${text}`)
  return { text, data: result.structuredContent, failed: result.isError === true }
}

function check(holds, what) {
  if (!holds) throw new Error(what)
  console.log(`ok: ${what}`)
}

try {
  await ask('initialize', { protocolVersion: '2025-06-18' })

  // The game looks for the proxy's folder every 5 seconds, and only then writes its life sign.
  let status
  for (let i = 0; i < 20 && (!status || status.failed); i++) {
    if (status) await sleep(1000)
    status = await call('status')
  }
  check(!status.failed, 'the game answers (agents are on in a test game)')

  const one = await call('run', { code: "log('working'); return 6 * 7" })
  check(!one.failed && one.text.includes('working') && one.text.includes('42'), 'a run gives its log and its result')

  const asking = await call('run', {
    code: "const way = await agent.ask('which way?', { seconds: 120, otherwise: 'none' }); return `went ${way}`",
  })
  const question = asking.data?.questions?.[0]
  check(question?.text === 'which way?', 'a run ends its wait when the script asks, with the question')

  const answered = await call('answer', { question: question.id, answer: 'north', wait: 10 })
  check(answered.text.includes('went north'), 'the answer reaches the script and its result comes back')

  const stream = send('events/stream', {
    name: 'attention',
    arguments: {},
    cursor: null,
    _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' },
  })
  await sleep(1500)
  await call('run', { code: "await sleep(3); throw new Error('the bridge is gone')", wait: 0 })
  const from = Date.now()
  while (!events.length && Date.now() - from < 30000) await sleep(100)
  console.log(`--- event after ${Date.now() - from} ms\n${JSON.stringify(events[0]?.data)}`)
  check(events[0]?.data?.events?.[0]?.kind === 'failed', 'a script that fails while the agent does not wait wakes it')
  proxy.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: stream } })}\n`)

  await call('run', { code: 'await sleep(60)', wait: 0 })
  await call('stop')
  const after = await call('status')
  check(!after.data?.scripts?.some((script) => script.state === 'running'), 'stop ends what runs')
  console.log('ALL OK')
} catch (error) {
  console.log(`FAILED: ${error.message}`)
  process.exitCode = 1
} finally {
  proxy.kill()
}
