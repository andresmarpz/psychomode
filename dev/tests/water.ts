// Live: a cell of water with nothing solid beside it is nothing to place against. It is refused at once, and no block
// is put anywhere else by a click that went through the water.
import { arena, check, command, done, error, settled } from './test/check.ts'

await arena({ cobblestone: 64 })
command('fill 197 99 202 203 100 208 water')
await settled()
await check('nothing is placed into water with no side to click', async () => {
  const from = ticks()
  const said = await error(() => player.place({ x: 200, y: 100, z: 204 }, 'cobblestone'))
  await tick(10)
  return said.includes('no side of a neighbour') && inventory.count('cobblestone') === 64 && ticks() - from < 80 ||
    [said, inventory.count('cobblestone'), ticks() - from]
})
done()
