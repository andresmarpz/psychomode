// @library
// Where to stand in a fight: import { exposed, safer } from './footing.ts'
// A hit throws the character away from who struck it. Knows nothing of the game, so that it can be tested without it.

/** What is in a column at the height of the feet: ground to walk on, something in the way, a small drop, or a deep one. */
export type Column = 'floor' | 'wall' | 'low' | 'hole'
export interface Spot { x: number; z: number }

/** One hit throws it about 2 blocks; where there is a choice it keeps more than that. */
const THROW = 3.2, ROOM = 4.4
/** From further off nobody strikes it before it has looked again. */
const NEAR = 9
/** So near it does not pass by one, and how far it looks for a place. */
const TOUCH = 1.4, FAR = 8

/** Whether a hit of one of them can throw it down from there. */
export function exposed(at: Spot, foes: Spot[], column: (x: number, z: number) => Column, far = THROW) {
  return foes.some((foe) => {
    if (Math.hypot(at.x - foe.x, at.z - foe.z) > NEAR) return false
    const away = Math.atan2(at.z - foe.z, at.x - foe.x)
    // It is not struck from exactly where it sees them, least of all when the server is far.
    return [0, 0.4, -0.4].some((turn) => {
      for (let d = 0.4; d <= far; d += 0.4) {
        const there = column(Math.floor(at.x + Math.cos(away + turn) * d), Math.floor(at.z + Math.sin(away + turn) * d))
        if (there === 'wall') return false
        if (there === 'hole') return true
      }
      return false
    })
  })
}

/**
 * Where to walk next to get to a place from which no hit throws it down, round the monsters if need be. Null when it
 * stands well, or when there is no such place, as on a bridge.
 */
export function safer(at: Spot, foes: Spot[], column: (x: number, z: number) => Column): Spot | null {
  if (!exposed(at, foes, column)) return null
  const key = (x: number, z: number) => `${x} ${z}`, from = { x: Math.floor(at.x), z: Math.floor(at.z) }
  interface Step extends Spot { cost: number; back: Step | null }
  const open: Step[] = [{ ...from, cost: 0, back: null }], done = new Set<string>()
  while (open.length) {
    let least = 0
    for (let i = 1; i < open.length; i++) if (open[i].cost < open[least].cost) least = i
    const [step] = open.splice(least, 1)
    if (done.has(key(step.x, step.z))) continue
    done.add(key(step.x, step.z))
    if (step.back && !exposed({ x: step.x + 0.5, z: step.z + 0.5 }, foes, column, ROOM)) {
      const way: Step[] = []
      for (let s: Step | null = step; s?.back; s = s.back) way.unshift(s)
      // Two steps ahead, so that it does not turn at each block.
      const next = way[Math.min(1, way.length - 1)]
      return { x: next.x + 0.5, z: next.z + 0.5 }
    }
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const x = step.x + dx, z = step.z + dz
      if (!dx && !dz || Math.hypot(x - from.x, z - from.z) > FAR || done.has(key(x, z)) || column(x, z) !== 'floor') continue
      // Not over the corner of a hole or a wall.
      if (dx && dz && (column(step.x + dx, step.z) !== 'floor' || column(step.x, step.z + dz) !== 'floor')) continue
      const near = Math.min(...foes.map((f) => Math.hypot(x + 0.5 - f.x, z + 0.5 - f.z)))
      if (near < TOUCH) continue
      open.push({ x, z, back: step, cost: step.cost + Math.hypot(dx, dz) + (near < 3 ? 2 * (3 - near) : 0) })
    }
  }
  return null
}
