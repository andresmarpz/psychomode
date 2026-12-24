// The lock of `marrow up`, without any game: node --test dev/marrow.test.mjs
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { deflateRawSync } from 'node:zlib'
import { SDL_CLASS, unhidden } from './marrow.mjs'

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

const transform = `${SDL_CLASS}.class`, agent = 'com/marrow/hostcore/HostCoreAgent.class'
const hides = 'org/lwjgl/sdl/SDLVideo SDL_ShowWindow'

test('a jar with a transform that is used starts', () => {
  assert.equal(why({ [transform]: hides, [agent]: `new ${SDL_CLASS}` }), null)
})

test('a jar without the transform does not', () => {
  assert.match(why({ [agent]: 'org/lwjgl/glfw/GLFW' }), /nothing in it hides/)
})

test('a transform that does not name what shows the window does not count', () => {
  assert.match(why({ [transform]: 'org/lwjgl/sdl/SDLVideo', [agent]: SDL_CLASS }), /does not name SDL_ShowWindow/)
})

test('a transform that nothing uses does not count', () => {
  assert.match(why({ [transform]: hides, [`${SDL_CLASS}$Hook.class`]: SDL_CLASS, [agent]: 'x' }), /nothing in .* uses/)
})

const built = join(dirname(fileURLToPath(import.meta.url)), '..', 'run', 'marrow', 'out', 'marrow-agent-core.jar')
// Until our patch for SDL is in marrow/patches, the host that is built here has to be refused.
test('the host jar as built here is judged by what is in it', { skip: !existsSync(built) && 'nothing is built' }, () => {
  const said = unhidden(built)
  console.log(said ?? 'it hides its window')
  if (!existsSync(join(dirname(built), '..', 'src', 'host', 'src', 'main', 'java', `${SDL_CLASS}.java`))) assert.match(said, /nothing in it hides/)
})
