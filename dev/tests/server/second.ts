// Another player on the same server: they open the same chest, stand in the way, and hit.
import { arena, check, command, done, settled } from './test/check.ts'

const C = { x: 203, y: 101, z: 201 }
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

/** What is really there, as the server counts it; the client only shows what it was told, or guesses. */
async function counted() {
  command('scoreboard objectives add n dummy', 'execute store result score chest n if items block 203 101 201 container.* iron_ingot',
    'execute store result score I n run clear Tester iron_ingot 0', 'execute store result score they n run clear Second iron_ingot 0', 'scoreboard players set ground n 0',
    'execute as @e[type=item,distance=..30] store result score @s n run data get entity @s Item.count', 'execute as @e[type=item,distance=..30] run scoreboard players operation ground n += @s n')
  await settled()
  command('title @s actionbar ["counted ",{score:{name:"chest",objective:"n"}}," ",{score:{name:"I",objective:"n"}}," ",{score:{name:"they",objective:"n"}}," ",{score:{name:"ground",objective:"n"}}]')
  await until(() => ui.hud().actionbar?.startsWith('counted '), 400)
  const [chest, I, they, ground] = String(ui.hud().actionbar).split(' ').slice(1).map(Number)
  return { chest, I, they, ground, all: chest + I + they + ground }
}

const ALL = 126
for (const [name, puts, most] of [['takes all', false, 999], ['takes 60', false, 60], ['puts all', true, 999], ['puts 60', true, 60]] as const) {
  await check(`${name} while they take from the same chest`, async () => {
    const went: string[] = []
    for (let round = 0; round < 5; round++) {
      // When it puts, 70 of them are its own at first, and the chest has the rest.
      await arena(puts ? { iron_ingot: 70 } : {})
      await place(205, 202)
      command('setblock 203 101 201 chest', ...(puts ? [28, 28] : [10, 11, 12, 13, 14, 15, 16, 17, 18]).map((n, i) => `item replace block 203 101 201 container.${i * 3} with iron_ingot ${n}`))
      await settled()
      const before = await counted()
      psychomodeDev.uses(C)
      await until(() => psychomodeDev.other().items.length, 100)
      await player.interact(C, { menu: true })
      const mine = (puts ? container.put('iron_ingot', most) : container.take('iron_ingot', most)).catch((e) => `${e.name}: ${e.message}`)
      // They reach for the last ones while the script takes from the front.
      for (const slot of puts ? [3, 0] : [24, 21, 18, 12]) { psychomodeDev.clicks(slot); await tick(2) }
      const said = await mine
      container.close()
      await settled()
      await tick(20)
      psychomodeDev.closes()
      await settled()
      const now = await counted(), moved = Math.abs(now.I - before.I), shown = inventory.count('iron_ingot')
      // Without a number nothing may be left to move; with one it goes on until it has that.
      const enough = most < 999 ? moved === most : (puts ? now.I : now.chest) === 0
      const good = before.all === ALL && now.all === ALL && said === moved && shown === now.I && enough
      went.push(`${good ? 'ok' : 'BAD'}: says ${said}, moved ${moved}, shows ${shown}, server ${JSON.stringify(now)}${before.all === ALL ? '' : `, before ${JSON.stringify(before)}`}`)
    }
    console.log(`${name}: ${went.join(' | ')}`)
    return went.every((w) => w.startsWith('ok')) || went
  })
}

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
  // It is soon healed again.
  let lost = 0
  on('hurt', (h) => { lost += h.lost })
  const way = player.goTo({ x: 200, y: 101, z: 212 }, { minutes: 0.5 })
  await until(() => { const p = player.pos(); return Math.hypot(p.x - 200.5, p.z - 206.5) < 2.5 }, 100)
  psychomodeDev.hits()
  await way
  const { z } = player.pos()
  return z > 211 && lost > 0 || [z, lost]
})
psychomodeDev.leaves()
await arena()
done()