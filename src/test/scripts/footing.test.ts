// Where the guard stands in a fight, on small maps: # is a wall, . is ground, and all else a deep hole.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { exposed, safer, type Column, type Spot } from '../../main/resources/psychomode/scripts/footing.ts'

const map = (rows: string[]) => (x: number, z: number): Column => ({ '#': 'wall', '.': 'floor', _: 'low' } as Record<string, Column>)[rows[z]?.[x] ?? ' '] ?? 'hole'
const field = map(Array.from({ length: 21 }, () => '.'.repeat(21)))

/** Walks as it says, with those that come after it, until it stands well. Gives where, and how near they came. */
function walk(at: Spot, foes: Spot[], column: (x: number, z: number) => Column) {
  let nearest = Infinity
  for (let i = 0; i < 200; i++) {
    const to = safer(at, foes, column)
    nearest = Math.min(nearest, ...foes.map((f) => Math.hypot(at.x - f.x, at.z - f.z)))
    if (!to) return { at, steps: i, nearest }
    const far = Math.hypot(to.x - at.x, to.z - at.z)
    // It walks 0.2 blocks a tick, and a zombie about half of that.
    at = { x: at.x + (to.x - at.x) / far * Math.min(far, 0.2), z: at.z + (to.z - at.z) / far * Math.min(far, 0.2) }
    assert.equal(column(Math.floor(at.x), Math.floor(at.z)), 'floor', `walked off at ${at.x} ${at.z}`)
    foes = foes.map((f) => { const d = Math.hypot(at.x - f.x, at.z - f.z); return d < 1 ? f : { x: f.x + (at.x - f.x) / d * 0.1, z: f.z + (at.z - f.z) / d * 0.1 } })
  }
  return { at, steps: 200, nearest }
}

test('in the middle of a field it stays', () => {
  assert.equal(safer({ x: 10.5, z: 10.5 }, [{ x: 13, z: 10 }], field), null)
})
test('with the edge behind it, it is exposed; with the edge behind the monster it is not', () => {
  assert.ok(exposed({ x: 19.5, z: 10.5 }, [{ x: 15, z: 10.5 }], field))
  assert.ok(!exposed({ x: 15.5, z: 10.5 }, [{ x: 19.5, z: 10.5 }], field))
})
test('a wall behind it holds it', () => {
  const walled = map(Array.from({ length: 21 }, () => `${'.'.repeat(20)}#`))
  assert.ok(!exposed({ x: 18.5, z: 10.5 }, [{ x: 15, z: 10.5 }], walled))
})
test('a small drop is no danger', () => {
  assert.ok(!exposed({ x: 2.5, z: 4.5 }, [{ x: 0.5, z: 4.5 }], map(Array.from({ length: 9 }, () => '...____'))))
})
test('thrown to the last block it gets inside again, past two that come', () => {
  const end = walk({ x: 20.7, z: 10.5 }, [{ x: 14.5, z: 9.5 }, { x: 14, z: 13 }], field)
  assert.ok(end.steps < 80, JSON.stringify(end))
  assert.ok(end.nearest > 1.2, JSON.stringify(end))
})
test('from a corner too', () => {
  const end = walk({ x: 20.5, z: 20.5 }, [{ x: 15.5, z: 16.5 }], field)
  assert.ok(end.steps < 100, JSON.stringify(end))
})
test('on a bridge there is nowhere better, so it fights where it is', () => {
  assert.equal(safer({ x: 5.5, z: 1.5 }, [{ x: 2.5, z: 1.5 }], map([' '.repeat(12), '.'.repeat(8) + ' '.repeat(4), ' '.repeat(12)])), null)
})
test('it does not go over the corner of a hole', () => {
  const l = map(['....', '.. .', '....', '....'])
  const column = (x: number, z: number) => l(x, z)
  walk({ x: 1.5, z: 1.5 }, [{ x: 0.5, z: 3.5 }], column)
})
test('one that is far off is no reason to go', () => {
  assert.equal(safer({ x: 20.5, z: 10.5 }, [{ x: 8, z: 10.5 }], field), null)
})
