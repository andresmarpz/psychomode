// @background
// What stands in the way of a schematic stays, unless the player wants it gone; chests stay always. Then a whole hut,
// of dev/schematics.mjs, from what is in the inventory.
import { arena, check, command, done } from './test/check.ts'

const file = 'hut.nbt', at = { x: 192, y: 101, z: 192 }
const plan = await schematic.open({ file, at })
const job = () => scripts.list().find((s) => s.name === 'schematic')
const low = () => schematic.todo(plan, { limit: 1000 }).blocks.filter((b) => b.kind === 'missing' && b.y < 106)
for (const clear of ['no', 'yes'] as const) {
  await arena({ diamond_pickaxe: 1, dirt: 64 })
  const [chest, stone] = low()
  const is = (p: Pos, id: string) => world.is(p, id)
  command(`setblock ${chest.x} ${chest.y} ${chest.z} barrel`, `setblock ${stone.x} ${stone.y} ${stone.z} gold_block`)
  await until(() => is(chest, 'barrel') && is(stone, 'gold_block'), 60)
  scripts.run('schematic', { file, at, clear, craft: false })
  await until(() => clear === 'yes' && !is(stone, 'gold_block'), 300)
  await tick(60)
  const state = job()
  scripts.stop('schematic')
  await check(`clear ${clear}: the barrel stays`, () => is(chest, 'barrel') || world.block(chest))
  await check(`clear ${clear}: the other block ${clear === 'yes' ? 'goes' : 'stays'}`, () => is(stone, 'gold_block') === (clear === 'no') || [world.block(stone), state])
}

await arena({ ...plan.materials, diamond_pickaxe: 1, diamond_axe: 1, diamond_shovel: 1, dirt: 64 })
scripts.run('schematic', { file, at, clear: 'yes', craft: false })
await until(() => !['running', 'waiting', 'paused'].includes(job()?.state ?? ''), 3000)
const state = job()
scripts.stop('schematic')
await check('builds a hut, and leaves nothing else standing', () => {
  const { left, blocks } = schematic.todo(plan)
  return left === 0 && state?.state === 'done' || [state, left, blocks.slice(0, 8)]
})
await check('without getting hurt', () => player.state().health === 20 || player.state().health)
done()
