// Getting about: down from heights, and never to one's death.
import { arena, check, command, done, error, settled } from './test/check.ts'
import { clear } from './lib.ts'

const hp = () => player.state().health
const at = (x: number, y: number, z: number) => ({ x, y, z })

await arena({ iron_pickaxe: 1 })
command('fill 199 103 199 201 103 201 cobblestone', 'fill 199 104 199 201 106 201 glass hollow', 'fill 200 104 200 200 106 200 air', 'tp @s 200.5 104 200.5')
await settled()
await tick(10)
await check('digs through a thin floor', async () => { await player.goTo(at(200, 101, 200), { dig: 'cobblestone' }); return player.state().at.y === 101 && hp() === 20 || [player.state().at, hp()] })

await arena({ iron_pickaxe: 1 })
command('setblock 200 115 200 cobblestone', 'tp @s 200.5 116 200.5')
await settled()
await tick(10)
await check('stays on a block high up', async () => { const e = await error(() => player.mine(at(200, 115, 200))); return e.startsWith('Unsafe') && player.state().at.y === 116 || e })
await check('and says that there is no way', async () => { const e = await error(() => player.goTo(at(205, 101, 205), { dig: true, seconds: 18 })); return e.startsWith('NoPath') && hp() === 20 || [e, hp()] })
await check('water catches it', async () => {
  command('fill 199 101 199 201 101 201 water')
  await settled()
  await tick(5)
  await player.goTo(at(200, 101, 200), { dig: true })
  return hp() === 20 && player.state().at.y <= 101 || [player.state().at, hp()]
})

await arena({ iron_pickaxe: 1 })
command('fill 200 101 200 200 112 200 cobblestone', 'tp @s 200.5 113 200.5')
await settled()
await tick(10)
await check('takes away the pillar it stands on', async () => await clear(await world.find('cobblestone', { range: 13, near: at(200, 106, 200), limit: 99 })) === 0 && hp() === 20 && player.state().at.y === 101 || [player.state().at, hp()])

await arena({ cobblestone: 32, iron_pickaxe: 1 })
command('fill 206 101 206 208 110 208 stone')
await settled()
await tick(5)
await check('climbs with blocks and comes back', async () => {
  await player.goTo(at(207, 111, 207), { place: 'cobblestone' })
  const up = player.state().at.y
  const left = await clear(player.scaffolding().filter((b) => world.is(b, 'cobblestone')))
  return up === 111 && left === 0 && hp() === 20 || [up, left, hp(), player.state().at]
})

await arena({ cobblestone: 8 })
command('setblock 200 101 200 chest', 'tp @s 200.5 102 200.5')
await tick(10)
await check('climbs from the top of a chest without opening it', async () => {
  await player.goTo(at(200, 105, 200), { place: 'cobblestone', seconds: 18 })
  return player.state().at.y === 105 && !container.state() || [player.state().at, container.state()?.title]
})

await arena()
command('fill 197 101 203 203 101 209 stone', 'fill 197 102 203 203 104 209 stone hollow', 'fill 198 102 204 202 103 208 air', 'setblock 200 102 203 oak_door[facing=south,half=lower]', 'setblock 200 103 203 oak_door[facing=south,half=upper]')
await until(() => world.is(at(200, 103, 203), 'oak_door'), 60)
await check('goes up a step into a doorway, and out again', async () => {
  await player.goTo(at(200, 102, 206), { seconds: 30 })
  const inside = player.state().at
  await player.goTo(at(200, 101, 199), { seconds: 30 })
  return inside.z === 206 && player.state().at.z === 199 || [inside, player.state().at]
})
await check('and shuts the door', () => world.is(at(200, 102, 203), 'oak_door[open=false]'))
for (const x of [200.74, 200.26]) {
  command(`tp @s ${x} 101 202.7 0 0`)
  await settled()
  await tick(10)
  await check(`goes in from the side of the doorway, at ${x}`, async () => { await player.goTo(at(200, 102, 206), { seconds: 18 }); return player.state().at.z === 206 || player.pos() })
}

// High up, so that the way on is a bridge which begins in the doorway, behind the door that is shut.
await arena({ dirt: 16 })
command('fill 197 106 203 203 106 209 stone', 'fill 197 107 203 203 109 203 stone', 'setblock 200 107 203 oak_door[facing=south,half=lower]', 'setblock 200 108 203 oak_door[facing=south,half=upper]', 'tp @s 200.5 107 206.5')
await settled()
await until(() => world.is(at(200, 108, 203), 'oak_door'), 60)
await tick(10)
await check('opens a door to lay a bridge out of it', async () => {
  const from = ticks()
  await player.goTo(at(200, 107, 200), { place: 'dirt', seconds: 30 })
  const { at: end } = player.state()
  return end.y === 107 && end.z === 200 && ticks() - from < 300 || [end, ticks() - from]
})
await check('and shuts it behind', () => world.is(at(200, 107, 203), 'oak_door[open=false]'))

await arena()
await check('follows a turn each tick', async () => {
  for (let i = 0; i < 40; i++) { player.look({ yaw: 90, pitch: -30 }).catch(() => {}); await tick() }
  const { yaw, pitch } = player.state()
  return Math.abs(yaw - 90) < 3 && Math.abs(pitch + 30) < 3 || [yaw, pitch]
})
await arena()
// On its own block with nothing but air under it: straight down is no way then.
for (const [name, bridge, pillar, blocks] of [
  ['takes away the bridge it stands on the end of', '201 108 200 203 108 200', true, 6],
  ['takes away a long bridge, back to where it stays', '201 108 200 208 108 200', false, 8],
  ['takes away the last block, that it stands on', '201 108 200 201 108 200', false, 1],
  ['takes away the last block, with a gap on the way back', '203 108 200 203 108 200', false, 1],
] as [string, string, boolean, number][]) {
  await arena({ dirt: 16, diamond_shovel: 1 })
  command('fill 200 101 198 200 108 202 stone', `fill ${bridge} dirt`)
  if (pillar) command('fill 195 101 195 195 103 195 dirt')
  command(`tp @s ${bridge.split(' ')[3]}.5 109 200.5`)
  await settled()
  await tick(10)
  await check(name, async () => {
    const dirt = await world.find('dirt', { range: 20, limit: 99 })
    const left = await clear(dirt), still = await world.find('dirt', { range: 20, limit: 99 })
    return dirt.length === blocks && left === 0 && !still.length && player.state().health === 20 || [dirt.length, left, still.map((b) => `${b.x} ${b.y} ${b.z}`), player.state().health, player.pos()]
  })
}
// Seen from where it stands, but not to be taken from there.
for (const [name, build, from] of [
  ['goes round a window to what it sees through it', ['fill 202 101 197 202 103 203 glass', 'setblock 203 101 200 dirt'], '200.5 101 200.5'],
  ['steps off the block that holds it up at its rim', ['fill 202 101 200 206 110 200 stone', 'setblock 201 110 200 dirt'], '200.85 111 200.5'],
] as [string, string[], string][]) {
  await arena({ dirt: 16, diamond_shovel: 1 })
  command(...build, `tp @s ${from}`)
  await settled()
  await tick(10)
  await check(name, async () => {
    const dirt = await world.find('dirt', { range: 20, limit: 9 }), left = await clear(dirt), still = await world.find('dirt', { range: 20, limit: 9 })
    return dirt.length === 1 && left === 0 && !still.length && hp() === 20 || [dirt.length, left, still.length, hp(), player.pos()]
  })
}

// Pillars on all sides of a house, no two as high: one after the other, not layer by layer round and round.
await arena({ dirt: 16, diamond_shovel: 1 })
command('fill 196 101 196 204 106 204 stone', ...[[198, 195, 10], [205, 198, 3], [202, 205, 8], [195, 202, 4], [202, 195, 3], [205, 202, 9], [198, 205, 5], [195, 198, 7]].map(([x, z, n]) => `fill ${x} 101 ${z} ${x} ${100 + n} ${z} dirt`), 'tp @s 193.5 101 193.5')
await settled()
await tick(10)
await check('takes pillars away without running round the house', async () => {
  const dirt = await world.find('dirt', { range: 32, limit: 99 })
  let left = -1, far = 0, was = player.pos()
  const from = ticks(), job = clear(dirt).then((n) => { left = n })
  while (left < 0 && ticks() - from < 6000) {
    await tick()
    const now = player.pos()
    far += Math.hypot(now.x - was.x, now.z - was.z)
    was = now
  }
  if (left >= 0) await job
  console.log(`pillars: walked ${far.toFixed(0)} blocks in ${ticks() - from} ticks`)
  return dirt.length === 49 && left === 0 && far < 50 && hp() === 20 || [dirt.length, left, far, hp()]
})
done()
