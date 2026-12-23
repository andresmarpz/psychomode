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

/** What grows in the row that a place is in: of the two lines through it, the one with more of a kind. */
function rowOf(at: Pos, crops: Cell[]) {
  const n: Record<string, number> = {}
  for (const c of crops) if (c.y === at.y && (c.x === at.x) !== (c.z === at.z) && distance(c, at) <= 9) { const k = `${c.x === at.x ? 'x' : 'z'} ${c.block}`; n[k] = (n[k] ?? 0) + 1 }
  const [most, next] = Object.entries(n).sort((a, b) => b[1] - a[1])
  return most && most[1] > (next?.[1] ?? 0) ? most[0].slice(2) : undefined
}

/** What the farm areas are like. `bare` says what should grow there: what did, what its row has, or what grows nearest. */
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
      let block = before[key(at)] ?? rowOf(at, same), least = Infinity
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
 * What one walk after another can take: rows of a field along its longer side, so many beside each other, each in the
 * order they are passed. Cells further apart than two blocks are fields of their own, with lanes of their own.
 */
export function lanes<T extends Pos>(cells: T[], wide: number): T[][][] {
  const left = new Map(cells.map((c) => [key(c), c])), out: T[][][] = []
  while (left.size) {
    const first = left.values().next().value!, patch: T[] = [], edge = [first]
    left.delete(key(first))
    while (edge.length) {
      const c = edge.pop()!
      patch.push(c)
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        const k = key({ x: c.x + dx, y: c.y, z: c.z + dz }), n = left.get(k)
        if (n) { left.delete(k); edge.push(n) }
      }
    }
    const least = (a: 'x' | 'z') => patch.reduce((n, c) => Math.min(n, c[a]), Infinity), span = (a: 'x' | 'z') => patch.reduce((n, c) => Math.max(n, c[a]), -Infinity) - least(a)
    const [along, across] = span('x') >= span('z') ? ['x', 'z'] as const : ['z', 'x'] as const, from = least(across), rows = new Map<number, T[]>()
    for (const c of patch) { const n = Math.floor((c[across] - from) / wide); rows.set(n, [...rows.get(n) ?? [], c]) }
    // To and fro across the lane, so that the view swings instead of jumping back.
    out.push([...rows.keys()].sort((a, b) => a - b).map((n) => rows.get(n)!.sort((a, b) => a[along] - b[along] || (a[along] % 2 ? 1 : -1) * (a[across] - b[across]))))
  }
  return out
}

/** Walks along the lanes, field by field and from one side to the other, while the hands are at work. What they miss is left. */
async function along<T extends Pos>(fields: T[][][], beside: boolean, hands: (lane: T[]) => Promise<unknown>) {
  const ends = (l: T[], me: Pos) => Math.min(distance(l[0], me), distance(l[l.length - 1], me))
  const near = (f: T[][], me: Pos) => Math.min(ends(f[0], me), ends(f[f.length - 1], me)), left = [...fields]
  let field: T[][] = []
  while (inventory.free() > 2) {
    const me = player.pos()
    if (!field.length) {
      if (!left.length) break
      left.sort((a, b) => near(a, me) - near(b, me))
      field = left.shift()!
      if (ends(field[field.length - 1], me) < ends(field[0], me)) field.reverse()
    }
    let lane = field.shift()!
    if (distance(lane[lane.length - 1], me) < distance(lane[0], me)) lane = lane.reverse()
    const a = lane[0], b = lane[lane.length - 1], x = Math.abs(b.x - a.x) >= Math.abs(b.z - a.z)
    // Beside what is planted, as nobody looks at their own feet; where there is ground to walk on.
    const side = (n: number) => (c: Pos) => ({ x: c.x + (x ? 0 : n), y: c.y, z: c.z + (x ? n : 0) })
    const good = (n: number) => lane.filter((c) => { const s = side(n)(c); return world.is({ ...s, y: s.y - 1 }, 'farmland') }).length
    const way = side(!beside ? 0 : good(1) >= good(-1) ? 1 : -1)
    try {
      await walk(way(a), { reach: 1.5, minutes: 1 })
      // Not in a sprint: the hands would fall behind, and it would stand and wait for them at the end of each lane.
      await Promise.all([walk(way(b), { reach: 1, minutes: 1, sprint: false }), hands(lane)])
    } catch (error) {
      if (!LOST.includes(error.name)) throw error
    }
  }
}

/** For fewer than so many no walk is worth it. */
const FEW = 4
/** In long walks, as a person would: first all that is ripe, two rows at a time, then the seeds, row by row. */
async function inRows(job: Job, show: (text: string, left: number) => void) {
  let harvested = 0, planted = 0
  const before = await lookAtFields(), ripe = before.ripe.filter((c) => CROPS[c.block])
  if (ripe.length >= FEW) {
    // Noted before it is broken, so that the same is planted there also after a stop. The bare places too: what grows
    // beside them says what they were, and is gone afterwards.
    memory.set(replant(), { ...memory.get(replant(), {}), ...Object.fromEntries([...before.bare, ...ripe].map((c) => [key(c), c.block])) })
    await along(lanes(ripe, 2), false, async (lane) => {
      show(`harvesting ${words(lane[0].block)}, ${ripe.length - harvested} left`, ripe.length - harvested)
      harvested += (await player.mine(lane, { patience: 15 })).mined
    })
  }
  // What dropped is mostly picked up on the walks: it goes for the rest after them.
  const have = { ...job.goods() }, bare = (await lookAtFields()).bare.filter((c) => { const { seed } = CROPS[c.block]; if (!((have[seed] ?? 0) > 0)) return false; have[seed]--; return true })
  if (bare.length >= FEW) await along(lanes(bare, 1), true, async (lane) => {
    show(`planting ${words(lane[0].block)}, ${bare.length - planted} left`, bare.length - planted)
    planted += (await player.build(lane, { patience: 15 })).placed
  })
  if (harvested || planted) await glean((text) => show(text, 0))
  return { harvested, planted }
}

/**
 * Harvests what is ripe and plants the same again, until nothing is left to do or there is no room for more. Returns how
 * much it harvested and planted. What it got is still carried.
 */
export async function harvest(job: Job, show: (text: string, left: number) => void) {
  let harvested = 0, planted = 0
  const skip = new Set<string>()
  let f = await lookAtFields()
  // Seeds for what is bare already; the rest comes from the harvest.
  const lacks: Count = {}
  for (const b of plantable(f, job)) { const { seed } = CROPS[b.block]; lacks[seed] = (lacks[seed] ?? 0) + 1 }
  for (const s in lacks) lacks[s] -= job.goods()[s] ?? 0
  if (Object.values(lacks).some((n) => n > 0)) await take(lacks)
  // Again for what the hands missed, and for the seeds that were still lying.
  for (let i = 0; i < 4; i++) {
    const rows = await inRows(job, show)
    harvested += rows.harvested
    planted += rows.planted
    if (rows.harvested + rows.planted < FEW) break
  }
  f = await lookAtFields()
  // What is left: single ones, fruit and canes, and what the walks missed.
  for (let idle = 0; idle < 6 && inventory.free() > 2; f = await lookAtFields()) {
    const seeds = job.goods(), bare = f.bare.filter((b) => (seeds[CROPS[b.block].seed] ?? 0) > 0)
    const todo = [...f.ripe, ...bare].filter((c) => !skip.has(key(c)))
    if (!todo.length) break
    show(`harvesting ${words(todo[0].block)}, ${todo.length} left`, todo.length)
    // A bare place can't be seen itself, but the ground there.
    const ground = new Set(bare.map(key))
    try {
      await walk(todo.map((c) => ground.has(key(c)) ? { x: c.x, y: c.y - 1, z: c.z } : { x: c.x, y: c.y, z: c.z }), { see: true, minutes: 2 })
    } catch (error) {
      if (!LOST.includes(error.name)) throw error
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
        skip.add(key(c))
      }
    }
    if (did) { await tick(4); await pickUp('*', 5) }
    // Only seeds the job has got: the player's own carrots are for eating.
    const have = { ...job.goods() }, cells = (await lookAtFields()).bare.filter((c) => { const { seed } = CROPS[c.block]; if (!near(c) || skip.has(key(c)) || !((have[seed] ?? 0) > 0)) return false; have[seed]--; return true })
    if (cells.length) {
      const { placed } = await player.build(cells, { anyOrder: true, patience: 10 }).catch((error) => { if (!LOST.includes(error.name)) throw error; return { placed: 0 } })
      planted += placed
      did += placed
      if (!placed) cells.forEach((c) => skip.add(key(c)))
    }
    const rest = Object.fromEntries(Object.entries(memory.get(replant(), {}) as Record<string, string>).filter(([k]) => { const [x, y, z] = k.split(' ').map(Number); return !world.loaded({ x, y, z }) || world.is({ x, y, z }, ['air', 'cave_air']) && world.is({ x, y: y - 1, z }, ['farmland', 'soul_sand']) }))
    memory.set(replant(), Object.keys(rest).length ? rest : undefined)
    if (!did) skip.add(key(todo[0]))
    idle = did ? 0 : idle + 1
  }
  await glean((text) => show(text, 0))
  return { harvested, planted }
}
