import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from './game.ts'

const SCRIPT = '../../../../test/scripts/picking.ts'
function ground(drops: [number, string, number][]) {
  const g = new Game()
  g.fill({ x: -5, y: 0, z: -5 }, { x: 20, y: 0, z: 10 }, 'dirt')
  drops.forEach(([x, id, count], i) => g.drops.push({ x, y: 1, z: 0, id: 9000 + i, item: { id, count } }))
  return g
}

for (const late of [false, true]) test(`what was picked up is counted when it is over, ${late ? 'also a tick late' : 'at once'}`, async () => {
  for (const x of [1, 3, 8]) {
    const g = ground([[x, 'furnace', 1]])
    g.countsLate = late
    await g.run(SCRIPT, { items: 'furnace', count: 'furnace' })
    assert.equal(g.result, 1, `${x} away`)
  }
  const g = ground([[2, 'dirt', 5], [6, 'dirt', 7], [6, 'stone', 3]])
  g.countsLate = late
  await g.run(SCRIPT, { items: 'dirt', count: 'dirt' })
  assert.equal(g.result, 12)
})

test('something else than the item is no reason to wait for ever', async () => {
  const g = ground([])
  const began = g.time
  await g.run(SCRIPT, { items: 'furnace', count: 'furnace' })
  assert.ok(g.time - began < 20)
})