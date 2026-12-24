import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from './game.ts'

const OPTIONS = { block: '*_log', item: '', count: 64, range: 48, dig: false, builds: 'ask' }
const area = (use: string, from: number[], to: number[]) => ({ name: use, use, dimension: 'overworld', from: { x: from[0], y: from[1], z: from[2] }, to: { x: to[0], y: to[1], z: to[2] } })
/** A hut of logs and planks beside the player, and two trees further away. */
function land() {
  const g = new Game()
  g.fill({ x: -10, y: 0, z: -10 }, { x: 50, y: 0, z: 20 }, 'dirt')
  for (const [x, z] of [[3, 3], [7, 3], [3, 7], [7, 7]]) g.fill({ x, y: 1, z }, { x, y: 3, z }, 'oak_log')
  g.fill({ x: 3, y: 4, z: 3 }, { x: 7, y: 4, z: 7 }, 'oak_planks')
  for (const x of [25, 30]) g.fill({ x, y: 1, z: 5 }, { x, y: 4, z: 5 }, 'oak_log')
  g.give('iron_axe', 1)
  return g
}
const logs = (g: Game, from: number, to: number) => { let n = 0; for (let x = from; x <= to; x++) for (let y = 1; y < 5; y++) for (let z = 0; z < 10; z++) if (g.at({ x, y, z }) === 'oak_log') n++; return n }

test('takes the trees and asks before it takes a hut', async () => {
  const g = land()
  g.answer = 1
  await g.run('gather.ts', OPTIONS)
  assert.deepEqual([logs(g, 0, 10), logs(g, 20, 40), g.count('oak_log'), g.asked.length], [12, 0, 8, 1])
  assert.match(g.asked[0], /12 blocks/)
})

test('does not ask while there are trees enough', async () => {
  const g = land()
  await g.run('gather.ts', { ...OPTIONS, count: 5 })
  assert.deepEqual([logs(g, 0, 10), g.asked.length], [12, 0])
  assert.ok(g.count('oak_log') >= 5)
})

test('takes the hut when the player says so, and never with "no"', async () => {
  const yes = land(), no = land()
  await yes.run('gather.ts', OPTIONS)
  assert.deepEqual([logs(yes, 0, 40), yes.asked.length, yes.count('oak_log')], [0, 1, 20])
  await no.run('gather.ts', { ...OPTIONS, builds: 'no' })
  assert.deepEqual([logs(no, 0, 10), no.asked.length, no.count('oak_log')], [12, 0, 8])
})

test('areas decide where there are some', async () => {
  const g = land()
  g.memory.areas = [area('gather', [2, 0, 2], [8, 9, 8]), area('keep out', [7, 0, 7], [7, 9, 7]), area('build', [24, 0, 0], [26, 9, 9])]
  await g.run('gather.ts', { ...OPTIONS, builds: 'yes' })
  // The hut is there to be taken but for one post, and the first tree belongs to a build.
  assert.deepEqual([logs(g, 0, 10), logs(g, 24, 26), logs(g, 30, 30), g.asked.length], [3, 4, 0, 0])
})

test('finds trees behind a big build', async () => {
  const g = land()
  g.fill({ x: -8, y: 1, z: 12 }, { x: 10, y: 6, z: 12 }, 'oak_log')
  g.fill({ x: -8, y: 7, z: 12 }, { x: 10, y: 7, z: 12 }, 'oak_planks')
  g.fill({ x: -8, y: 1, z: 13 }, { x: 10, y: 1, z: 13 }, 'oak_planks')
  await g.run('gather.ts', { ...OPTIONS, builds: 'no' })
  assert.deepEqual([logs(g, 20, 40), g.count('oak_log')], [0, 8])
})

test('a new order goes by the areas and asks about builds of its own', async () => {
  const g = land()
  // Birch in the hut, a birch to take, and one to keep out of.
  g.fill({ x: 5, y: 1, z: 3 }, { x: 5, y: 3, z: 3 }, 'birch_log')
  for (const x of [35, 40]) g.fill({ x, y: 1, z: 5 }, { x, y: 4, z: 5 }, 'birch_log')
  g.memory.areas = [area('keep out', [39, 0, 0], [41, 9, 9])]
  const birch = (from: number, to: number) => { let n = 0; for (let x = from; x <= to; x++) for (let y = 1; y < 5; y++) for (let z = 0; z < 10; z++) if (g.at({ x, y, z }) === 'birch_log') n++; return n }
  // The player lets it take the oak of the hut. Then the order comes, and they want the birch of it left.
  g.order = { when: () => g.asked.length === 1 && logs(g, 0, 10) < 12 && (g.answer = 1) === 1, to: { block: 'birch_log' } }
  await g.run('gather.ts', { ...OPTIONS, block: 'oak_log' })
  assert.equal(g.asked.length, 2)
  assert.match(g.asked[0], /oak log .* 12 blocks/)
  assert.match(g.asked[1], /birch log .* 3 blocks/)
  assert.deepEqual([birch(0, 10), birch(35, 35), birch(40, 40), g.count('birch_log')], [3, 0, 4, 4])
  assert.ok(logs(g, 0, 10) > 0, 'it went on with the oak')
})

test('an order that comes with the question does not get its answer', async () => {
  const g = land()
  g.fill({ x: 5, y: 1, z: 3 }, { x: 5, y: 3, z: 3 }, 'birch_log')
  // Yes to the oak, but only after the order for birch; no to the birch.
  g.order = { when: () => g.asked.length === 1, to: { block: 'birch_log', builds: 'no' } }
  await g.run('gather.ts', { ...OPTIONS, block: 'oak_log' })
  assert.deepEqual([g.asked.length, g.count('birch_log')], [1, 0])
})

test('goes for the open pile and not for the stone under the earth', async () => {
  const g = new Game()
  g.fill({ x: -20, y: -8, z: -20 }, { x: 30, y: -2, z: 20 }, 'stone')
  g.fill({ x: -20, y: -1, z: -20 }, { x: 30, y: 0, z: 20 }, 'dirt')
  // A cave below that no way leads to, and a pile on the ground.
  g.fill({ x: 0, y: -6, z: 0 }, { x: 6, y: -4, z: 4 }, 'air')
  g.dark = (p) => p.y < 0
  g.closed = (p) => p.y < 0
  g.fill({ x: 14, y: 1, z: 3 }, { x: 17, y: 2, z: 5 }, 'stone')
  g.give('stone_pickaxe', 1)
  await g.run('gather.ts', { ...OPTIONS, block: 'stone', count: 12 })
  assert.equal(g.count('cobblestone'), 12, g.log.join('\n'))
  assert.ok(g.log.some((l) => /0 of 12, looking around/.test(l)))
  const before = g.searches
  // Now only the cave is left: it says so soon.
  await g.run('gather.ts', { ...OPTIONS, block: 'stone', count: 64 })
  assert.ok(g.count('cobblestone') >= 12 && g.searches - before < 40, `${g.searches - before} searches`)
})

test('counts what blocks give when no item is named', async () => {
  const g = new Game()
  g.fill({ x: -5, y: 0, z: -5 }, { x: 20, y: 0, z: 10 }, 'dirt')
  g.fill({ x: 6, y: 1, z: 3 }, { x: 9, y: 1, z: 3 }, 'coal_ore')
  g.give('stone_pickaxe', 1)
  await g.run('gather.ts', { ...OPTIONS, block: '*_ore', count: 3 })
  assert.equal(g.count('coal'), 3, g.log.join('\n'))
})

test('tells why it ended short, and stops when nothing more fits', async () => {
  const why = async (g: Game, o: Record<string, any>) => {
    await g.run('../../../../test/scripts/gathering.ts', { block: 'stone', count: 12, builds: false, ...o })
    return g.result
  }
  const rock = (closed = false) => { const g = new Game(); g.fill({ x: -5, y: 0, z: -5 }, { x: 30, y: 0, z: 10 }, 'dirt'); g.fill({ x: 6, y: 1, z: 0 }, { x: 11, y: 2, z: 2 }, 'stone'); g.closed = () => closed; g.give('stone_pickaxe', 1); return g }
  const full = rock()
  for (let i = 0; i < 35; i++) full.give('iron_axe', 1)
  assert.equal(await why(rock(), {}), 'enough')
  assert.equal(await why(rock(), { block: 'diamond_ore' }), 'nothing found')
  assert.equal(await why(rock(true), {}), 'no way there')
  assert.equal(await why(land(), { block: '*_log', count: 64 }), 'looks built')
  assert.equal(await why(full, {}), 'inventory full')
})

test('fails with a reason when it got none at all, and not when it got some or has enough', async () => {
  const field = (closed = false) => { const g = new Game(); g.fill({ x: -5, y: 0, z: -5 }, { x: 30, y: 0, z: 10 }, 'dirt'); g.fill({ x: 6, y: 1, z: 0 }, { x: 8, y: 1, z: 0 }, 'oak_log'); g.closed = () => closed; return g }
  const enough = field()
  enough.give('birch_log', 64)
  await assert.rejects(field().run('gather.ts', { ...OPTIONS, block: 'birch_log' }), { name: 'NoItem', message: 'found no birch log to take in the open within 48 blocks; try again where there is some' })
  await assert.rejects(land().run('gather.ts', { ...OPTIONS, range: 12, builds: 'no' }), { name: 'NoItem', message: 'every log here looks like part of a building, so it was left alone' })
  await assert.rejects(field(true).run('gather.ts', OPTIONS), { name: 'NoPath', message: 'there is no way to any log here without digging' })
  await field().run('gather.ts', OPTIONS)
  await enough.run('gather.ts', { ...OPTIONS, block: 'birch_log' })
})

test('takes what is dry first, and what is under water when there is nothing else', async () => {
  const g = new Game()
  g.fill({ x: -5, y: 0, z: -5 }, { x: 40, y: 0, z: 10 }, 'dirt')
  g.fill({ x: 4, y: 1, z: 0 }, { x: 6, y: 1, z: 1 }, 'stone'); g.fill({ x: 20, y: 1, z: 0 }, { x: 22, y: 1, z: 1 }, 'stone')
  g.wet = (p) => p.x < 10
  g.give('stone_pickaxe', 1)
  const near = () => { let n = 0; for (let x = 4; x <= 6; x++) for (const z of [0, 1]) if (g.at({ x, y: 1, z }) === 'stone') n++; return n }
  await g.run('gather.ts', { ...OPTIONS, block: 'stone', count: 6 })
  assert.deepEqual([g.count('cobblestone'), near()], [6, 6])
  await g.run('gather.ts', { ...OPTIONS, block: 'stone', count: 9 })
  assert.deepEqual([g.count('cobblestone'), near()], [9, 3])
})

test('digs its way to buried stone, but not with an area to keep out of nearby', async () => {
  const under = () => {
    const g = new Game()
    g.fill({ x: -10, y: -1, z: -10 }, { x: 60, y: 0, z: 10 }, 'dirt')
    g.fill({ x: 4, y: -4, z: 0 }, { x: 8, y: -2, z: 4 }, 'stone')
    g.closed = (p) => p.y < 0
    g.give('stone_pickaxe', 1)
    return g
  }
  const near = under(), far = under()
  near.memory.areas = [area('keep out', [30, -9, 0], [40, 9, 9])]
  far.memory.areas = [area('keep out', [55, -9, 0], [60, 9, 9])]
  await assert.rejects(near.run('gather.ts', { ...OPTIONS, block: 'stone', count: 3, dig: true }), { name: 'NoItem' })
  await far.run('gather.ts', { ...OPTIONS, block: 'stone', count: 3, dig: true })
  assert.deepEqual([near.dug, near.count('cobblestone')], [0, 0])
  assert.ok(far.dug > 0 && far.count('cobblestone') === 3, far.log.join('\n'))
})
