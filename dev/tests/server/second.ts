// Another player on the same server: they open the same chest, stand in the way, and hit.
import { arena, check, command, done, settled } from './test/check.ts'

const C = { x: 203, y: 101, z: 201 }
const count = (items: { id: string; count: number }[], id: string) => items.filter((i) => i.id === id).reduce((sum, i) => sum + i.count, 0)
/** Puts the other one on a spot, with nothing on them. */
async function place(x: number, z: number) {
  command(`gamemode survival Second`, `clear Second`, `tp Second ${x}.5 101 ${z}.5`, 'effect give Second instant_health 1 10')
  await settled()
  await until(() => Math.hypot(psychomodeDev.other().x - x - 0.5, psychomodeDev.other().z - z - 0.5) < 0.1, 100)
}

await arena()
await check('they come in, and are seen', async () => {
  await psychomodeDev.joins('Second')
  await place(205, 203)
  return await until(() => world.players().includes('Second'), 100) === true || world.players()
})

await check('both take from one chest, and nothing is lost or doubled', async () => {
  const went: string[] = []
  for (let round = 0; round < 5; round++) {
    await arena()
    await place(205, 202)
    command('setblock 203 101 201 chest', ...[...Array(9)].map((_, i) => `item replace block 203 101 201 container.${i * 3} with iron_ingot ${10 + i}`))
    await settled()
    const all = 9 * 10 + 36
    psychomodeDev.uses(C)
    await until(() => psychomodeDev.other().items.length, 100)
    await player.interact(C, { menu: true })
    // They reach for the last ones while the script takes from the front.
    const mine = container.take('iron_ingot').catch((e) => `${e.name}: ${e.message}`)
    for (const slot of [24, 21, 18, 12]) { psychomodeDev.clicks(slot); await tick(2) }
    const got = await mine
    container.close()
    await settled()
    await tick(20)
    const they = count(psychomodeDev.other().items, 'iron_ingot'), I = inventory.count('iron_ingot')
    psychomodeDev.closes()
    went.push(`${they + I === all ? 'ok' : 'BAD'}: take gave ${got}, has ${I}, they and the chest ${they}`)
    if (typeof got === 'number' && got !== I) went.push(`BAD: take says ${got}, but there are ${I}`)
  }
  console.log(went.join(' | '))
  return went.every((w) => w.startsWith('ok')) || went
})

await check('walks past them in a narrow passage', async () => {
  await arena()
  command('fill 199 101 203 199 103 209 stone', 'fill 201 101 203 201 103 209 stone')
  await place(200, 206)
  await player.goTo({ x: 200, y: 101, z: 211 }, { minutes: 0.5 })
  const { z } = player.pos()
  return z > 210 || z
})

await check('builds where they stood, once they have gone', async () => {
  await arena({ cobblestone: 20 })
  await place(200, 203)
  const want = [198, 199, 200, 201, 202].map((x) => ({ x, y: 101, z: 203, block: 'cobblestone' }))
  const first = await player.build(want, { patience: 40 })
  const free = world.is({ x: 200, y: 101, z: 203 }, 'air')
  await psychomodeDev.goes({ x: 200, y: 101, z: 206 })
  await tick(10)
  const then = await player.build(want, { patience: 40 })
  await settled()
  return free && then.left === 0 && inventory.count('cobblestone') === 15 && want.every((b) => world.is(b, 'cobblestone')) || [first, free, then, inventory.count('cobblestone')]
})

await check('goes on when they hit', async () => {
  await arena()
  await place(200, 206)
  const before = player.state().health
  const way = player.goTo({ x: 200, y: 101, z: 212 }, { minutes: 0.5 })
  await until(() => { const p = player.pos(); return Math.hypot(p.x - 200.5, p.z - 206.5) < 2.5 }, 100)
  psychomodeDev.hits()
  await way
  const { z, health } = player.state()
  return z > 211 && health < before || [z, before, health]
})
psychomodeDev.leaves()
await arena()
done()