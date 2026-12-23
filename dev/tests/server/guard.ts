// Whether the guard still fights and eats on a server far away, and while a menu is open.
// @background
import { arena, check, command, done, settled } from './test/check.ts'

const hp = () => player.state().health
const foes = () => world.entities({ hostile: true, range: 30 })
async function night(items: Record<string, number>) {
  scripts.stop('guard')
  scripts.stop('test/opens')
  await arena(items)
  command('gamerule spawn_mobs false', 'difficulty normal', 'time set midnight')
  await settled()
}
/** What happens until the foes are gone, it is nearly dead, or the time is up. */
async function watch(most: number, least = 0) {
  const from = ticks(), had = inventory.count('bread')
  let low = 20
  await until(() => { low = Math.min(low, hp()); return !foes().length || low <= least || player.state().dead }, most)
  return { ticks: ticks() - from, left: foes().map((e) => `${e.type} ${e.distance.toFixed(1)}`), lowest: low, health: hp(), ate: had - inventory.count('bread'), dead: player.state().dead }
}

for (const [name, mobs] of Object.entries({ 'two zombies': ['zombie 206 101 206', 'zombie 194 101 206'], 'a skeleton': ['skeleton 200 101 211'], 'a creeper': ['creeper 200 101 210'], 'a spider and a zombie': ['spider 207 101 200', 'zombie 200 101 207'] })) {
  await night({ iron_sword: 1, bread: 8 })
  scripts.run('guard')
  await tick(10)
  command(...mobs.map((m) => `summon ${m}`))
  await settled()
  const r = await watch(900)
  console.log(`${name}: ${JSON.stringify(r)}`)
  await check(`beats ${name}`, () => !r.left.length && !r.dead || r)
}

await night({ iron_sword: 1, bread: 8 })
await check('backs off and eats when hurt', async () => {
  command('effect give @s hunger 5 200')
  await settled()
  await tick(104)
  command('effect clear @s', 'damage @s 11')
  await settled()
  const before = [hp(), player.state().food]
  scripts.run('guard')
  await tick(5)
  command('summon zombie 203 101 203')
  await settled()
  const r = await watch(900)
  await until(() => hp() > r.health, 200)
  return r.ate > 0 && !r.dead && !r.left.length || [before, r]
})

// ---------- with a menu open: it is stopped at 6 health, before the zombie kills it ----------
async function attacked() {
  command('summon zombie 200 101 205')
  await settled()
  const r = await watch(400, 6)
  const menu = container.state()?.type ?? null
  command('kill @e[type=zombie]')
  container.close()
  await settled()
  return [r, menu] as const
}
async function chest() {
  await night({ iron_sword: 1, bread: 8 })
  command('setblock 203 101 201 chest')
  await settled()
  scripts.run('guard')
  scripts.run('test/opens', { x: 203, y: 101, z: 201 })
  if (!(await until(() => container.state(), 100))) throw new Error('the chest did not open')
  // A second one may be on its way.
  await tick(40)
}
await check('fights while another script has a chest open', async () => {
  await chest()
  const [r, menu] = await attacked()
  return !r.left.length && r.lowest > 6 || [r, `menu ${menu}`]
})
await check('fights when a script was stopped with its chest open', async () => {
  await chest()
  scripts.stop('test/opens')
  await tick(20)
  const [r, menu] = await attacked()
  return !r.left.length && r.lowest > 6 || [r, `menu ${menu}`]
})
scripts.stop('guard')
await arena()
done()
