// Live: a pig that stands in grass, behind more of it, is hit from three blocks away. The crosshair stays on grass, so
// the view has to come to rest on a part of the pig that none of it hides.
import { arena, check, command, done, settled } from './test/check.ts'

await arena({ iron_sword: 1 })
command('fill 199 100 201 201 100 204 grass_block', 'fill 199 101 201 201 101 204 short_grass',
  'summon pig 200.5 101 203.5 {NoAI:1b,Silent:1b}')
await settled()
const pig = () => world.entities({ type: 'pig', range: 8 })[0]
await check('the pig is there, unhurt', async () => (await until(() => pig()?.health === 10, 60)) || pig())
player.hold('iron_sword')
await check('a pig in the grass is hit from where one stands', async () => {
  const from = player.pos(), hit = await player.attack(pig())
  const hurt = await until(() => !pig() || pig().health! < 10, 40)
  const to = player.pos()
  return hit && !!hurt && Math.hypot(to.x - from.x, to.z - from.z) < 0.1 || [hit, pig()?.health, to, player.target()]
})
done()
