// Menus, items, signs, books, what the server shows, and events.
// @background
import { arena, check, command, done, error } from './test/check.ts'
import { fish, fly, rest, ride } from './lib.ts'

await arena({ iron_sword: 1, lapis_lazuli: 10, writable_book: 1, oak_sign: 1, stone: 4 })
command('xp set @s 40 levels', 'give @s potion[potion_contents="strong_healing"]', 'give @s shulker_box[container=[{slot:0,item:{id:"stone",count:5}}]]')
const item = (id: string) => inventory.items().find((i) => i.id === id)
await until(() => item('potion') && item('shulker_box') && player.state().level === 40, 60)
await check('a potion and a filled box', () => item('potion')?.potion === 'strong_healing' && item('shulker_box')?.contents?.[0].count === 5 || inventory.items())
await check('about an item', () => { const a = inventory.about('coal'); const b = inventory.about('iron_helmet'); return a.fuel === true && a.stack === 64 && b.worn === 'head' && b.durability === 165 && inventory.about('bread').food === 5 || [a, b] })
await check('no such item', async () => { const e = await error(() => inventory.about('nothing')); return e.startsWith('TypeError') && e.includes('no item') || e })

command('setblock 202 101 200 anvil', 'setblock 202 101 202 enchanting_table', 'setblock 198 101 202 stonecutter')
await tick(5)
await check('names a sword in an anvil', async () => {
  await player.interact({ x: 202, y: 101, z: 200 }, { menu: true })
  await container.put('iron_sword', 1, { slot: 0 })
  container.rename('Fang')
  await until(() => container.state()!.items.some((i) => i.slot === 2), 20)
  const { cost } = container.state()!
  await container.take(2)
  container.close()
  return cost === 1 && item('iron_sword')?.name === 'Fang' || [cost, item('iron_sword')]
})
await check('enchants it', async () => {
  await player.interact({ x: 202, y: 101, z: 202 }, { menu: true })
  await container.put(item('iron_sword')!.slot, 1, { slot: 0 })
  await container.put('lapis_lazuli', 3, { slot: 1 })
  await until(() => (container.state()!.choices![0] as any).cost > 0, 20)
  const choice = container.state()!.choices![0] as any
  container.button(0)
  await until(() => container.state()!.items.some((i) => i.slot === 0 && i.enchantments), 60)
  await container.take(0)
  container.close()
  await until(() => item('iron_sword')?.enchantments, 60)
  return choice.enchantment in (item('iron_sword')!.enchantments ?? {}) || [choice, item('iron_sword')]
})
await check('cuts stone', async () => {
  await player.interact({ x: 198, y: 101, z: 202 }, { menu: true })
  await container.put('stone', 4, { slot: 0 })
  await tick(3)
  const i = (container.state()!.choices as string[]).indexOf('stone_bricks')
  container.button(i)
  await until(() => container.state()!.items.some((s) => s.slot === 1), 20)
  await container.take(1)
  container.close()
  return inventory.count('stone_bricks') > 0 || i
})
await check('writes on a sign and reads it', async () => {
  const at = { x: 200, y: 101, z: 203 }
  if (await player.place(at, 'oak_sign') !== true) return 'place does not give true'
  await tick(5)
  await player.write(at, ['Hello', '', 'World'])
  await tick(3)
  return world.sign(at)!.front.join('|') === 'Hello||World|' && world.sign({ x: 200, y: 101, z: 210 }) === null || world.sign(at)
})
await check('writes a book and reads it', async () => {
  player.hold('writable_book')
  inventory.write(player.state().slot, ['one', 'two'], 'Tales')
  await until(() => inventory.count('written_book') > 0, 20)
  const b = inventory.read(item('written_book')!.slot)
  return b?.title === 'Tales' && b.pages.join() === 'one,two' || b
})
await check('a line of sight', () => { const r = world.ray({ x: 202.5, y: 103, z: 200.5 }, { x: 202.5, y: 99, z: 200.5 }); return r?.block === 'anvil' && r.state === 'anvil[facing=north]' && r.face === 'up' && world.ray({ x: 200, y: 110, z: 200 }, { x: 201, y: 110, z: 200 }) === null || r })
await check('heights and the world', () => world.height(210, 210) === 101 && world.info().server === null && world.info().minY === -64 || [world.height(210, 210), world.info()])
await check('what the server shows', async () => {
  command('bossbar add test "Big One"', 'bossbar set test players @s', 'bossbar set test value 50', 'scoreboard objectives add t dummy "Points"', 'scoreboard objectives setdisplay sidebar t', 'scoreboard players set Bob t 7', 'title @s title "Hey"')
  let bar = ''
  on('actionbar', (e) => { bar = e.text })
  command('title @s actionbar "low"')
  // The bar takes a moment to fill.
  await until(() => { const h = ui.hud(); return h.bosses[0]?.progress > 0.4 && h.sidebar && h.title && h.actionbar === 'low' }, 60)
  const h = ui.hud()
  command('bossbar remove test', 'scoreboard objectives remove t')
  return h.bosses[0]?.name === 'Big One' && h.bosses[0].progress > 0.4 && h.sidebar?.title === 'Points' && h.sidebar.lines[0].text === 'Bob' && h.sidebar.lines[0].score === 7 && h.title === 'Hey' && h.actionbar === 'low' || h
})
await check('hears of a block that changes', async () => {
  const seen: any[] = []
  const stop = on('block', (e) => { seen.push(e) })
  command('setblock 205 101 205 oak_log[axis=x]')
  await tick(6)
  command('setblock 205 101 205 gold_block')
  await tick(6)
  stop()
  const is = (o: any, block: string, state = block) => o.block === block && o.state === state
  const [log, gold] = seen.filter((e) => e.x === 205 && e.z === 205)
  return is(log, 'oak_log', 'oak_log[axis=x]') && is(log.before, 'air') && is(gold, 'gold_block') && is(gold.before, 'oak_log', 'oak_log[axis=x]') || seen
})

await arena({ diamond_sword: 1, netherite_ingot: 1, netherite_upgrade_smithing_template: 1, nether_wart: 1, blaze_powder: 1 })
command('give @s potion[potion_contents="water"]', 'setblock 202 101 200 smithing_table', 'setblock 202 101 202 brewing_stand')
await tick(5)
await check('makes netherite of diamond', async () => {
  await player.interact({ x: 202, y: 101, z: 200 }, { menu: true })
  await container.put('netherite_upgrade_smithing_template', 1, { slot: 0 })
  await container.put('diamond_sword', 1, { slot: 1 })
  await container.put('netherite_ingot', 1, { slot: 2 })
  await until(() => container.state()!.items.some((i) => i.slot === 3), 20)
  await container.take(3)
  container.close()
  return inventory.count('netherite_sword') === 1 || inventory.items()
})
await check('brews', async () => {
  await player.interact({ x: 202, y: 101, z: 202 }, { menu: true })
  await container.put('blaze_powder', 1, { slot: 4 })
  await container.put('potion', 1, { slot: 0 })
  await container.put('nether_wart', 1, { slot: 3 })
  await tick(20)
  const { progress, fuel } = container.state()!
  await until(() => container.state()!.items[0]?.potion === 'awkward', 420)
  await container.take(0)
  container.close()
  return progress! > 0 && progress! < 0.2 && fuel === 19 && item('potion')?.potion === 'awkward' || [progress, fuel, inventory.items()]
})

await arena({ elytra: 1, firework_rocket: 20 })
await check('flies there and lands unharmed', async () => {
  const there = await fly({ x: 200, z: 330 })
  const s = player.state()
  return there && s.health === 20 || [there, s.at, s.health, s.dead]
})

await arena({ oak_boat: 1 })
command('fill 187 100 187 213 100 213 water', 'setblock 200 100 200 stone')
await tick(10)
await check('rides a boat and gets off', async () => {
  command('summon oak_boat 201.5 101 200.5')
  await until(() => world.entities({ type: 'oak_boat' }).length > 0, 200)
  await tick(15)
  await player.interact(world.entities({ type: 'oak_boat' })[0])
  if (!(await until(() => player.state().riding, 20))) return 'not in the boat'
  const there = await ride({ x: 209, z: 209 }, { within: 3 })
  const { x, z } = player.pos()
  await player.press('sneak', 3)
  await tick(3)
  return there && player.state().riding === null || [there, x, z, player.state().riding?.type]
})

await arena({ fishing_rod: 1 })
command('fill 195 98 204 205 100 212 water')
await tick(10)
await check('fishes', async () => { const n = await fish(1); return n === 1 && inventory.items().length > 1 || [n, inventory.items()] })

await arena()
command('setblock 203 101 203 red_bed[part=foot,facing=south]', 'setblock 203 101 204 red_bed[part=head,facing=south]')
await tick(5)
await check('nobody sleeps by day', async () => await rest() === false)
// It sees the bed from there, but nobody can sleep in one that far away.
await check('sleeps through the night', async () => {
  let said = ''
  const stop = on('actionbar', (e) => { said = e.text })
  command('gamerule advance_time true', 'time set 14000', 'tp @s 199.8 101 200.5')
  await until(() => world.time().dark && player.pos().x < 200, 60)
  const slept = await rest()
  await until(() => !world.time().dark, 60)
  command('gamerule advance_time false')
  stop()
  return slept && !world.time().dark || [slept, said, world.time(), player.pos()]
})
await arena()
done()
