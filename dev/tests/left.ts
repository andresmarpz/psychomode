// An own table or furnace is taken along, also when the server is late with what it drops.
import { arena, check, command, done, settled } from './test/check.ts'
import { station } from './lib.ts'

// Without this the rest passes where nothing makes the server late.
await check('the server stands still when told', async () => {
  await arena()
  player.command('dev stall 1500')
  await tick(2)
  const began = ticks()
  command('setblock 202 101 200 dirt')
  await until(() => world.is({ x: 202, y: 101, z: 200 }, 'dirt'), 200)
  return ticks() - began > 15 || `answered after ${ticks() - began} ticks`
})
for (const [block, tool] of [['crafting_table', 'stone_axe'], ['furnace', 'stone_pickaxe']]) {
  for (const [ms, rounds] of [[0, 8], [300, 3], [600, 3], [1500, 3]]) {
    let took = 0
    await check(`takes the ${block} along with a server ${ms} ms late`, async () => {
      const went: string[] = []
      for (let i = 0; i < rounds; i++) {
        await arena({ [block]: 1, [tool]: 1 })
        await settled()
        const own = await station(block)
        await tick(5)
        // Late from the moment it breaks: the client sees it gone at once.
        const late = until(() => world.is(own.at, 'air'), 200).then(() => { if (ms) player.command(`dev stall ${ms}`) })
        const began = ticks()
        const error = await own.done().then(() => '', (e) => `${e.name}: ${e.message}`)
        took += ticks() - began
        await late
        const had = inventory.count(block)
        await tick(60)
        if (error || had !== 1) went.push(`${i}: ${error || 'no error'}, ${had} then, ${inventory.count(block)} later`)
      }
      return !went.length || went
    })
    console.log(`     ${(took / rounds).toFixed(1)} ticks each`)
  }
}
// Late while it mines: by its own ticks it has not mined long enough, puts the block back and breaks it later.
for (const ms of [600, 1500]) {
  await check(`takes the furnace along when the server stands still for ${ms} ms while it mines`, async () => {
    const went: string[] = []
    for (let i = 0; i < 6; i++) {
      await arena({ furnace: 1, stone_pickaxe: 1 })
      await settled()
      const own = await station('furnace')
      await tick(5)
      tick(12).then(() => player.command(`dev stall ${ms}`))
      const error = await own.done().then(() => '', (e) => `${e.name}: ${e.message}`)
      const had = inventory.count('furnace')
      await tick(60)
      if (error || had !== 1) went.push(`${i}: ${error || 'no error'}, ${had} then, ${inventory.count('furnace')} later`)
    }
    return !went.length || went
  })
}
await arena()
done()
