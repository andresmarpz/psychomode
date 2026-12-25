// What a job takes for its own and what for the player's.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from './game.ts'

/** A job of a script, begun by a player who carries five carrots. */
async function begun(name: string, g = new Game()) {
  g.give('carrot', 5)
  Object.assign(globalThis, (g as any).globals({}))
  const { Job } = await import('../../main/resources/psychomode/scripts/base.ts')
  const job = new Job(name)
  job.begin()
  return { g, job, saved: () => g.memory[`job ${name}`].own.carrot, wait: (n: number) => (globalThis as any).tick(n) as Promise<unknown> }
}
/** Leaves so many of the carrots. */
const carrots = (g: Game, n: number) => { g.inventory = g.inventory.map((s) => s?.id !== 'carrot' ? s : n ? { ...s, count: n } : null) }

test('a short reading is not believed, and a stop soon after it does not save it', async () => {
  const { g, job, saved, wait } = await begun('short')
  g.flicker = { id: 'carrot', when: () => true }
  // Saved within the short reading, as a stop right then would leave it.
  job.begin()
  assert.equal(saved(), 5)
  await wait(200)
  assert.deepEqual(job.goods(), {})
  assert.deepEqual(job.own(), { carrot: 5 })
})

test('what the player ate is no longer theirs once it has stayed gone', async () => {
  const { g, job, wait } = await begun('ate')
  carrots(g, 2)
  assert.deepEqual(job.goods(), {})
  await wait(30)
  assert.deepEqual(job.own(), { carrot: 5 })
  await wait(30)
  assert.deepEqual(job.own(), { carrot: 2 })
  g.give('carrot', 2)
  assert.deepEqual(job.goods(), { carrot: 2 })
})

test('nothing of the player is written off while a menu is open', async () => {
  const g = new Game()
  g.box(1, 1, 0, 'chest[type=single]')
  const { job, wait } = await begun('menu', g)
  await (globalThis as any).player.interact({ x: 1, y: 1, z: 0 })
  carrots(g, 0)
  await wait(200)
  assert.deepEqual(job.own(), { carrot: 5 })
  ;(globalThis as any).container.close()
  await wait(60)
  assert.deepEqual(job.own(), { carrot: 0 })
})

test("a put that tells less than it moved does not go on with the player's things", async () => {
  const g = new Game()
  g.box(1, 1, 0, 'chest[type=single]')
  g.give('carrot', 15)
  g.silent = 1
  Object.assign(globalThis, (g as any).globals({}))
  const { putKind, kind } = await import('../../main/resources/psychomode/scripts/base.ts')
  await (globalThis as any).player.interact({ x: 1, y: 1, z: 0 })
  assert.equal(await putKind(kind({ id: 'carrot', count: 1 } as any), 10), 10)
  assert.equal(g.count('carrot'), 5)
})