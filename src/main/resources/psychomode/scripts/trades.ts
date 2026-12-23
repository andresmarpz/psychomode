// @library
// What librarians sell and how likely it is, stalls for villagers, and a way for rails. It never asks the game anything,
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
/** `cell` is where the villager stands, `front` the way in, which is shut in the end. */
export interface Stall { cell: Place; lectern: Place; front: Place; torch: Place; walls: Place[] }
export type Side = 'north' | 'south' | 'east' | 'west'
const TO: Record<Side, [number, number]> = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] }
/** How long a row is: a wall, then two cells with their lecterns between them, and so on. */
export const long = (count: number) => Math.floor(count / 2) * 5 + (count % 2) * 3 + 1

/**
 * A row of stalls, open to one side, two and two with their lecterns side by side, so that one can see to both from
 * between them. The lectern stands beside the villager: he reaches it and no other, and where it was he can't get out,
 * as there is a block above. Over the front one sees his face.
 */
export function row(at: Place, open: Side, count: number): Stall[] {
  const [fx, fz] = TO[open], [rx, rz] = [-fz, fx], out: Stall[] = []
  const p = (right: number, up: number, front: number) => ({ x: at.x + rx * right + fx * front, y: at.y + up, z: at.z + rz * right + fz * front })
  for (let i = 0; i < count; i++) {
    // The second of two is the first in a mirror.
    const pair = Math.floor(i / 2) * 5, second = i % 2 === 1, cell = pair + (second ? 4 : 1), lectern = pair + (second ? 3 : 2), wall = pair + (second ? 5 : 0), last = i === count - 1 && !second
    const column = (r: number) => [p(r, 0, 0), p(r, 1, 0)]
    out.push({
      cell: p(cell, 0, 0), lectern: p(lectern, 0, 0), front: p(cell, 0, 1), torch: p(wall, 0, 1),
      walls: [...column(wall), p(cell, 0, -1), p(cell, 1, -1), p(lectern, 0, -1), p(lectern, 1, 0), p(cell, 2, 0), ...(last ? column(lectern + 1) : [])],
    })
  }
  return out
}
/** All a row takes, with the way in front of it: what has to be free, and what has to be floor. */
export function footprint(at: Place, open: Side, count: number, aisle = 3) {
  const [fx, fz] = TO[open], [rx, rz] = [-fz, fx], free: Place[] = [], floor: Place[] = []
  for (let r = 0; r < long(count); r++) for (let f = -1; f <= aisle; f++) {
    const x = at.x + rx * r + fx * f, z = at.z + rz * r + fz * f
    floor.push({ x, y: at.y - 1, z })
    for (let up = 0; up < 3; up++) free.push({ x, y: at.y + up, z })
  }
  return { free, floor }
}

// ---------- rails ----------

/**
 * A way for rails from one block to another, both on it: up and down only straight on, few turns, and none beside another
 * part of itself, as they would join there. Null when there is none.
 */
export function railway(from: Place, to: Place, free: (x: number, y: number, z: number) => boolean, most = 4000): Place[] | null {
  interface Node { x: number; y: number; z: number; d: number; slope: number; cost: number; far: number; back: Node | null }
  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]
  const open: Node[] = [{ ...from, d: -1, slope: 0, cost: 0, far: 0, back: null }], best = new Map<string, number>()
  for (let n = 0; open.length && n < most; n++) {
    let k = 0
    for (let i = 1; i < open.length; i++) if (open[i].cost + open[i].far < open[k].cost + open[k].far) k = i
    const [at] = open.splice(k, 1)
    if (at.x === to.x && at.y === to.y && at.z === to.z && !at.slope) {
      const out: Place[] = []
      for (let i: Node | null = at; i; i = i.back) out.unshift({ x: i.x, y: i.y, z: i.z })
      return out
    }
    DIRS.forEach(([dx, dz], d) => {
      if (at.d >= 0 && (d + 2) % 4 === at.d) return
      // A slope goes straight on at both ends.
      if (at.slope && d !== at.d) return
      for (const dy of [0, 1, -1]) {
        if (dy && at.d >= 0 && d !== at.d) continue
        const x = at.x + dx, y = at.y + dy, z = at.z + dz
        if (!free(x, y, z)) continue
        // Not beside itself.
        let beside = false
        for (let b = at.back; b && !beside; b = b.back) beside = Math.abs(b.x - x) + Math.abs(b.z - z) <= 1 && Math.abs(b.y - y) <= 1
        if (beside) continue
        const cost = at.cost + 1 + (at.d >= 0 && d !== at.d ? 1.5 : 0) + (dy ? 1 : 0), key = `${x} ${y} ${z} ${d} ${dy}`
        if ((best.get(key) ?? Infinity) <= cost) continue
        best.set(key, cost)
        open.push({ x, y, z, d, slope: dy, cost, far: Math.abs(to.x - x) + Math.abs(to.z - z), back: at })
      }
    })
  }
  return null
}
