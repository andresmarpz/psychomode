// @library
// Fields in the areas marked for farming: what is ripe, what is bare, harvesting, and planting the same again.
import { distance, inside, pickUp } from './lib.ts'
import { LOST, allowed, areas, key, loaded, middle, scan, stock, take, walk, words, type Job } from './base.ts'
import { type Count } from './plan.ts'

/** What grows on farmland or soul sand: what plants it, and its age when it is ripe. */
export const CROPS: Record<string, { seed: string; ripe: number }> = {
  wheat: { seed: 'wheat_seeds', ripe: 7 }, carrots: { seed: 'carrot', ripe: 7 }, potatoes: { seed: 'potato', ripe: 7 }, beetroots: { seed: 'beetroot_seeds', ripe: 3 }, nether_wart: { seed: 'nether_wart', ripe: 3 },
}
/** These grow again by themselves: beside their stem, or on the lowest block of theirs, which stays. */
const FRUIT = ['pumpkin', 'melon'], STALKS = ['sugar_cane', 'cactus', 'bamboo']
const id = (state: string) => state.split('[')[0]

export interface Cell extends Pos { block: string }
export interface Field { ripe: Cell[]; bare: Cell[]; growing: number
  /** Names of the areas too far away to be seen. */
  unseen: string[]
}
const PRODUCE = ['wheat', 'wheat_seeds', 'carrot', 'potato', 'poisonous_potato', 'beetroot', 'beetroot_seeds', 'nether_wart', 'pumpkin', 'melon_slice', 'sugar_cane', 'cactus', 'bamboo']
/** Drops it went for once in this run: one out of reach is not tried for ever. */
const tried = new Set<number>()
/** Picks up what fields gave and what lies in them or right beside, also from before a stop. Returns whether there was any. */
export async function glean(show: (text: string) => void) {
  const fields = areas('farm').map((a) => ({ from: { x: a.from.x - 2, y: a.from.y - 2, z: a.from.z - 2 }, to: { x: a.to.x + 2, y: a.to.y + 1, z: a.to.z + 2 } }))
  const all = world.entities({ type: 'item', range: 64 }), here = all.filter((e) => !tried.has(e.id) && PRODUCE.includes(e.item!.id) && fields.some((a) => inside(a, { x: Math.floor(e.x), y: Math.floor(e.y), z: Math.floor(e.z) })))
  if (!here.length || inventory.free() < 1) return false
  show('picking up what lies in the field')
  await pickUp(PRODUCE, 64, new Set(all.filter((e) => !here.includes(e)).map((e) => e.id)))
  here.forEach((e) => tried.add(e.id))
  return true
}

/** Where something was harvested and is not planted again yet, in case of a stop: which crop it was. */
const replant = () => `replant ${player.state().dimension}`

/** What the farm areas are like. `bare` says what should grow there: what did, or what grows nearest. */
export async function lookAtFields(): Promise<Field> {
  const out: Field = { ripe: [], bare: [], growing: 0, unseen: [] }, before: Record<string, string> = memory.get(replant(), {})
  for (const a of areas('farm')) {
    if (!loaded(a)) { out.unseen.push(a.name); continue }
    const crops: Cell[] = [], soil: Cell[] = []
    await scan({ from: { ...a.from, y: a.from.y - 1 }, to: a.to }, (state, x, y, z) => {
      const block = id(state), at = { x, y, z, block }
      if (block === 'farmland' || block === 'soul_sand') { soil.push(at); return }
      if (y < a.from.y || !allowed(at, 'farm')) return
      if (CROPS[block]) {
        crops.push(at)
        if (state.includes(`age=${CROPS[block].ripe}]`)) out.ripe.push(at)
        else out.growing++
      } else if (FRUIT.includes(block)) out.ripe.push(at)
      // The second one up: those above it fall when it is broken.
      else if (world.is({ x, y: y - 1, z }, block) && !world.is({ x, y: y - 2, z }, block)) out.ripe.push(at)
    }, (s) => { const b = id(s); return b === 'farmland' || b === 'soul_sand' || b in CROPS || FRUIT.includes(b) || STALKS.includes(b) })
    for (const s of soil) {
      const at = { x: s.x, y: s.y + 1, z: s.z }
      if (!allowed(at, 'farm') || at.y > a.to.y || !world.is(at, ['air', 'cave_air'])) continue
      const same = crops.filter((c) => (c.block === 'nether_wart') === (s.block === 'soul_sand'))
      let block = before[key(at)], least = Infinity
      if (!block) for (const c of same) { const d = distance(c, at); if (d < least) { least = d; block = c.block } }
      if (block) out.bare.push({ ...at, block })
    }
  }
  return out
}

/** How many of the bare places there are seeds for, in the hands of the job and in the chests. */
export function plantable(f: Field, job: Job) {
  const seeds: Count = { ...job.goods() }, there = stock()
  return f.bare.filter((b) => { const { seed } = CROPS[b.block]; const n = (seeds[seed] ?? 0) + (there[seed] ?? 0); if (n > 0) seeds[seed] = (seeds[seed] ?? 0) - 1; return n > 0 })
}

/**
 * Harvests what is ripe and plants the same again, until nothing is left to do or there is no room for more. Returns how
 * much it harvested and planted, and what went wrong last. What it got is still carried.
 */
export async function harvest(job: Job, show: (text: string, left: number) => void) {
  let harvested = 0, planted = 0, trouble = ''
  const wrong = (c: Cell, why: string) => { trouble = `${words(c.block)} at ${c.x} ${c.y} ${c.z}: ${why}` }
  const skip = new Set<string>()
  let f = await lookAtFields()
  // Seeds for what is bare already; the rest comes from the harvest.
  const lacks: Count = {}
  for (const b of plantable(f, job)) { const { seed } = CROPS[b.block]; lacks[seed] = (lacks[seed] ?? 0) + 1 }
  for (const s in lacks) lacks[s] -= job.goods()[s] ?? 0
  if (Object.values(lacks).some((n) => n > 0)) await take(lacks)
  for (let idle = 0; idle < 6 && inventory.free() > 2; f = await lookAtFields()) {
    const seeds = job.goods(), bare = f.bare.filter((b) => (seeds[CROPS[b.block].seed] ?? 0) > 0)
    const todo = [...f.ripe, ...bare].filter((c) => !skip.has(key(c)))
    if (!todo.length) break
    show(`harvesting ${words(todo[0].block)}, ${todo.length} left`, todo.length)
    // A bare place can't be seen itself, but the ground there.
    const ground = new Set(bare.map(key))
    try {
      await walk(todo.map((c) => ground.has(key(c)) ? { x: c.x, y: c.y - 1, z: c.z } : { x: c.x, y: c.y, z: c.z }), { touch: true, seconds: 120 })
    } catch (error) {
      if (!LOST.includes(error.name)) throw error
      wrong(todo[0], error.message)
      if (error.name === 'NoPath') todo.forEach((c) => skip.add(key(c)))
      idle++
      continue
    }
    const { x, y, z } = player.pos(), eye = { x, y: y + 1.62, z }, near = (c: Pos) => distance(middle(c), eye) < 4.4
    let did = 0
    const notes: Record<string, string> = memory.get(replant(), {}), gives = new Set<string>()
    const here = f.ripe.filter((c) => near(c) && !skip.has(key(c)) && world.sees(c)).sort((a, b) => distance(a, player.pos()) - distance(b, player.pos()))
    // Noted before it is broken, so that the same is planted there also after a stop.
    for (const c of here) if (CROPS[c.block]) { notes[key(c)] = c.block; gives.add(CROPS[c.block].seed) }
    memory.set(replant(), notes)
    for (const c of here) {
      try {
        await player.mine(c)
        did++
        harvested++
      } catch (error) {
        if (!LOST.includes(error.name)) throw error
        wrong(c, error.message)
        skip.add(key(c))
      }
    }
    if (did) { await tick(4); await pickUp('*', 5) }
    // Only seeds the job has got: the player's own carrots are for eating.
    const have = { ...job.goods() }, cells = (await lookAtFields()).bare.filter((c) => { const { seed } = CROPS[c.block]; if (!near(c) || skip.has(key(c)) || !((have[seed] ?? 0) > 0)) return false; have[seed]--; return true })
    if (cells.length) {
      const { placed } = await player.build(cells.map((c) => ({ x: c.x, y: c.y, z: c.z, state: c.block })), { anyOrder: true, patience: 10 }).catch((error) => { if (!LOST.includes(error.name)) throw error; return { placed: 0 } })
      planted += placed
      did += placed
      if (!placed) { wrong(cells[0], 'not planted'); cells.forEach((c) => skip.add(key(c))) }
    }
    if (!did && !here.length && !cells.length) wrong(todo[0], `not to be seen or reached from ${key(player.pos())}`)
    const rest = Object.fromEntries(Object.entries(memory.get(replant(), {}) as Record<string, string>).filter(([k]) => { const [x, y, z] = k.split(' ').map(Number); return !world.loaded({ x, y, z }) || world.is({ x, y, z }, ['air', 'cave_air']) && world.is({ x, y: y - 1, z }, ['farmland', 'soul_sand']) }))
    memory.set(replant(), Object.keys(rest).length ? rest : undefined)
    if (!did) skip.add(key(todo[0]))
    idle = did ? 0 : idle + 1
  }
  await glean((text) => show(text, 0))
  return { harvested, planted, trouble }
}
