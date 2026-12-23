// @name Librarian roller
// @description Breaks and places the lecterns within reach until a librarian sells the book, then buys once to keep it.
// @param book text mending The enchantment
// @param level number 1 Its lowest level
// @param price number 64 The most emeralds it may cost
// @param rolls number 500 Gives up after so many
import { pickUp } from './lib.ts'

interface Station { villager: Entity; lectern: Pos; since: number }

const lecterns = await world.find('lectern', { range: 6, limit: 8 })
if (!lecterns.length) throw new Error('Stand within reach of a lectern and its villager')
const villagers = world.entities({ type: 'villager', range: 8 }).filter((v) => !v.baby)
let stations: Station[] = []
for (const lectern of lecterns) {
  const [villager] = villagers
    .filter((v) => (v.profession === 'librarian' || v.profession === 'none') && !stations.some((s) => s.villager.uuid === v.uuid))
    .sort((a, b) => Math.hypot(a.x - lectern.x, a.z - lectern.z) - Math.hypot(b.x - lectern.x, b.z - lectern.z))
  if (villager) stations.push({ villager, lectern, since: ticks() })
}
if (!stations.length) throw new Error('No villager without a job, and no librarian, is near')

const job = (s: Station) => world.entity(s.villager)?.profession
const wanted = (t: Trade) => (t.result.enchantments?.[args.book] ?? 0) >= args.level && t.cost.count <= args.price
const spot = player.state().block
let rolls = 0, lately = ticks()

async function takeLectern(s: Station) {
  await player.mine(s.lectern)
  s.since = ticks()
  if (await until(() => inventory.count('lectern') > 0, 15)) return
  await pickUp('lectern', 5)
  // Back out of the lectern's place, before the villager leaves through it.
  await player.goTo(spot)
}

/** Does the next thing at a station, if there is one to do. Returns the trade once it is kept. */
async function step(s: Station): Promise<Trade | null> {
  const placed = world.is(s.lectern, 'lectern')
  if (job(s) !== 'librarian') {
    if (placed) {
      if (ticks() - s.since > 240) await takeLectern(s)
    } else if (job(s) === 'none' && inventory.count('lectern')) {
      await player.place(s.lectern, 'lectern')
      s.since = ticks()
    }
    return null
  }
  if (!placed) return null
  await player.interact(s.villager, { menu: true })
  const { trades = [], xp = 0 } = container.state() ?? {}
  if (!trades.length) return null
  rolls++
  lately = ticks()
  const hit = trades.find(wanted)
  if (hit || xp > 0) {
    if (hit && !xp) {
      // The cheapest trade that can be paid fixes his offers for good.
      const pays = (i: Item | null) => !i || inventory.count(i.id) >= i.count
      const cheap = trades.filter((t) => pays(t.cost) && pays(t.cost2)).sort((a, b) => a.cost.count - b.cost.count)[0]
      if (cheap) await container.trade(cheap.index)
      else ui.toast('Librarian roller', 'Found it, but nothing can be paid. Leave his lectern where it is!')
    }
    container.close()
    stations = stations.filter((o) => o !== s)
    return hit ?? null
  }
  container.close()
  await tick(2)
  // The last one keeps his job.
  if (rolls < args.rolls) await takeLectern(s)
  return null
}

let found: Trade | null = null
while (!found && stations.length && rolls < args.rolls) {
  ui.status(`${rolls} rolls`)
  for (const s of [...stations]) {
    try {
      found = await step(s)
    } catch (error) {
      container.close()
      if (!['Unreachable', 'NoMenu', 'Gone'].includes(error.name)) throw error
      if (error.name === 'Gone') stations = stations.filter((o) => o !== s)
      await tick(10)
    }
    if (found) break
  }
  // A villager without a bed or a way to the lectern, or one that got away, never takes the job.
  if (ticks() - lately > 1800) throw new Error('For a minute and a half no villager has become a librarian')
  await tick()
}
if (found) ui.toast('Librarian roller', `${args.book} ${found.result.enchantments![args.book]} for ${found.cost.count} emeralds after ${rolls} rolls`)
else ui.toast('Librarian roller', `Not found in ${rolls} rolls`)
found
