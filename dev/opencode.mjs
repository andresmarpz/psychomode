// A private OpenCode for tests: its own folders, settings and port, and a stand-in for the model, which costs nothing.
// It never touches the OpenCode of whoever sits at the computer. OPENCODE_CLI names the program.
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createServer as listen } from 'node:net'
import { join } from 'node:path'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function program() {
  if (process.env.OPENCODE_CLI) return process.env.OPENCODE_CLI
  const dir = join(process.env.APPDATA ?? '', 'rune-opencode.stable', 'cli')
  const found = (existsSync(dir) ? readdirSync(dir) : []).map((v) => join(dir, v, 'opencode-cli.exe')).filter(existsSync)
  if (!found.length) throw new Error('OPENCODE_CLI has to name the OpenCode program')
  return found.at(-1)
}

const freePort = () => new Promise((done) => { const s = listen().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })

/** Says what a script of the test tells it to. `asked` has the last message of the user in each request. */
async function standIn() {
  const asked = []
  const server = createServer((q, a) => {
    let body = ''
    q.on('data', (d) => (body += d)).on('end', () => {
      if (!q.url.endsWith('/chat/completions')) return a.writeHead(404).end()
      const { messages, tools = [] } = JSON.parse(body)
      const flat = (m) => (typeof m?.content === 'string' ? m.content : (m?.content ?? []).map((c) => c.text ?? '').join('\n'))
      const last = messages.at(-1), user = flat(messages.filter((m) => m.role === 'user').at(-1))
      asked.push({ user, answer: last.role === 'tool' ? flat(last) : undefined, tools: tools.map((t) => t.function.name) })
      // What stands between CODE and END is run in Code Mode; after that it is done.
      const code = last.role !== 'tool' && user.match(/CODE\n([\s\S]*?)\nEND/)?.[1]
      const say = (delta, finish_reason = null) => a.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: 'one', choices: [{ index: 0, delta, finish_reason }] })}\n\n`)
      a.writeHead(200, { 'content-type': 'text/event-stream' })
      if (code && tools.some((t) => t.function.name === 'execute')) {
        say({ role: 'assistant', tool_calls: [{ index: 0, id: `call_${asked.length}`, type: 'function', function: { name: 'execute', arguments: JSON.stringify({ code }) } }] })
        say({}, 'tool_calls')
      } else {
        say({ role: 'assistant', content: 'done' })
        say({}, 'stop')
      }
      a.end('data: [DONE]\n\n')
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  return { asked, url: `http://127.0.0.1:${server.address().port}/v1`, close: () => { server.closeAllConnections(); server.close() } }
}

/** @param at an empty folder for it; `mcp` its MCP servers; `folders` the names of the projects it has; `keep`: it goes on with what is there */
export async function start(at, mcp, folders = ['one'], keep = false) {
  if (!keep) rmSync(at, { recursive: true, force: true })
  const model = await standIn(), port = await freePort()
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/OPENCODE|RUNE|XDG|CLAUDE|ANTHROPIC|OPENAI|_KEY$|TOKEN/i.test(k)))
  for (const k of ['CONFIG', 'DATA', 'STATE', 'CACHE']) mkdirSync((env[`XDG_${k}_HOME`] = join(at, k.toLowerCase())), { recursive: true })
  env.OPENCODE_CONFIG_DIR = join(at, 'config', 'opencode')
  env.OPENCODE_PASSWORD = randomUUID()
  env.HOME = env.USERPROFILE = join(at, 'home')
  mkdirSync(env.HOME, { recursive: true })
  for (const f of folders) {
    mkdirSync(join(at, f), { recursive: true })
    writeFileSync(join(at, f, 'opencode.json'), JSON.stringify({
      $schema: 'https://opencode.ai/config.json', model: 'fake/one', mcp: { servers: mcp },
      providers: { fake: { name: 'Fake', package: '@opencode/ai/providers/openai-compatible', settings: { baseURL: model.url, apiKey: 'none' }, models: { one: { name: 'One' } } } },
      permissions: [{ action: '*', resource: '*', effect: 'allow' }],
    }, null, 2))
  }
  const log = []
  const server = spawn(program(), ['serve', '--hostname', '127.0.0.1', '--port', String(port), '--print-logs'], { cwd: join(at, folders[0]), env, windowsHide: true })
  for (const s of [server.stdout, server.stderr]) s.on('data', (d) => log.push(String(d)))
  const url = `http://127.0.0.1:${port}`
  /** Has the model run code in a new session of a project, and gives what came out. */
  const code = async (text, folder = folders[0]) => {
    const from = model.asked.length, out = []
    const p = spawn(program(), ['run', '--server', url, '--auto', '--format', 'json', '-m', 'fake/one', `CODE\n${text}\nEND`], { cwd: join(at, folder), env, windowsHide: true })
    p.stdin.end()
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => out.push(String(d)))
    await new Promise((r) => p.on('exit', r))
    const got = model.asked.slice(from).find((q) => q.answer !== undefined && q.user.includes(text))
    if (!got) throw new Error(`it ran nothing: ${out.join('').slice(0, 1500)}`)
    try { return JSON.parse(got.answer) } catch { return got.answer }
  }
  const stop = async () => {
    server.kill()
    model.close()
    await sleep(500)
  }
  for (let i = 0; i < 150; i++) {
    if (server.exitCode !== null) throw new Error(`OpenCode ended: ${log.join('')}`)
    if (await fetch(url).then(() => true, () => false)) return { asked: model.asked, code, log, url, env, stop, pid: server.pid }
    await sleep(200)
  }
  await stop()
  throw new Error(`OpenCode does not answer: ${log.join('').slice(0, 2000)}`)
}
