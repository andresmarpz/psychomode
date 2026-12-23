// On a server far away: what could kill the character. High up on blocks it has just put down, and taken over there.
// @background
import { arena, check, command, done, error, settled } from './test/check.ts'

const at = (x: number, y: number, z: number) => ({ x, y, z })
const hp = () => player.state().health
const now = () => [player.pos(), hp(), player.state().dead]
/** Lowest it came and least health while something runs. */
async function watched(fn: () => Promise<unknown>) {
  let low = Infinity, least = 20, on = true
  const watch = (async () => { while (on) { low = Math.min(low, player.pos().y); least = Math.min(least, hp()); await tick() } })()
  let failed = ''
  try { await fn() } catch (e) { failed = `${e.name}: ${e.message}` }
  await tick(60)
  on = false
  await watch
  return { low, least, failed }
}
/** Two platforms high up with nothing between them. */
async function gap(items: Record<string, number>, wide = 8) {
  await arena(items)
  command('fill 198 118 192 202 118 196 stone', `fill 198 118 ${197 + wide} 202 118 ${201 + wide} stone`, 'tp @s 200.5 119 194.5')
  await settled()
  await tick(10)
}

await gap({ cobblestone: 64 })
await check('puts a bridge across and does not fall', async () => {
  const r = await watched(() => player.goTo(at(200, 119, 207), { place: 'cobblestone', minutes: 2 }))
  return r.low > 118.9 && r.least === 20 && !r.failed && player.state().block.z === 207 || [r, now()]
})
for (const after of [30, 45, 60, 75]) {
  await gap({ cobblestone: 64 })
  await check(`stopped on the bridge after ${after} ticks, it stays there`, async () => {
    const r = await watched(async () => {
      scripts.run('test/bridge')
      await tick(after)
      scripts.stop('test/bridge')
      await tick(40)
    })
    return r.low > 118.9 && r.least === 20 || [r, now()]
  })
}
for (const after of [35, 55, 70]) {
  await gap({ cobblestone: 64 })
  await check(`taken over on the bridge after ${after} ticks, it lets go at once and stays up`, async () => {
    let paused = 0
    const r = await watched(async () => {
      scripts.run('test/bridge')
      await tick(after)
      const t = ticks()
      // The key that takes over is not one that walks off by itself.
      command('dev key left.shift 3')
      await until(() => player.state().paused, 40)
      paused = ticks() - t
    })
    command('dev key h 1')
    await until(() => !player.state().paused, 40)
    scripts.stop('test/bridge')
    return paused <= 3 && r.low > 118.9 && r.least === 20 || [paused, r, now()]
  })
}
await arena({ cobblestone: 64, iron_pickaxe: 1 })
command('fill 206 101 206 208 115 208 stone')
await settled()
await check('climbs on blocks of its own', async () => {
  const r = await watched(() => player.goTo(at(207, 116, 207), { place: 'cobblestone', minutes: 2 }))
  return r.least === 20 && !r.failed && player.state().block.y === 116 || [r, now()]
})
await gap({ cobblestone: 64 }, 3)
await check('leaps over a gap', async () => {
  const r = await watched(() => player.goTo(at(200, 119, 202), { minutes: 1 }))
  return r.least === 20 && (r.low > 118.9 || r.failed !== '') || [r, now()]
})
await check('a server that takes the bridge away again', async () => {
  await gap({ cobblestone: 64 })
  // As when someone else digs it away, or a claim takes it back.
  let on = true
  const refuses = (async () => { while (on) { if (world.is(at(200, 118, 199), 'cobblestone')) { command('fill 198 118 197 202 118 204 air'); on = false } await tick() } })()
  const r = await watched(() => player.goTo(at(200, 119, 207), { place: 'cobblestone', minutes: 1 }))
  on = false
  await refuses
  console.log(`the bridge went away: ${JSON.stringify(r)}`)
  return !player.state().dead || [r, now()]
})
await arena({ cobblestone: 32 })
command('fill 190 95 190 210 100 210 water')
await settled()
await tick(20)
await check('gets out of deep water', async () => {
  const r = await watched(() => player.goTo(at(200, 101, 213), { minutes: 1 }))
  return r.least === 20 && !r.failed && player.state().block.z === 213 || [r, now()]
})
await arena()
done()
