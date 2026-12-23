// @library
// Moves things between chests until each holds what it should: which chests a rule means, and a round that brings
// everything nearer to its place. For organise.ts and keeper.ts, which decide what belongs where.
import { distance } from './lib.ts'
import { areas, fail, inside, key, kind, list, minus, noted, putKind, reachable, stackOf, takeKind, within, words, type Chest, type Job } from './base.ts'
import { group, routing, type About, type Spot, type Stop } from './layout.ts'
import { slots, total, type Count } from './plan.ts'

const ids = new Map<string, About | null>()
/** What the game knows of an item, or null when there is none of that name. */
export const about = (id: string) => {
  let a = ids.get(id)
  if (a === undefined) { try { a = inventory.about(id) } catch { a = null } ids.set(id, a) }
  return a
}
export const groupOf = (kind: string) => { const id = kind.split(' ')[0]; return group(id, about(id) ?? { tags: [] }) }
export const sorted = (c: Count) => Object.fromEntries(Object.entries(c).filter(([, n]) => n > 0).sort(([a], [b]) => a < b ? -1 : 1))

/** "here" is where the player looks now; when a job goes on later they look somewhere else. */
export function fixHere(text: string) {
  if (!/:[^;\n]*\bhere\b/.test(text)) return text
  const at = player.target()
  if (!at || 'entity' in at) throw new Error('look at the chest that is meant by "here"')
  return text.replace(/(:[^;\n]*)\bhere\b/g, `$1${key(at)}`)
}

/** The chests a rule means, the best first: a storage area, a position, or near a block. */
export async function chestsOf(where: string, chests: Chest[]): Promise<Chest[]> {
  const out: Chest[] = []
  for (const w of where.split(',').map((w) => w.trim()).filter(Boolean)) {
    const at = w.match(/^(-?\d+)\s+(-?\d+)\s+(-?\d+)$/), near = w.match(/^(?:near|by|beside)\s+(?:the\s+)?(.+)$/i)
    if (at) {
      const p = { x: +at[1], y: +at[2], z: +at[3] }
      // The other half of a big chest is the same chest.
      const c = chests.find((c) => key(c) === key(p)) ?? chests.find((c) => c.size > 27 && c.y === p.y && distance(c, p) === 1 && world.is(p, c.block))
      if (!c) throw fail('NoChest', `there is no chest of a storage area at ${w} that can be opened`)
      out.push(c)
    } else if (near) {
      const block = near[1].trim().toLowerCase().replaceAll(' ', '_'), found: Pos[] = []
      for (const b of await world.find(block, { range: 64, limit: 200 })) if (areas('storage').some((a) => inside(a, b))) found.push(b)
      if (!found.length) throw fail('NoChest', `there is no ${words(block)} in the storage areas`)
      const far = (c: Chest) => Math.min(...found.map((b) => distance(b, c))), sorted = chests.filter((c) => far(c) <= 6).sort((a, b) => far(a) - far(b))
      if (!sorted.length) throw fail('NoChest', `there is no chest near the ${words(block)}`)
      out.push(...sorted)
    } else {
      if (!areas('storage', w).length) throw fail('NoArea', `there is no storage area "${w}"; there are ${areas('storage').map((a) => a.name).join(', ')}`)
      out.push(...chests.filter(within(w)))
    }
  }
  return [...new Set(out)]
}

export const spotsOf = (chests: Chest[]): Spot[] => chests.map((c) => ({ key: key(c), x: c.x, y: c.y, z: c.z, size: c.size, items: c.items })).sort((a, b) => a.x - b.x || a.z - b.z || a.y - b.y)
/** How many of a kind go in a slot. Ones that do not go in one together, such as different maps, take what they take now. */
export function stacksOf(chests: Chest[]) {
  const taken: Count = {}, seen: Count = {}
  for (const c of chests) for (const k in c.odd) if (/map$|_banner$|_head$|^(written_book|firework_|suspicious_stew|goat_horn|painting|decorated_pot|bee)/.test(k)) { taken[k] = (taken[k] ?? 0) + c.odd[k]; seen[k] = (seen[k] ?? 0) + c.items[k] }
  return (k: string) => taken[k] ? Math.max(1, Math.floor(seen[k] / taken[k])) : Math.max(1, stackOf(k.split(' ')[0]))
}

/** Where everything is, and what should be in each chest. */
export interface Way { spots: Spot[]; target: Record<string, Count>; stack: (k: string) => number }
/** How many things are not where they should be. */
export const wrong = (w: Way, job: Job) => w.spots.reduce((n, s) => n + total(minus(s.items, w.target[s.key])), 0) + total(job.goods())
/** Slots to carry things in. */
export const hands = (w: Way, job: Job) => inventory.free() + slots(job.goods(), w.stack)

/** Puts half stacks of one kind together in the open chest, when it has no slot for something else. */
async function tidy(needed: number) {
  for (let i = 0; i < 20; i++) {
    const s = container.state()!, parts = new Map<string, number>()
    if (s.size - s.items.length >= needed || inventory.free() < 1) return
    for (const i of s.items) if (i.count < stackOf(i.id)) parts.set(kind(i), (parts.get(kind(i)) ?? 0) + 1)
    const k = [...parts].find(([, n]) => n > 1)?.[0]
    if (!k) return
    const least = s.items.filter((i) => kind(i) === k).sort((a, b) => a.count - b.count)[0]
    const n = await container.take(least.slot, least.count)
    await putKind(k, n)
    if (container.state()!.items.length >= s.items.length) return
  }
}

/** One chest of the way. False when it was not as thought. */
async function stop(s: Stop, w: Way) {
  const chest = reachable().find((c) => key(c) === s.key)
  if (!chest) return false
  const take = { ...s.take }, put = { ...s.put }
  await noted([chest], async () => {
    const puts = async () => {
      const state = container.state()!, lacks = Object.keys(put).filter((k) => put[k] > 0 && !state.items.some((i) => kind(i) === k)).length
      if (lacks) await tidy(lacks)
      for (const k in put) if (put[k] > 0) put[k] -= await putKind(k, put[k])
    }
    await puts()
    for (const k in take) while (take[k] > 0) {
      const n = await takeKind(k, Math.min(take[k], w.stack(k)))
      if (!n) break
      take[k] -= n
      if (total(put)) await puts()
    }
    if (total(put)) await puts()
  })
  return !total(take) && !total(put)
}

/** Goes from chest to chest as long as they are as thought. Returns how many it went to. */
export async function round(w: Way, job: Job, show: (text: string, left: number) => void) {
  const way = routing(w.spots, w.target, job.goods(), hands(w, job), player.pos(), w.stack)
  for (let went = 0; ; went++) {
    const { value, done } = way.next()
    if (done) return went
    const s = value as Stop, now = { ...w, spots: w.spots.map((o) => ({ ...o, items: reachable().find((c) => key(c) === o.key)?.items ?? o.items })) }
    show(Object.keys(s.put).length ? `putting ${list(s.put, 2)} away` : `taking ${list(s.take, 2)}`, wrong(now, job))
    if (!(await stop(s, w))) return went + 1
  }
}