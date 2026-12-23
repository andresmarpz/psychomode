// @library
// What librarians sell and how likely it is, and stalls for villagers. It never asks the game anything,
// so it also runs outside of it; hall.ts gives it what there is.

// ---------- books ----------

/** The highest level of each enchantment. */
export const LEVELS: Record<string, number> = {
  protection: 4, fire_protection: 4, feather_falling: 4, blast_protection: 4, projectile_protection: 4, respiration: 3, aqua_affinity: 1, thorns: 3, depth_strider: 3, frost_walker: 2, binding_curse: 1,
  soul_speed: 3, swift_sneak: 3, sharpness: 5, smite: 5, bane_of_arthropods: 5, knockback: 2, fire_aspect: 2, looting: 3, sweeping_edge: 3, efficiency: 5, silk_touch: 1, unbreaking: 3, fortune: 3, power: 5,
  punch: 2, flame: 1, infinity: 1, luck_of_the_sea: 3, lure: 3, loyalty: 3, impaling: 5, riptide: 3, lunge: 3, channeling: 1, multishot: 1, quick_charge: 3, piercing: 4, density: 5, breach: 4, wind_burst: 3,
  mending: 1, vanishing_curse: 1,
}
/** No villager has these. */
export const UNSOLD = ['soul_speed', 'swift_sneak', 'wind_burst']
/** These cost twice as much. */
const DOUBLE = ['binding_curse', 'vanishing_curse', 'frost_walker', 'mending']
const SOLD = Object.keys(LEVELS).length - UNSOLD.length

/** A book of at least this level for at most so many emeralds. */
export interface Want { book: string; level: number; price: number }

/** "mending max 20, sharpness 5, protection": without a level it is the highest, without a price the one for all. */
export function parseWants(text: string, price = 64): Want[] {
  return text.split(/[,;\n]+/).map((w) => w.trim().toLowerCase()).filter(Boolean).map((w) => {
    const [, name, level, most] = w.match(/^([a-z_ :']+?)\s*(\d+)?\s*(?:(?:max|for|at most|<=?|@)\s*(\d+)(?:\s*emeralds?)?)?$/) ?? []
    const book = name?.trim().replace(/^minecraft:/, '').replace(/^enchanted book (of )?/, '').replaceAll("'", '').replace(/\s+/g, '_')
    if (!book || !(book in LEVELS)) throw new Error(`"${w}" is no enchantment; write it such as "sharpness 5 max 30"`)
    if (UNSOLD.includes(book)) throw new Error(`no villager sells ${book.replaceAll('_', ' ')}`)
    const want = { book, level: +(level ?? LEVELS[book]), price: +(most ?? price) }
    if (want.level < 1 || want.level > LEVELS[book]) throw new Error(`${book.replaceAll('_', ' ')} goes from 1 to ${LEVELS[book]}`)
    if (cheapest(want) > want.price) throw new Error(`${say(want)} costs at least ${cheapest(want)} emeralds`)
    return want
  })
}
export const say = (w: { book: string; level: number }) => `${w.book.replaceAll('_', ' ')}${LEVELS[w.book] > 1 ? ` ${w.level}` : ''}`

const times = (book: string) => DOUBLE.includes(book) ? 2 : 1
const cheapest = (w: Want) => Math.min(64, (2 + 3 * w.level) * times(w.book))
/** How likely one look at a new librarian shows it: two of his three trades, one book of all, a level, and a price. */
export function chance(w: Want) {
  let p = 0
  for (let level = w.level; level <= LEVELS[w.book]; level++) {
    let good = 0
    for (let extra = 0; extra < 5 + 10 * level; extra++) if (Math.min(64, (2 + extra + 3 * level) * times(w.book)) <= w.price) good++
    p += good / (5 + 10 * level) / LEVELS[w.book]
  }
  return 2 / 3 / SOLD * p
}
/** About how many looks it takes until all of them are found. */
export function rolls(wants: Want[]) {
  // The integral of 1 - prod(1 - e^(-pt)) over t.
  const ps = wants.map(chance)
  if (!ps.length) return 0
  const step = 0.02 / Math.min(...ps)
  let sum = 0
  for (let t = step / 2; t < 25 / Math.min(...ps); t += step) sum += (1 - ps.reduce((a, p) => a * (1 - Math.exp(-p * t)), 1)) * step
  return Math.round(sum)
}

export interface Offer { index: number; cost: { id: string; count: number }; cost2?: { id: string; count: number } | null; result: { id: string; count: number; enchantments?: Record<string, number> }; soldOut?: boolean }
export const meets = (o: Offer, w: Want) => o.result.id === 'enchanted_book' && (o.result.enchantments?.[w.book] ?? 0) >= w.level && o.cost.id === 'emerald' && o.cost.count <= w.price

/** Which villager holds which wish: each wish needs only one, and one may hold several. */
export const heldBy = <V extends { offers: Offer[] }>(w: Want, all: V[]) => {
  let best: { who: V; offer: Offer } | null = null
  for (const who of all) for (const offer of who.offers) if (meets(offer, w) && (!best || offer.cost.count < best.offer.cost.count)) best = { who, offer }
  return best
}

// ---------- stalls ----------

interface Place { x: number; y: number; z: number }
/**
 * `cell` is where the villager stands, `gate` the way in. While he comes a block stands at `stopper`, before the
 * lectern: then the cell is the only place from which he reaches it.
 */
export interface Stall { cell: Place; lectern: Place; gate: Place; stopper: Place; torch: Place; walls: Place[] }
export type Side = 'north' | 'south' | 'east' | 'west'
export const TO: Record<Side, [number, number]> = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] }
export const BACK: Record<Side, Side> = { north: 'south', south: 'north', east: 'west', west: 'east' }
/** A row of stalls: its first corner, where it is open to, and how many. */
export interface Row { at: Place; open: Side; count: number }
/** How long a row is: a wall, then two cells with their lecterns between them, and so on. */
export const long = (count: number) => Math.floor(count / 2) * 5 + (count % 2) * 3 + 1

/**
 * A row of stalls, open to one side, two and two with their lecterns side by side, so that one can see to both from
 * between them. The lectern stands beside the villager: he reaches it and no other, and where it was he can't get out,
 * as there is a block above. Over the gate one sees his face, and he can't jump it. Every block has one before it in
 * the list, or the floor, to be put against.
 */
export function row({ at, open, count }: Row): Stall[] {
  const [fx, fz] = TO[open], [rx, rz] = [-fz, fx], out: Stall[] = []
  const p = (right: number, up: number, front: number) => ({ x: at.x + rx * right + fx * front, y: at.y + up, z: at.z + rz * right + fz * front })
  for (let i = 0; i < count; i++) {
    // The second of two is the first in a mirror.
    const pair = Math.floor(i / 2) * 5, second = i % 2 === 1, cell = pair + (second ? 4 : 1), lectern = pair + (second ? 3 : 2), wall = pair + (second ? 5 : 0), last = i === count - 1 && !second
    const column = (r: number, front = 0) => [p(r, 0, front), p(r, 1, front)]
    out.push({
      cell: p(cell, 0, 0), lectern: p(lectern, 0, 0), gate: p(cell, 0, 1), stopper: p(lectern, 0, 1), torch: p(wall, 0, 1),
      walls: [...column(wall), ...column(cell, -1), ...column(lectern, -1), p(lectern, 1, 0), ...(last ? column(lectern + 1) : [])],
    })
  }
  return out
}
/** All a row takes, with the way in front of it: what has to be free, and what has to be floor. */
export function footprint({ at, open, count }: Row, aisle = 3) {
  const [fx, fz] = TO[open], [rx, rz] = [-fz, fx], free: Place[] = [], floor: Place[] = []
  // The way first: that is where most places fail.
  for (let r = 0; r < long(count); r++) for (let f = aisle; f >= -1; f--) {
    const x = at.x + rx * r + fx * f, z = at.z + rz * r + fz * f
    floor.push({ x, y: at.y - 1, z })
    for (let up = 0; up < 3; up++) free.push({ x, y: at.y + up, z })
  }
  return { free, floor }
}
/**
 * Where a row fits: the longest one of up to so many stalls, and of those the one nearest to `near`. `what` tells free
 * from floor and all else. `kept` are places that have to stay open, such as the way before other stalls.
 */
export async function findRow(area: { from: Place; to: Place }, most: number, near: Place, what: (x: number, y: number, z: number) => 'free' | 'floor' | 'other', kept: Set<string>, pause: () => unknown): Promise<Row | null> {
  const { from, to } = area, within = (p: Place) => p.x >= from.x && p.x <= to.x && p.z >= from.z && p.z <= to.z && p.y <= to.y
  for (let count = most; count > 0; count--) {
    let best: Row | null = null, least = Infinity
    for (let y = from.y; y <= to.y - 2; y++) for (let x = from.x; x <= to.x; x++) {
      for (let z = from.z; z <= to.z; z++) for (const open of Object.keys(TO) as Side[]) {
        if (what(x, y, z) !== 'free' || what(x, y - 1, z) !== 'floor') break
        const all = { at: { x, y, z }, open, count }, [fx, fz] = TO[open], half = (long(count) - 1) / 2
        const far = Math.hypot(x - fz * half - near.x, y - near.y, z + fx * half - near.z)
        if (far >= least) continue
        const { free, floor } = footprint(all)
        if (!free.every((p) => within(p) && what(p.x, p.y, p.z) === 'free') || !floor.every((p) => what(p.x, p.y, p.z) === 'floor')) continue
        if (row(all).some((s) => [...s.walls, s.cell, s.gate, s.lectern, s.stopper, s.torch].some((p) => kept.has(`${p.x} ${p.y} ${p.z}`)))) continue
        best = all
        least = far
      }
      if (x % 16 === 0) await pause()
    }
    if (best) return best
  }
  return null
}
