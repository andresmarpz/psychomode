// @internals
// @background
// A script that has a menu open is stopped, or a monster comes. Nothing gets lost, and the player's own menu stays.
import { arena, check, command, done, settled } from './test/check.ts'

const at = (x: number, y: number, z: number) => ({ x, y, z })
const chest = at(200, 101, 203)
const mc = java.type('net.minecraft.client.Minecraft').getInstance(), KeyMapping = java.type('net.minecraft.client.KeyMapping')
const lying = () => world.entities({ type: 'item', range: 20 }).length
/** The arena with a chest that has 5 diamonds, and an inventory without room for them. */
async function set(full: boolean) {
  scripts.stop('guard')
  scripts.stop('test/holds')
  await arena()
  command('gamerule spawn_mobs false', 'difficulty normal', 'time set midnight', 'setblock 200 101 203 chest{Items:[{Slot:4b,id:"diamond",count:5}]}')
  if (full) for (let i = 0; i < 36; i++) command(`item replace entity @s ${i < 9 ? `hotbar.${i}` : `inventory.${i - 9}`} with ${i ? 'cobblestone 64' : 'iron_sword'}`)
  else command('give @s iron_sword')
  await settled()
  await until(() => world.is(chest, 'chest') && inventory.count('iron_sword') && (!full || inventory.count('cobblestone') === 35 * 64), 60)
}
async function holding(slot: number, wait = 400) {
  scripts.run('test/holds', { ...chest, slot, wait })
  if (!(await until(() => container.state(), 100))) throw new Error('the chest did not open')
  await tick(10)
}
/** How many diamonds there are, in the chest and the inventory. */
async function diamonds() {
  await tick(10)
  await player.interact(chest, { menu: true })
  const n = container.state()!.items.filter((i) => i.id === 'diamond').reduce((a, i) => a + i.count, 0) + inventory.count('diamond')
  container.close()
  return n
}
const closed = async (ticks: number) => { const from = clock(); await until(() => !container.state(), ticks); return container.state() ? 'open' : clock() - from }
const clock = () => ticks()

await check('a script that is stopped closes its chest', async () => {
  await set(false)
  await holding(-1)
  scripts.stop('test/holds')
  const took = await closed(20)
  return took !== 'open' || took
})
await check('one that ends leaves it for the next', async () => {
  await set(false)
  await holding(-1, 0)
  const open = container.state()
  container.close()
  return open?.script === true || open
})
await check('with a full inventory nothing is lost when it is stopped', async () => {
  await set(true)
  await holding(4)
  scripts.stop('test/holds')
  await closed(20)
  const n = await diamonds()
  return n === 5 && !lying() || [n, lying()]
})
await check('nor when the guard comes, which closes the chest at once and fights', async () => {
  await set(true)
  await holding(4)
  scripts.run('guard')
  await tick(5)
  command('summon zombie 200 101 197')
  if (!(await until(() => world.entities({ hostile: true, range: 5 }).length, 200))) return 'the zombie did not come'
  const took = await closed(100)
  const won = await until(() => !world.entities({ hostile: true, range: 30 }).length, 600)
  scripts.stop('guard')
  const n = await diamonds(), drops = world.entities({ type: 'item', range: 20 }).filter((e) => ['diamond', 'cobblestone', 'iron_sword'].includes(e.item!.id)).length
  return took !== 'open' && took <= 10 && won && n === 5 && !drops || [took, won, n, drops, player.state().health]
})
await check('the guard leaves a chest alone that the player opened', async () => {
  await set(false)
  scripts.run('guard')
  await player.look({ x: 200.5, y: 101.5, z: 203.5 })
  const key = java.get(mc.options.keyUse, 'key')
  KeyMapping.click(key)
  KeyMapping.set(key, true)
  await tick(3)
  KeyMapping.set(key, false)
  if (!(await until(() => container.state(), 40))) return 'the player could not open it'
  command('summon zombie 200 101 198')
  await settled()
  await until(() => world.entities({ hostile: true, range: 4 }).length, 100)
  await tick(40)
  const open = container.state()
  command('kill @e[type=zombie]')
  container.close()
  return open?.script === false || open
})
await check('a lectern of its own is closed when the hands are needed', async () => {
  await set(false)
  command('setblock 200 101 203 lectern[facing=north,has_book=true]{Book:{id:"writable_book",count:1,components:{writable_book_content:{pages:["a"]}}}}', 'setblock 202 101 201 dirt')
  await until(() => world.is(chest, 'lectern') && world.is(at(202, 101, 201), 'dirt'), 60)
  await player.interact(chest, { menu: true })
  const open = container.state()
  const said = await Promise.race([player.mine(at(202, 101, 201)).then(() => 'done', (e) => e.message), tick(100).then(() => 'waits')])
  container.close()
  return open?.type === 'lectern' && open.script && said === 'done' || [open, said]
})
/** A fight of the guard at 9 health, too hungry to sprint: how it ended, how long it took, and how long the weapon was ready beside a foe. */
async function fight(...foes: string[]) {
  scripts.stop('guard')
  await arena({ iron_sword: 1, bread: 8 })
  command('gamerule spawn_mobs false', 'difficulty normal', 'time set midnight', 'effect give @s hunger 20 200')
  if (!(await until(() => player.state().food <= 6, 300))) throw new Error('it did not get hungry')
  command('effect clear @s', 'damage @s 11')
  await settled()
  scripts.run('guard')
  await tick(5)
  command(...foes.map((f) => `summon ${f}`))
  const near = () => world.entities({ hostile: true, range: 40 })
  if (!(await until(() => near().length >= foes.length, 100))) throw new Error('they did not come')
  const from = clock()
  let idle = 0, worst = 0
  while (near().length && !player.state().dead && clock() - from < 600) {
    idle = player.state().attack >= 0.95 && near()[0]?.distance < 3 ? idle + 1 : 0
    worst = Math.max(worst, idle)
    await tick()
  }
  scripts.stop('guard')
  return { won: !player.state().dead && !near().length, took: clock() - from, worst }
}
await check('the guard strikes whoever is in reach, not only the one it began with', async () => {
  const fights: Awaited<ReturnType<typeof fight>>[] = []
  for (let i = 0; i < 3; i++) fights.push(await fight('zombie 203 101 203', 'zombie 197 101 204'))
  return fights.every((f) => f.won && f.worst <= 10) || fights
})
await check('and gets to a skeleton that backs off', async () => {
  const f = await fight('skeleton 206 101 206')
  return f.won && f.took < 100 || f
})
/** A zombie over a trench, too far to strike and near enough to count: what the guard does, and the job below it. */
async function across(items: Record<string, number>) {
  scripts.stop('guard')
  await arena(items)
  command('gamerule spawn_mobs false', 'difficulty normal', 'time set midnight', 'fill 202 96 185 203 100 215 air', 'tp @s 199.9 101 200.5 -90 0')
  await settled()
  scripts.run('guard')
  await tick(5)
  command('summon zombie 204.5 101 200.5 {IsBaby:0b,NoAI:1b}')
  const near = () => world.entities({ hostile: true, range: 40 })
  const fights = await until(() => scripts.list().some((s) => s.name === 'guard' && s.status === 'Fighting'), 100)
  let done = false
  player.goTo(at(199, 101, 203)).then(() => { done = true }, () => {})
  await until(() => done, 400)
  // With a bow the zombie has to be shot by then, or soon after.
  if (items.bow) await until(() => !near().length, 200)
  scripts.stop('guard')
  return { fights: !!fights, done, left: near().length, health: player.state().health }
}
await check('a zombie that cannot come does not keep the guard from the job for ever', async () => {
  const f = await across({ iron_sword: 1 })
  return f.fights && f.done && f.left === 1 && f.health === 20 || f
})
await check('with a bow it shoots that one', async () => {
  const f = await across({ iron_sword: 1, bow: 1, arrow: 16 })
  return f.fights && f.done && !f.left && f.health === 20 || f
})
await check('and gets away from a drop before anyone can throw it down', async () => {
  scripts.stop('guard')
  await arena({ iron_sword: 1, bread: 8 })
  // The floor ends at x 216, but other tests may have left ground beyond it, and then there is no drop.
  command('gamerule spawn_mobs false', 'difficulty normal', 'time set midnight', 'fill 216 90 185 225 131 215 air', 'tp @s 213.5 101 200.5 90 0')
  await settled()
  if (![216, 220, 225].every((x) => [97, 100].every((y) => world.is({ x, y, z: 200 }, 'air')))) return 'there is no drop'
  // With data of their own they come without a spear.
  scripts.run('guard')
  await tick(5)
  command('summon zombie 209 101 198 {IsBaby:0b}', 'summon zombie 209 101 203 {IsBaby:0b}')
  const near = () => world.entities({ hostile: true, range: 40 })
  if (!(await until(() => near().length >= 2, 100))) return 'they did not come'
  const from = clock()
  const inside = await until(() => player.pos().x < 212.5 || player.pos().x > 215, 60) && player.pos().x < 212.5, took = clock() - from
  let most = 0
  await until(() => { most = Math.max(most, player.pos().x); return !near().length || player.state().dead || player.pos().y < 100 }, 600)
  scripts.stop('guard')
  return inside && !near().length && player.pos().y >= 101 || [inside, took, most, near().length, player.pos(), player.state().health]
})
await check('a background script that has moved leaves a diver alone', async () => {
  await arena()
  scripts.run('test/borrows')
  if (!(await until(() => scripts.list().some((s) => s.name === 'test/borrows' && s.status === 'done'), 200))) return 'it did not take its step'
  command('fill 197 96 197 203 100 203 water', 'tp @s 200.5 96 200.5')
  await until(() => player.state().inWater && player.pos().y < 96.5, 60)
  await tick(200)
  const { y } = player.pos(), { air, health } = player.state()
  scripts.stop('test/borrows')
  command('tp @s 210.5 101 200.5')
  await settled()
  return y < 96.5 && air < 150 && health === 20 || [y, air, health]
})
scripts.stop('guard')
await arena()
done()
