// Getting about: down from heights, and never to one's death.
import { arena, check, command, done, error, settled } from './test/check.ts'
import { clear } from './lib.ts'

const hp = () => player.state().health
const at = (x: number, y: number, z: number) => ({ x, y, z })

await arena({ iron_pickaxe: 1 })
command('fill 199 103 199 201 103 201 cobblestone', 'fill 199 104 199 201 106 201 glass hollow', 'fill 200 104 200 200 106 200 air', 'tp @s 200.5 104 200.5')
await settled()
await tick(10)
await check('digs through a thin floor', async () => { await player.goTo(at(200, 101, 200), { dig: 'cobblestone' }); return player.state().block.y === 101 && hp() === 20 || [player.state().block, hp()] })

await arena({ iron_pickaxe: 1 })
command('setblock 200 115 200 cobblestone', 'tp @s 200.5 116 200.5')
await settled()
await tick(10)
await check('stays on a block high up', async () => { const e = await error(() => player.mine(at(200, 115, 200))); return e.startsWith('Unsafe') && player.state().block.y === 116 || e })
await check('and says that there is no way', async () => { const e = await error(() => player.goTo(at(205, 101, 205), { dig: true, minutes: 0.3 })); return e.startsWith('NoPath') && hp() === 20 || [e, hp()] })
await check('water catches it', async () => {
  command('fill 199 101 199 201 101 201 water')
  await settled()
  await tick(5)
  await player.goTo(at(200, 101, 200), { dig: true })
  return hp() === 20 && player.state().block.y <= 101 || [player.state().block, hp()]
})

await arena({ iron_pickaxe: 1 })
command('fill 200 101 200 200 112 200 cobblestone', 'tp @s 200.5 113 200.5')
await settled()
await tick(10)
await check('takes away the pillar it stands on', async () => await clear(await world.find('cobblestone', { range: 13, near: at(200, 106, 200), limit: 99 })) === 0 && hp() === 20 && player.state().block.y === 101 || [player.state().block, hp()])

await arena({ cobblestone: 32, iron_pickaxe: 1 })
command('fill 206 101 206 208 110 208 stone')
await settled()
await tick(5)
await check('climbs with blocks and comes back', async () => {
  await player.goTo(at(207, 111, 207), { place: 'cobblestone' })
  const up = player.state().block.y
  const left = await clear(player.scaffolding().filter((b) => world.is(b, 'cobblestone')))
  return up === 111 && left === 0 && hp() === 20 || [up, left, hp(), player.state().block]
})

await arena({ cobblestone: 8 })
command('setblock 200 101 200 chest', 'tp @s 200.5 102 200.5')
await tick(10)
await check('climbs from the top of a chest without opening it', async () => {
  await player.goTo(at(200, 105, 200), { place: 'cobblestone', minutes: 0.3 })
  return player.state().block.y === 105 && !container.state() || [player.state().block, container.state()?.title]
})

await arena()
command('fill 197 101 203 203 101 209 stone', 'fill 197 102 203 203 104 209 stone hollow', 'fill 198 102 204 202 103 208 air', 'setblock 200 102 203 oak_door[facing=south,half=lower]', 'setblock 200 103 203 oak_door[facing=south,half=upper]')
await until(() => world.is(at(200, 103, 203), 'oak_door'), 60)
await check('goes up a step into a doorway, and out again', async () => {
  await player.goTo(at(200, 102, 206), { minutes: 0.5 })
  const inside = player.state().block
  await player.goTo(at(200, 101, 199), { minutes: 0.5 })
  return inside.z === 206 && player.state().block.z === 199 || [inside, player.state().block]
})
await check('and shuts the door', () => world.is(at(200, 102, 203), 'oak_door[open=false]'))
for (const x of [200.74, 200.26]) {
  command(`tp @s ${x} 101 202.7 0 0`)
  await settled()
  await tick(10)
  await check(`goes in from the side of the doorway, at ${x}`, async () => { await player.goTo(at(200, 102, 206), { minutes: 0.3 }); return player.state().block.z === 206 || player.pos() })
}

await arena()
await check('follows a turn each tick', async () => {
  for (let i = 0; i < 40; i++) { player.look({ yaw: 90, pitch: -30 }).catch(() => {}); await tick() }
  const { yaw, pitch } = player.state()
  return Math.abs(yaw - 90) < 3 && Math.abs(pitch + 30) < 3 || [yaw, pitch]
})
await arena()
done()
