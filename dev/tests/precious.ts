// Nothing that the player cares about is used up: not by crafting, by the recipe book or by hand, and not in a furnace.
import { arena, check, command, done, error, settled } from './test/check.ts'
import { make, smelt } from './lib.ts'

const have = () => inventory.items().map((i) => `${i.slot}: ${i.count} ${i.id}${i.name ? ' named' : ''}${i.enchantments ? ' enchanted' : ''}${i.durability !== undefined ? ` (${i.durability} left)` : ''}${i.contents ? ` with ${i.contents.length} in it` : ''}`)
const slot0 = () => JSON.stringify(inventory.items().find((i) => i.slot === 0) ?? null)

/** Only these, in this order from the first slot on, and the recipe book taught or not. */
async function holds(items: string[], learned: boolean) {
  command('clear @s', ...items.map((i) => `give @s ${i}`))
  await settled()
  command(`recipe ${learned ? 'give' : 'take'} @s *`)
  await settled()
  await tick(5)
}

const CASES = [
  { why: 'named', of: 'oak_planks', precious: 'oak_planks[custom_name="Keep"] 2', plain: 'oak_planks 2', with: [], makes: 'stick' },
  { why: 'enchanted', of: 'fishing_rod', precious: 'fishing_rod[enchantments={unbreaking:3}]', plain: 'fishing_rod', with: ['carrot'], makes: 'carrot_on_a_stick' },
  { why: 'damaged', of: 'fishing_rod', precious: 'fishing_rod[damage=10]', plain: 'fishing_rod', with: ['carrot'], makes: 'carrot_on_a_stick' },
  { why: 'filled', of: 'chest', precious: 'chest[container=[{slot:0,item:{id:"diamond",count:5}}]]', plain: 'chest', with: ['minecart'], makes: 'chest_minecart' },
  { why: 'marked', of: 'oak_planks', precious: 'oak_planks[custom_data={key:1}] 2', plain: 'oak_planks 2', with: [], makes: 'stick' },
]

await arena()
for (const learned of [true, false]) {
  const way = learned ? 'learned' : 'not learned'
  for (const c of CASES) {
    await holds([c.precious, ...c.with], learned)
    let was = slot0()
    await check(`${way}: refuses when the only ${c.of} is ${c.why}`, async () => {
      const e = await error(() => inventory.craft(c.makes))
      await settled()
      await tick(5)
      return e === `NoItem: the only ${c.of} is ${c.why}` && slot0() === was && !inventory.count(c.makes) || [e, have()]
    })
    await holds([c.precious, c.plain, ...c.with], learned)
    was = slot0()
    await check(`${way}: takes the plain ${c.of} beside the ${c.why} one`, async () => {
      await inventory.craft(c.makes)
      await settled()
      await tick(5)
      // What is left: the precious one as it was, and what was made.
      return slot0() === was && inventory.count(c.makes) > 0 && inventory.count(c.of) === (c.of === 'oak_planks' ? 2 : 1) || have()
    })
  }
}

await holds(['oak_log[custom_name="Keep"] 3', 'oak_log 2', 'fishing_rod[damage=10]'], true)
await check('counts only plain ones when asked to', () => {
  const n = [inventory.count('oak_log'), inventory.count('oak_log', { plain: true }), inventory.count('fishing_rod'), inventory.count('fishing_rod', { plain: true }), inventory.count('*', { plain: true })]
  return n.join() === '5,2,1,0,2' || n
})
await holds(['oak_log[custom_name="Keep"]'], true)
await check('a plan does not count a named log', () => {
  const { missing } = inventory.plan({ oak_planks: 4 })
  return Object.keys(missing).length > 0 || missing
})
await check('and make gives false', async () => await make('oak_planks', 4) === false && inventory.count('oak_log') === 1 || have())

const furnace = async (items: string[]) => {
  await arena()
  command('setblock 203 101 200 furnace')
  await holds(items, true)
  await until(() => world.is({ x: 203, y: 101, z: 200 }, 'furnace'), 40)
}
await furnace(['raw_iron[custom_name="Keep"]', 'coal'])
let was = slot0()
await check('does not cook a named one', async () => {
  const e = await error(() => smelt('raw_iron', 1))
  return e === 'NoItem: the only raw_iron is named' && slot0() === was && !inventory.count('iron_ingot') || [e, have()]
})
await furnace(['raw_iron[custom_name="Keep"]', 'raw_iron', 'coal'])
was = slot0()
await check('cooks the plain one beside it', async () => {
  const n = await smelt('raw_iron', 2)
  return n === 1 && slot0() === was && inventory.count('iron_ingot') === 1 || [n, have()]
})
await furnace(['oak_planks[custom_name="Keep"] 2', 'sand'])
was = slot0()
await check('does not burn named planks', async () => {
  const e = await error(() => smelt('sand', 1))
  return e.startsWith('NoItem') && slot0() === was && !inventory.count('glass') || [e, have()]
})
await furnace(['wooden_axe[enchantments={efficiency:2}]'])
was = slot0()
await check('puts no enchanted axe into a furnace by its name', async () => {
  const at = { x: 203, y: 101, z: 200 }
  await player.goTo(at, { touch: true })
  await player.interact(at, { menu: true })
  const n = [await container.put('wooden_axe', 1, { slot: 1 }), await container.put('wooden_axe')]
  container.close()
  await settled()
  return n.join() === '0,0' && slot0() === was || [n, have()]
})

command('recipe give @s *')
await arena()
done()
