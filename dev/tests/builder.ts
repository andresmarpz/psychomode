// @background
// What stands in the way of a schematic stays, unless the player wants it gone; chests stay always.
// Needs a schematic in the schematics folder, and does nothing without one.
import { arena, check, command, done } from './test/check.ts'

const [file] = schematic.files()
if (!file) console.log('no schematic to test with')
else {
  const at = { x: 192, y: 101, z: 192 }
  const plan = await schematic.open({ file, at })
  const low = () => schematic.todo(plan, { limit: 1000 }).blocks.filter((b: any) => b.kind === 'missing' && b.y < 106 && !/water|lava/.test(b.block))
  for (const clear of ['no', 'yes'] as const) {
    await arena({ diamond_pickaxe: 1, dirt: 64 })
    const [chest, stone] = low()
    const is = (p: Pos, id: string) => world.is(p, id)
    command(`setblock ${chest.x} ${chest.y} ${chest.z} barrel`, `setblock ${stone.x} ${stone.y} ${stone.z} gold_block`)
    await until(() => is(chest, 'barrel') && is(stone, 'gold_block'), 60)
    scripts.run('schematic', { file, at, clear, craft: false })
    await until(() => clear === 'yes' && !is(stone, 'gold_block'), 300)
    await tick(60)
    const state = scripts.list().find((s: any) => s.name === 'schematic')
    scripts.stop('schematic')
    await check(`clear ${clear}: the barrel stays`, () => is(chest, 'barrel') || world.block(chest))
    await check(`clear ${clear}: the other block ${clear === 'yes' ? 'goes' : 'stays'}`, () => is(stone, 'gold_block') === (clear === 'no') || [world.block(stone), state])
  }
}
done()