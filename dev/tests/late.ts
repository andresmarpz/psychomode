// A server that stands still for some seconds, as on a busy computer or a Realm: what it has not answered is not refused.
import { arena, check, command, done, settled } from './test/check.ts'

const have = () => inventory.items().map((i) => `${i.count} ${i.id}`)
/** Five seconds are 100 ticks here; crafting used to give up after 40. */
const stall = async () => { player.command('dev stall 5000'); await tick(2) }

await arena({ oak_log: 4 })
await check('crafts by the recipe book when the answer is late', async () => {
  const began = ticks()
  await stall()
  const n = await inventory.craft('oak_planks', 8)
  await settled()
  return n === 8 && inventory.count('oak_planks') === 8 && inventory.count('oak_log') === 2 && ticks() - began > 60 || [n, have(), ticks() - began]
})
await arena({ oak_log: 4 })
command('recipe take @s *')
await settled()
await check('and by hand', async () => {
  const began = ticks()
  await stall()
  const n = await inventory.craft('oak_planks', 8)
  await settled()
  return n === 8 && inventory.count('oak_planks') === 8 && inventory.count('oak_log') === 2 && ticks() - began > 60 || [n, have(), ticks() - began]
})
// The client guesses only the first of several sets, so for a moment it looks as if one more were needed.
for (const after of [1, 2, 3, 4, 5]) {
  await arena({ oak_log: 4 })
  await check(`lays in no more than it needs when the server stands still ${after} ticks after it was asked`, async () => {
    const crafted = inventory.craft('oak_planks', 8)
    await tick(after)
    player.command('dev stall 1500')
    const n = await crafted
    await settled()
    await tick(10)
    return n === 8 && inventory.count('oak_planks') === 8 && inventory.count('oak_log') === 2 || [n, have()]
  })
}
await arena()
done()
