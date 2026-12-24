// The lock of `marrow up`, without any game: node --test dev/marrow.test.mjs
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { deflateRawSync } from 'node:zlib'
import { HIDES, stageMod, unhidden } from './marrow.mjs'

/** A jar with these files, deflated as `jar` does; checksums are left out, as nothing reads them. */
function jar(files) {
  const bodies = [], list = []
  let at = 0
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(text)), n = Buffer.from(name), local = Buffer.alloc(30), entry = Buffer.alloc(46)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(8, 8)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt16LE(n.length, 26)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(8, 10)
    entry.writeUInt32LE(data.length, 20)
    entry.writeUInt16LE(n.length, 28)
    entry.writeUInt32LE(at, 42)
    bodies.push(local, n, data)
    list.push(entry, n)
    at += 30 + n.length + data.length
  }
  const end = Buffer.alloc(22), central = Buffer.concat(list)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(central.length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...bodies, central, end])
}

const dir = mkdtempSync(join(tmpdir(), 'marrow-lock-'))
test.after(() => rmSync(dir, { recursive: true, force: true }))
const why = (files) => {
  const file = join(dir, 'host.jar')
  writeFileSync(file, jar(files))
  return unhidden(file)
}

const [agent, adapter] = Object.keys(HIDES), good = Object.fromEntries(Object.entries(HIDES).map(([n, words]) => [`${n}.class`, words.join(' ')]))

test('a jar with the patch and the check starts', () => {
  assert.equal(why(good), null)
})

test('the patch may lie in a class within the agent', () => {
  assert.equal(why({ ...good, [`${agent}.class`]: 'x', [`${agent}$Transformer.class`]: HIDES[agent].join(' ') }), null)
})

test('a jar that only knows GLFW does not start', () => {
  assert.match(why({ [`${agent}.class`]: 'org/lwjgl/glfw/GLFW', [`${adapter}.class`]: 'x' }), /nothing in it hides/)
})

for (const [name, words] of Object.entries(HIDES)) for (const word of words) test(`without ${word} in ${name} it does not start`, () => {
  assert.match(why({ ...good, [`${name}.class`]: words.filter((w) => w !== word).join(' ') }), new RegExp(`does not name ${word}`))
})

test('a host without the adapter for the game does not start', () => {
  assert.match(why({ [`${agent}.class`]: good[`${agent}.class`] }), /Mc264Adapter/)
})

const built = join(dirname(fileURLToPath(import.meta.url)), '..', 'run', 'marrow', 'out', 'marrow-agent-core.jar')
test('the host jar as built here hides its window', { skip: !existsSync(built) && 'nothing is built' }, () => {
  assert.equal(unhidden(built), null)
})

test('the mod is built in a workspace with their packages and ours, and nothing stale', () => {
  const root = join(dir, 'repo'), src = join(dir, 'src'), ws = join(dir, 'ws')
  const put = (file, text) => {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
  put(join(src, 'workspace.blood'), 'Workspace { members: [ "packages/sdk", "examples/vitals", "packages/core/math" ] }')
  put(join(src, 'packages', 'sdk', 'package.blood'), 'theirs')
  put(join(root, 'marrow', 'packages', 'pm_act', 'package.blood'), 'ours')
  put(join(root, 'marrow', 'psychomode', 'marrow.blood'), 'mod')
  put(join(ws, 'psychomode', 'gone.blood'), 'stale')
  stageMod(root, src, ws)
  assert.equal(readFileSync(join(ws, 'packages', 'sdk', 'package.blood'), 'utf8'), 'theirs')
  assert.equal(readFileSync(join(ws, 'packages', 'pm_act', 'package.blood'), 'utf8'), 'ours')
  assert.equal(readFileSync(join(ws, 'psychomode', 'marrow.blood'), 'utf8'), 'mod')
  assert.ok(!existsSync(join(ws, 'psychomode', 'gone.blood')))
  const members = readFileSync(join(ws, 'workspace.blood'), 'utf8').match(/"[^"]+"/g)
  assert.deepEqual(members, ['"packages/sdk"', '"packages/core/math"', '"packages/pm_act"', '"psychomode"'])
})
