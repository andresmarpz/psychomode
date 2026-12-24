// Names that the game does not have are errors that help, wherever a script gives one.
import { arena, check, done, error, settled, command } from './test/check.ts'

await arena({ dirt: 3 })
command('setblock 202 101 200 oak_log'); await settled()
const log = { x: 202, y: 101, z: 200 }
const says = (name: string, fn: () => unknown, ...parts: string[]) => check(name, async () => { const e = await error(async () => fn()); return e.startsWith('TypeError') && parts.every((p) => e.includes(p)) || e })

await says('a block', () => world.is(log, 'oak_logg'), 'no block', '"oak_log"')
await says('one in a list', () => world.is(log, ['oak_log', 'oak_logg']), '"oak_logg" is no block')
await says('a block to find', () => world.find('dimond_ore'), '"diamond_ore"')
await says('a block to place', () => player.place({ x: 201, y: 101, z: 201 }, 'dirrt'), '"dirt"')
await says('a property', () => world.is(log, 'oak_log[facing=up]'), 'no property "facing"', 'axis')
await says('a value', () => world.find('wheat[age=9]'), 'never "9"', '7')
await says('a property of none of many', () => world.is(log, '*_log[age=1]'), 'no property "age"')
await says('an item where a block goes', () => world.find('potato'), 'its block is "potatoes"')
await says('a block where an item goes', () => inventory.count('potatoes'), 'its item is "potato"')
await says('an item', () => inventory.count('dimond'), '"diamond"')
await says('an item to hold', () => player.hold('dimond'), '"diamond"')
await says('an item to plan', () => inventory.plan({ dimond: 1 }), '"diamond"')
await says('an item to ask about', () => inventory.about('dimond'), '"diamond"')
await says('an item seen in chests', () => memory.chests({ item: 'dimond' }), '"diamond"')
await says('an entity', () => world.entities({ type: 'zombi' }), '"zombie"')
await check('what may match nothing is no error', async () => world.is(log, '*_nothing') === false && world.is(log, '#nothing') === false && inventory.count(['*_nothing', '#nothing']) === 0 && !world.entities({ type: '*_nothing' }).length)
await check('and right names are as before', async () => world.is(log, 'oak_log') && world.is(log, 'minecraft:oak_log') && world.is(log, 'oak_log[axis=y]') && !world.is(log, 'oak_log[axis=x]') && world.is(log, '*_log[axis=y]') && world.is(log, ['dirt', '#logs']) && inventory.count('minecraft:dirt') === 3 && inventory.count(['dirt', 'stone']) === 3)
done()
