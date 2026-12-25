// Which stacks count as plain: as their item is made. Only the game knows what an item comes with, so only it can tell.
import { arena, check, command, done, settled } from './test/check.ts'

// Each with a component of its own kind: a container, a place on the body, what a right click or death does with it.
const made = ['furnace', 'chest', 'iron_axe', 'iron_helmet', 'shield', 'white_carpet', 'totem_of_undying', 'elytra', 'bundle', 'shulker_box']
// What a potion holds is not asked: it always holds something.
const brew = 'potion[potion_contents={potion:"strong_healing"}]'
// The same items with something put on them.
const more = [
  'shulker_box[container=[{slot:0,item:{id:"stone",count:5}}]]',
  'bundle[bundle_contents=[{id:"stone",count:5}]]',
  'chest[custom_name="Loot"]',
  'iron_axe[enchantments={sharpness:3}]',
  'iron_helmet[damage=5]',
]

await arena()
command(...[...made, brew, ...more].map((item) => `give @s ${item}`))
await settled()

const counted = (plain: boolean) => Object.fromEntries([...made, 'potion'].map((id) => [id, inventory.count(id, { plain })]))
const odd = more.map((item) => item.split('[')[0])
const expected = (plain: boolean) => Object.fromEntries([...made, 'potion'].map((id) => [id, plain || !odd.includes(id) ? 1 : 2]))
const same = (plain: boolean) => JSON.stringify(counted(plain)) === JSON.stringify(expected(plain)) || counted(plain)

await check('every stack is counted by its name', () => same(false))
await check('as their item is made they are plain, with something put on them not', () => same(true))
await arena()
done()
