// @library
// Standing wishes, such as "2 stacks cooked food: pantry; 1 stack iron: 10 64 -20": what they say, and which things in
// which chests they claim. It never asks the game anything, so it also runs outside of it; keeper.ts gives it the chests.
import { parseRules, type Spot } from './layout.ts'
import { type Count } from './plan.ts'

export interface Wish { what: string; where: string; amount: number; stacks: boolean }

/** Reads "2 stacks cooked food: pantry; 100 arrow: near furnace". */
export function parseWishes(text: string): Wish[] {
  return parseRules(text).map((r) => {
    if (r.rest || !r.amount) throw new Error(`"${r.what}: ${r.where}" should say how many of what, such as "3 stacks torch: ${r.where}"`)
    return { what: r.what, where: r.where, amount: r.amount, stacks: !!r.stacks }
  })
}
export const say = (w: Wish) => `${w.amount} ${w.stacks ? `stack${w.amount === 1 ? '' : 's'} ` : ''}${w.what.replaceAll('_', ' ')}`

/** A wish with what it means here: the kinds that will do, and its chests, the best first. */
export interface Asked { test: (kind: string) => boolean; spots: string[]; amount: number; stacks: boolean }
export interface Claims {
  /** What is in each chest once all that is there is where it is wished for. */
  target: Record<string, Count>
  /** Of that, what the wishes claim; the rest may be used or moved. */
  claimed: Record<string, Count>
  /** How much of each wish nothing is there for, from 0 to 1. */
  short: number[]
  /** Wishes whose chests have no room for what is there. */
  full: boolean[]
  /** Carried things that fit nowhere. */
  over: Count
}

const add = (to: Count, id: string, n: number) => { if (n > 0) to[id] = (to[id] ?? 0) + n }
const drop = (from: Count, id: string, n: number) => { if ((from[id] -= n) <= 0) delete from[id] }

/**
 * Shares out what there is. An earlier wish comes first, and each takes what is in its own chests before what is
 * elsewhere, so nothing is carried from one wish to another and back. Other things stay where they are; with `clear`
 * they count as gone from the chests, as somebody else finds a place for them.
 */
export function claim(spots: Spot[], loose: Count, wishes: Asked[], stack: (kind: string) => number, clear = false): Claims {
  const by = new Map(spots.map((s) => [s.key, s])), free = new Map(spots.map((s) => [s.key, { ...s.items }])), hand = { ...loose }
  const claimed: Record<string, Count> = Object.fromEntries(spots.map((s) => [s.key, {}]))
  /** What a wish still wants of a kind; two half stacks are one. */
  const left = wishes.map((w) => w.amount), size = (w: Asked, kind: string) => w.stacks ? stack(kind) : 1
  const wants = (i: number, kind: string) => Math.ceil(left[i] * size(wishes[i], kind) - 1e-6)
  const get = (i: number, kind: string, n: number, key: string, from: Count) => {
    drop(from, kind, n)
    add(claimed[key], kind, n)
    left[i] = Math.max(0, left[i] - n / size(wishes[i], kind))
  }
  const most = (c: Count) => Object.keys(c).sort((a, b) => c[b] - c[a] || (a < b ? -1 : 1))
  wishes.forEach((w, i) => {
    for (const key of w.spots) for (const kind of most(free.get(key) ?? {})) {
      const n = Math.min(wants(i, kind), free.get(key)![kind])
      if (n > 0 && w.test(kind)) get(i, kind, n, key, free.get(key)!)
    }
  })
  const room = (key: string, kind: string) => {
    let used = 0
    const all = clear ? { ...claimed[key] } : { ...free.get(key) }
    if (!clear) for (const k in claimed[key]) add(all, k, claimed[key][k])
    for (const k in all) used += Math.ceil(all[k] / stack(k))
    return Math.max(0, by.get(key)!.size - used) * stack(kind) + (stack(kind) - (all[kind] ?? 0) % stack(kind)) % stack(kind)
  }
  const full = wishes.map((w, i) => {
    const own = new Set(w.spots)
    for (const from of [hand, ...spots.filter((s) => !own.has(s.key)).map((s) => free.get(s.key)!)]) {
      for (const kind of most(from)) {
        if (!w.test(kind)) continue
        // With its like first.
        for (const key of [...w.spots].sort((a, b) => +!!claimed[b][kind] - +!!claimed[a][kind])) {
          const n = Math.min(wants(i, kind), from[kind] ?? 0, room(key, kind))
          if (n > 0) get(i, kind, n, key, from)
        }
        if (wants(i, kind) > 0 && from[kind] > 0) return true
      }
    }
    return false
  })
  const target: Record<string, Count> = {}
  for (const s of spots) { target[s.key] = { ...free.get(s.key) }; for (const k in claimed[s.key]) add(target[s.key], k, claimed[s.key][k]) }
  // What is carried and nobody wished for goes to its like, or where there is room.
  if (!clear) for (const kind of Object.keys(hand)) {
    const has = (s: Spot) => +!!target[s.key][kind]
    for (const s of [...spots].sort((a, b) => has(b) - has(a))) {
      const n = Math.min(hand[kind] ?? 0, room(s.key, kind))
      if (n <= 0) continue
      drop(hand, kind, n)
      add(free.get(s.key)!, kind, n)
      add(target[s.key], kind, n)
    }
  }
  return { target, claimed, short: left.map((n, i) => n / wishes[i].amount), full, over: hand }
}