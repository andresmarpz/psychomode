#!/usr/bin/env node
// Connects an AI agent to Psychomode over standard input and output. The mod itself is an MCP server; this stands in
// between, so that the agent has its tools also before the game is started and after it is restarted.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const known = JSON.parse(readFileSync(join(here, 'agent-tools.json'), 'utf8'))
const send = (id, body) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...body }) + '\n')

async function ask(request) {
  // Read every time: another start of the game may have another port.
  const { url, token } = JSON.parse(readFileSync(join(here, 'agent.json'), 'utf8'))
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(request),
  })
  if (!response.ok) throw new Error(`the game answered ${response.status}`)
  return response.json()
}

async function answer(request) {
  const { id, method, params } = request
  if (id === undefined) return
  if (method === 'initialize') {
    return send(id, { result: { ...known.initialize, protocolVersion: params?.protocolVersion ?? known.initialize.protocolVersion } })
  }
  if (method === 'ping') return send(id, { result: {} })
  if (method === 'tools/list') return send(id, { result: { tools: known.tools } })
  if (method !== 'tools/call') return send(id, { error: { code: -32601, message: `no method ${method}` } })
  try {
    const { result, error } = await ask(request)
    send(id, error ? { error } : { result })
  } catch (error) {
    // What scripts can do may also be read while the game is not running.
    if (params?.name === 'docs') return send(id, { result: { content: [{ type: 'text', text: readFileSync(join(here, 'scripts', 'api.d.ts'), 'utf8') }] } })
    const why = error.cause?.code === 'ECONNREFUSED' || error.code === 'ENOENT' ? 'Minecraft with Psychomode is not running.' : `The game can't be reached: ${error.message}`
    send(id, { result: { isError: true, content: [{ type: 'text', text: why }] } })
  }
}

createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return
  let request
  try {
    request = JSON.parse(line)
  } catch {
    return send(null, { error: { code: -32700, message: 'that is not JSON' } })
  }
  answer(request)
})
