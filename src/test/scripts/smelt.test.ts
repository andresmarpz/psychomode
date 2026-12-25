import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from './game.ts'

const SCRIPT = '../../../../test/scripts/smelting.ts'
function room(furnaces: number, own: Record<string, number>) {
  const g = new Game()
  g.fill({ x: -5, y: 0, z: -5 }, { x: 20, y: 0, z: 10 }, 'dirt')
  for (let i = 0; i < furnaces; i++) g.box(i * 2, 1, 3, 'furnace')
  for (const id in own) g.give(id, own[id])
  return g
}
const left = (g: Game) => [...g.boxes.values()].flatMap((b) => b.slots.filter((s) => s && s.id !== 'coal'))

test('smelts in several furnaces', async () => {
  const g = room(3, { sand: 40, coal: 5 })
  await g.run(SCRIPT, { item: 'sand', count: 40 })
  assert.deepEqual([g.result, g.count('glass'), g.count('sand'), left(g)], [40, 40, 0, []])
})

test('ends when more came out of a furnace than was told', async () => {
  for (const furnaces of [1, 3]) {
    const g = room(furnaces, { sand: 40, coal: 5 })
    g.short = 2
    await g.run(SCRIPT, { item: 'sand', count: 40 })
    assert.deepEqual([g.result, g.count('glass'), left(g)], [40, 40, []], `${furnaces} furnaces`)
  }
})

test('puts in again what the server did not accept', async () => {
  for (const furnaces of [1, 3]) {
    const g = room(furnaces, { sand: 40, coal: 5 })
    g.refused = 1
    await g.run(SCRIPT, { item: 'sand', count: 40 })
    assert.deepEqual([g.result, g.count('glass'), left(g)], [40, 40, []], `${furnaces} furnaces`)
  }
})

test('ends when the server accepts nothing', async () => {
  const g = room(1, { sand: 8, coal: 2 })
  g.refused = Infinity
  await g.run(SCRIPT, { item: 'sand', count: 8 })
  assert.match(g.result, /^Timeout/)
  assert.equal(g.count('sand'), 8)
})

test('says so when the fuel runs out, and takes back the rest', async () => {
  const g = room(1, { sand: 12, coal: 1 })
  await g.run(SCRIPT, { item: 'sand', count: 12 })
  assert.match(g.result, /^NoItem: nothing to burn for 4 sand/)
  assert.deepEqual([g.count('glass'), g.count('sand'), left(g)], [8, 4, []])
})

test('leaves the things of others in their furnaces', async () => {
  const g = room(2, { sand: 20, coal: 3 })
  g.boxes.get('0 1 3')!.slots[0] = { id: 'raw_iron', count: 5 }
  await g.run(SCRIPT, { item: 'sand', count: 20 })
  // Raw iron without coal stays as it is.
  assert.deepEqual([g.result, g.count('glass'), left(g)], [20, 20, [{ id: 'raw_iron', count: 5 }]])
  const all = room(1, { sand: 8, coal: 1 })
  all.boxes.get('0 1 3')!.slots[0] = { id: 'raw_iron', count: 5 }
  await all.run(SCRIPT, { item: 'sand', count: 8 })
  assert.match(all.result, /^NoItem: others use/)
  assert.ok(all.time < 200)
})

test('uses no furnace where it should keep out', async () => {
  const g = room(2, { sand: 20, coal: 3 })
  g.memory.areas = [{ name: 'friend', use: 'keep out', dimension: 'overworld', from: { x: -1, y: 0, z: 2 }, to: { x: 1, y: 3, z: 4 } }]
  await g.run(SCRIPT, { item: 'sand', count: 20 })
  assert.deepEqual([g.result, g.count('glass'), g.opened > 0], [20, 20, true])
  assert.deepEqual(g.boxes.get('0 1 3')!.slots, [null, null, null])
  assert.ok(!g.visited.has('0 1 3'))
})

test('counts only what was smelted, and leaves sand that was not asked for', async () => {
  const g = room(1, { sand: 20, glass: 3, coal: 2 })
  await g.run(SCRIPT, { item: 'sand', count: 8 })
  assert.deepEqual([g.result, g.count('glass'), g.count('sand')], [8, 11, 12])
})

test('ends when only named ones are left to cook, and leaves them', async () => {
  const g = room(1, { coal: 2 })
  g.named('raw_iron', 8)
  await g.run(SCRIPT, { item: 'raw_iron', count: 8 })
  assert.match(g.result, /^NoItem: the only raw_iron is named/)
  assert.deepEqual([g.count('raw_iron'), g.count('coal')], [8, 2])
})

test('cooks the plain ones and leaves the named ones', async () => {
  const g = room(1, { raw_iron: 3, coal: 2 })
  g.named('raw_iron', 5)
  await g.run(SCRIPT, { item: 'raw_iron', count: 8 })
  assert.deepEqual([g.result, g.count('iron_ingot'), g.count('raw_iron')], [3, 3, 5])
})

test('burns no named fuel, and says so', async () => {
  const g = room(1, { sand: 8 })
  g.named('oak_planks', 16)
  await g.run(SCRIPT, { item: 'sand', count: 8 })
  assert.match(g.result, /^NoItem: only fuel that is to be kept .*sand/)
  assert.deepEqual([g.count('sand'), g.count('oak_planks')], [8, 16])
})
