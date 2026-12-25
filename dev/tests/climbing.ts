// Climbing with blocks from what lies in the cell of the feet: snow, carpet, a slab, grass.
import { arena, check, command, done, error, settled } from './test/check.ts'

const at = (x: number, y: number, z: number) => ({ x, y, z })

/** A patch of 5 by 5 round the start, on the floor or as the floor, and the player in its middle. */
async function on(patch: string, floor = 'stone') {
  await arena({ dirt: 16 })
  command(`fill 198 100 198 202 100 202 ${floor}`, `fill 198 101 198 202 101 202 ${patch}`, 'tp @s 200.5 102 200.5')
  await settled()
  await tick(10)
}

/** Up 4 blocks above the start. */
const climbs = async () => {
  const from = ticks()
  const e = await error(() => player.goTo(at(200, 105, 200), { place: 'dirt', seconds: 20 }))
  return e === 'no error' && player.state().at.y === 105 && inventory.count('dirt') < 16 || [e, player.pos(), inventory.count('dirt'), ticks() - from]
}

for (const [name, patch, floor] of [
  ['bare floor', 'air'],
  ['a layer of snow', 'snow[layers=1]'],
  ['2 layers of snow', 'snow[layers=2]'],
  ['5 layers of snow', 'snow[layers=5]'],
  ['a carpet', 'white_carpet'],
  ['a slab', 'stone_slab'],
  ['short grass', 'short_grass', 'grass_block'],
]) {
  await on(patch, floor)
  await check(`climbs from ${name}`, climbs)
}

// Deep snow as far as it goes: nothing to climb from, and it says so at once.
await arena({ dirt: 16 })
command('fill 185 101 185 215 101 215 snow[layers=2]', 'tp @s 200.5 102 200.5')
await settled()
await tick(10)
await check('says soon that there is no way up out of deep snow', async () => {
  const from = ticks()
  const e = await error(() => player.goTo(at(200, 105, 200), { place: 'dirt', seconds: 30 }))
  return e.startsWith('NoPath') && ticks() - from < 100 || [e, ticks() - from]
})

// What the planner knows nothing of: an armour stand is where the block would go. It must not hop there till the end.
await arena({ dirt: 16 })
command('summon armor_stand 200.5 101 200.5 {NoGravity:1b,Invulnerable:1b}')
await settled()
await tick(10)
await check('gives up hopping in one place long before the time is up', async () => {
  const from = ticks()
  const e = await error(() => player.goTo(at(200, 105, 200), { place: 'dirt', seconds: 60 }))
  return e.startsWith('Stuck') && ticks() - from < 500 || [e, ticks() - from, player.pos()]
})
// What the errors say.
await arena()
command('fill 200 101 200 200 101 200 air')
await check('says that there is nothing to place', async () => {
  const e = await error(() => player.goTo(at(200, 105, 200), { place: 'dirt', seconds: 20 }))
  return e === 'NoPath: there is no way there, and none of the blocks to place are carried' || e
})

await arena()
await check('says where it was when the time was up', async () => {
  const e = await error(() => player.goTo(at(200, 101, 214), { sprint: false, seconds: 1 }))
  return /^Timeout: still not there after 1 seconds, at 200, 101, \d+$/.test(e) || e
})

await arena()
await check('says what replaced it, and why', async () => {
  const first = error(() => player.goTo(at(200, 101, 214)))
  await tick(2)
  player.goTo(at(200, 101, 186)).catch(() => {})
  const e = await first
  return e === 'Replaced: replaced by goTo: both need the legs' || e
})
done()
