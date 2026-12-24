// Crafting from the ground up.
import { arena, check, command, done, error } from './test/check.ts'
import { make } from './lib.ts'

const near = (block: string) => world.find(block, { range: 14 })

await arena({ oak_log: 3, cobblestone: 8, raw_iron: 3, coal: 1 })
await check('a pickaxe out of logs, stone and raw iron', async () => await make('iron_pickaxe') && inventory.count('iron_pickaxe') === 1)
await check('the table and furnace are taken along', async () => !(await near('crafting_table')).length && !(await near('furnace')).length && inventory.count('crafting_table') === 1 && inventory.count('furnace') === 1 || inventory.items().map((i) => `${i.count} ${i.id}`))
await check('says what is missing', () => { const { missing } = inventory.plan({ piston: 2 }, { have: { cobblestone: 64, oak_planks: 6 } }); return missing.redstone === 2 && missing.raw_iron === 2 && Object.keys(missing).length === 2 || missing })
await check('and does not start then', async () => await make('piston', 2) === false)
await check('what the recipe book does not know is laid out by hand', async () => {
  command('recipe take @s *', 'clear @s', 'give @s oak_planks 32', 'give @s crafting_table')
  await until(() => inventory.count('oak_planks') === 32 && inventory.count('crafting_table') === 1, 200)
  const did = await make('oak_door', 6) && await make('stick', 10)
  return did && inventory.count('oak_door') === 6 && inventory.count('stick') === 12 && inventory.count('oak_planks') === 14 || inventory.items().map((i) => `${i.count} ${i.id}`)
})
await check('nothing to craft it of', async () => { const e = await error(() => inventory.craft('diamond_block')); return e.startsWith('NoItem') || e })
await arena()
done()
