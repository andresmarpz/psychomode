// @internals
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
// Another click on the table is still on its way, such as one too many when it was put down: the server opens it again, and
// what was asked in the menu before that is lost without a word.
const mc = java.type('net.minecraft.client.Minecraft').getInstance(), V = java.type('net.minecraft.world.phys.Vec3')
const hit = () => java.type('net.minecraft.world.phys.BlockHitResult').new(V.new(202.5, 102, 200.5), java.type('net.minecraft.core.Direction').UP, java.type('net.minecraft.core.BlockPos').new(202, 101, 200), false)
for (const [what, needs, n] of [['furnace', { cobblestone: 8 }, 1], ['oak_planks', { oak_log: 2 }, 8]] as const) await check(`crafts ${what} although a table opens once more`, async () => {
  const went: string[] = []
  for (let round = 0; round < 20; round++) {
    const after = round % 10
    await arena(needs)
    command('setblock 202 101 200 crafting_table')
    await settled()
    const crafted = inventory.craft(what, n).then((n) => `${n}`, (e) => `${e.name}: ${e.message}`)
    if (what === 'furnace') await until(() => !!container.state(), 100)
    await tick(after)
    mc.gameMode.useItemOn(mc.player, java.type('net.minecraft.world.InteractionHand').MAIN_HAND, hit())
    const got = await crafted
    await settled()
    container.close()
    await tick(5)
    const has = have().join()
    if (got !== `${n}` || has !== `${n} ${what}`) went.push(`${after}: ${got}, ${has}`)
  }
  return !went.length || went
})
await arena()
done()
