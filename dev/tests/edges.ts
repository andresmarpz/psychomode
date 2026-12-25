// High up and at the edge: jumps, currents, digging down, and the hands when a menu is open or the blocks run out.
import { arena, check, command, done, settled } from './test/check.ts'

const at = (x: number, y: number, z: number) => ({ x, y, z })
const hp = () => player.state().health
const here = () => [player.pos(), hp()]

await arena()
command('fill 200 120 204 200 120 211 stone', ...[[200, 202], [200, 200], [202, 200], [204, 200], [204, 202], [204, 204], [206, 204]].map(([x, z]) => `setblock ${x} 120 ${z} stone`), 'fill 206 120 206 206 120 210 stone', 'tp @s 200.5 121 210.5')
await settled()
await tick(10)
await until(() => player.state().onGround && world.is(at(206, 120, 210), 'stone'), 60)
for (const to of [at(206, 121, 210), at(200, 121, 211), at(206, 121, 210), at(200, 121, 211)]) {
  await check(`leaps from block to block to ${to.x}`, async () => { await player.goTo(to); return player.pos().y >= 121 && hp() === 20 || here() })
}

await arena({ cobblestone: 32 })
command('fill 198 115 200 206 115 206 stone', 'tp @s 202.5 116 205.5', 'fill 198 116 200 206 116 200 water')
await settled()
await tick(120)
await check('a current does not take it along', () => player.pos().y > 115.9 || here())
for (const [x, z] of [[198, 206], [206, 206], [206, 201], [202, 206]]) {
  await check(`walks through it to ${x} ${z} and stays`, async () => { await player.goTo(at(x, 116, z)); await tick(30); return player.pos().y > 115.9 || here() })
}
await check('builds in it', async () => { const r = await player.build([at(202, 116, 205), at(203, 116, 206)].map((b) => ({ ...b, state: 'cobblestone' })), { patience: 6 }); await tick(20); return r.left === 0 && player.pos().y > 115.9 || [r, here()] })
command('fill 198 116 200 206 116 206 air')

// A pool level with its rim. Only the blocks along the rim have a side to click on at first: the water itself is none.
await arena({ cobblestone: 20 })
command('fill 199 99 197 203 100 199 water', 'setblock 201 99 198 stone', 'setblock 201 100 198 seagrass', 'setblock 203 98 197 soul_sand', 'tp @s 201.5 101 203.5')
await settled()
await until(() => world.is(at(202, 100, 198), 'water') && player.state().onGround, 60)
await check('lays a deck over water from its edge', async () => {
  const deck = [199, 200, 201, 202, 203].flatMap((x) => [197, 198, 199].map((z) => ({ ...at(x, 100, z), state: 'cobblestone' })))
  const from = ticks(), left = () => deck.filter((b) => !world.is(b, 'cobblestone'))
  let why = ''
  while (left().length && ticks() - from < 600) {
    await player.goTo(left(), { build: true, seconds: 10 }).catch((e) => { why = e.message })
    await player.build(left(), { patience: 6 })
  }
  const rest = left().map((b) => `${b.x} ${b.z} ${world.block(b)}`), took = ticks() - from, was = here()
  // Each of those left by itself, to tell the ones that can't be placed at all from those that were only not found.
  for (const b of left()) {
    const way = await player.goTo([b], { build: true, seconds: 10 }).then(() => JSON.stringify(player.pos()), (e) => e.message)
    const r = await player.build([b], { patience: 6 })
    console.log(`left ${b.x} ${b.z}: from ${JSON.stringify(was[0])}, alone it stands at ${way} and places ${r.placed}`)
  }
  return !rest.length && hp() === 20 || [rest, why, took, was]
})
command('fill 199 99 197 203 100 199 stone')

// One column of water that falls 24 blocks, and nothing to stand on beside it.
await arena({ dirt: 32 })
const inFall = async () => { command('effect give @s instant_health 1 10', 'tp @s 200.5 115 200.5'); await tick(10); return player.pos().y > 105 && player.state().inWater }
command('fill 199 125 199 201 125 201 stone', 'setblock 200 125 200 water')
await until(() => world.is(at(200, 101, 200), 'water'), 400)
await check('gets out of a waterfall', async () => { const was = await inFall(); await player.goTo(at(206, 101, 206), { place: 'dirt', seconds: 36 }); return was && hp() === 20 && player.pos().y === 101 || [was, here()] })
await check('and also while it only waits', async () => { const was = await inFall(); await tick(400); return was && hp() === 20 && player.pos().y < 103 || [was, here()] })
command('fill 199 125 199 201 125 201 air')
await tick(100)

await arena({ diamond_pickaxe: 1, dirt: 10 })
command('fill 200 101 200 200 109 200 stone', 'tp @s 200.5 110 200.5')
await settled()
await tick(5)
await check('comes down from leaning over the edge', async () => {
  await player.goTo([{ ...at(200, 109, 201), state: 'dirt' }], { build: true })
  await player.goTo(at(200, 101, 200), { dig: [...Array(9)].map((_, i) => at(200, 101 + i, 200)) })
  return player.state().at.y === 101 && hp() === 20 || here()
})

// A doorway with the door shut, and a gap in the floor under the wall beside it, which can be reached from outside only.
await arena({ cobblestone: 4 })
command('fill 198 101 200 204 101 204 cobblestone', 'fill 198 102 200 204 103 200 oak_planks', 'setblock 202 101 200 air', 'setblock 200 102 200 oak_door[half=lower,facing=south]', 'setblock 200 103 200 oak_door[half=upper,facing=south]', 'tp @s 200.5 102 200.5')
await settled()
await until(() => world.is(at(200, 103, 200), 'oak_door') && world.is(at(202, 101, 200), 'air'), 60)
await tick(5)
await check('does not lean out through a closed door', async () => {
  const gap = [{ ...at(202, 101, 200), state: 'cobblestone' }]
  await player.goTo(gap, { build: true })
  const r = await player.build(gap, { patience: 6 })
  return world.is(gap[0], 'cobblestone') || [r, here()]
})

for (const [name, block, from, to] of [
  ['bridges on from where it leans out already', 'stone', '201.2 111 200.5', at(204, 111, 200)],
  ['bridges on from the rim of a stair', 'oak_stairs[facing=south]', '200.5 110.5 199.75', at(200, 111, 196)],
] as [string, string, string, Pos][]) {
  await arena({ dirt: 20 })
  command(`setblock 200 110 200 ${block}`, `tp @s ${from}`)
  await settled()
  await tick(5)
  await check(name, async () => {
    const was = player.pos()
    await player.goTo(to, { place: 'dirt', seconds: 36 })
    const b = player.state().at
    return was.y === Number(from.split(' ')[1]) && `${b.x} ${b.y} ${b.z}` === `${to.x} ${to.y} ${to.z}` && hp() === 20 || [was, here()]
  })
}

await arena({ stone: 5 })
await check('goes on to a floor it has to put up', async () => {
  command('setblock 200 104 200 stone', 'tp @s 200.5 105 200.5')
  await settled()
  await tick(5)
  await player.goTo(at(201, 105, 201), { place: 'stone' })
  const { x, y, z } = player.state().at
  return `${x} ${y} ${z}` === '201 105 201' || here()
})

await arena()
command('fill 199 101 199 201 110 201 glass', 'fill 200 101 200 200 110 200 water', 'tp @s 200.5 101 200.5')
await check('comes up for air while it waits', async () => { await player.look({ yaw: 0 }); await tick(420); return hp() === 20 || here() })

await arena({ stone: 16 })
command('fill 199 101 199 201 101 201 hopper', 'tp @s 200.5 102 200.5')
await settled()
await tick(5)
await check('climbs out of hoppers with blocks', async () => { await player.goTo(at(200, 108, 200), { place: 'stone', seconds: 60 }); return player.state().at.y === 108 && hp() === 20 || here() })

await arena({ cobblestone: 2, stone: 3 })
await check('runs out of blocks while building', async () => {
  const r = await player.build([...Array(5)].map((_, i) => ({ ...at(198 + i, 101, 202), state: 'cobblestone' })), { patience: 6 })
  return r.placed === 2 && r.missing.join() === 'cobblestone' || r
})

await arena({ cooked_beef: 5, diamond_pickaxe: 1 })
command('setblock 200 101 203 chest', 'setblock 202 101 203 stone', 'difficulty easy', 'effect give @s hunger 8 200')
await until(() => player.state().food < 15, 300)
command('effect clear @s')
const chest = at(200, 101, 203)
await check('eats with its own menu open', async () => { await player.interact(chest, { menu: true }); return await player.eat() && !container.state() || container.state()?.title })
await check('mines with its own menu open', async () => { await player.interact(chest, { menu: true }); await player.mine(at(202, 101, 203)); return !container.state() || container.state()?.title })
await arena()
done()