import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LEVELS, UNSOLD, chance, footprint, heldBy, parseWants, railway, rolls, row, type Offer, type Side } from '../../main/resources/psychomode/scripts/trades.ts'
import { dice } from './game.ts'

test('reads wishes', () => {
  assert.deepEqual(parseWants('mending max 20, Sharpness 5; protection 3 for 25 emeralds\nluck of the sea', 40), [
    { book: 'mending', level: 1, price: 20 }, { book: 'sharpness', level: 5, price: 40 }, { book: 'protection', level: 3, price: 25 }, { book: 'luck_of_the_sea', level: 3, price: 40 }])
  assert.throws(() => parseWants('soul speed 3'), /no villager sells soul speed/)
  assert.throws(() => parseWants('mendng'), /no enchantment/)
  assert.throws(() => parseWants('sharpness 6'), /from 1 to 5/)
  assert.throws(() => parseWants('mending max 9'), /at least 10/)
})

/** As the game does it: two of three trades, then an enchantment, a level and a price. */
function librarian(d: () => number): Offer[] {
  const sold = Object.keys(LEVELS).filter((e) => !UNSOLD.includes(e)), some = (n: number) => Math.floor(d() * n)
  const all: Offer[] = [{ index: 0, cost: { id: 'paper', count: 24 }, result: { id: 'emerald', count: 1 } }, { index: 1, cost: { id: 'emerald', count: 9 }, result: { id: 'bookshelf', count: 1 } }]
  const book = sold[some(sold.length)], level = 1 + some(LEVELS[book]), twice = ['mending', 'frost_walker', 'binding_curse', 'vanishing_curse'].includes(book) ? 2 : 1
  all.push({ index: 2, cost: { id: 'emerald', count: Math.min(64, (2 + some(5 + level * 10) + 3 * level) * twice) }, result: { id: 'enchanted_book', count: 1, enchantments: { [book]: level } } })
  all.splice(some(3), 1)
  return all
}

test('knows the odds', () => {
  assert.ok(Math.abs(1 / chance({ book: 'mending', level: 1, price: 64 }) - 60) < 0.01)
  assert.ok(Math.abs(1 / chance({ book: 'sharpness', level: 5, price: 64 }) - 300) < 0.01)
  for (const text of ['mending max 20, sharpness 4 max 30, unbreaking', 'fortune 3']) {
    const wants = parseWants(text), d = dice(7)
    let looks = 0
    for (let i = 0; i < 1500; i++) for (const left = new Set(wants); left.size;) {
      looks++
      const offers = librarian(d)
      for (const w of left) if (heldBy(w, [{ offers }])) { left.delete(w); break }
    }
    assert.ok(Math.abs(looks / 1500 / rolls(wants) - 1) < 0.08, `${text}: ${looks / 1500} looks, ${rolls(wants)} thought`)
  }
})

test('stalls keep villagers in and lecterns apart', () => {
  for (const open of ['north', 'south', 'east', 'west'] as Side[]) for (const count of [1, 2, 3, 4, 7]) {
    const stalls = row({ x: 10, y: 64, z: -5 }, open, count), key = (p: { x: number; y: number; z: number }) => `${p.x} ${p.y} ${p.z}`
    const solid = new Set(stalls.flatMap((s) => [...s.walls, s.front]).map(key)), lecterns = stalls.map((s) => s.lectern)
    for (const s of stalls) {
      // Around the cell nothing two blocks high is open, also when the lectern is gone.
      for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) assert.ok([0, 1].some((up) => solid.has(key({ x: s.cell.x + x, y: s.cell.y + up, z: s.cell.z + z }))), open)
      assert.ok(!solid.has(key(s.cell)) && !solid.has(key({ ...s.cell, y: s.cell.y + 1 })) && !solid.has(key(s.lectern)) && solid.has(key({ ...s.cell, y: s.cell.y + 2 })))
      const far = (l: typeof s.cell) => Math.abs(l.x - s.cell.x) + Math.abs(l.y - s.cell.y) + Math.abs(l.z - s.cell.z)
      assert.deepEqual(lecterns.filter((l) => far(l) <= 1), [s.lectern])
      for (const l of lecterns) assert.ok(solid.has(key({ ...l, y: l.y + 1 })) || l !== s.lectern)
      // His face and the lectern are open to the front.
      for (const p of [{ ...s.front, y: s.front.y + 1 }, s.torch]) assert.ok(!solid.has(key(p)))
      const { free } = footprint({ x: 10, y: 64, z: -5 }, open, count)
      assert.ok([...s.walls, s.cell, s.lectern, s.front, s.torch].every((p) => free.some((f) => key(f) === key(p))))
    }
  }
})

test('finds a way for rails', () => {
  const walls = new Set(['3 0 -1', '3 0 0', '3 0 1', '3 0 2'])
  const free = (x: number, y: number, z: number) => Math.abs(x) < 12 && Math.abs(z) < 12 && (x < 6 ? y === 0 : y === 1) && !walls.has(`${x} ${y} ${z}`)
  const way = railway({ x: 0, y: 0, z: 0 }, { x: 9, y: 1, z: 0 }, free)!
  assert.ok(way && way.length < 20, JSON.stringify(way))
  way.forEach((p, i) => {
    const a = way[i - 1], b = way[i + 1]
    if (a) assert.equal(Math.abs(a.x - p.x) + Math.abs(a.z - p.z), 1)
    if (a && b && (a.y !== p.y || b.y !== p.y)) assert.ok(a.x + b.x === 2 * p.x && a.z + b.z === 2 * p.z, 'straight on at a slope')
    for (const [j, o] of way.entries()) if (Math.abs(i - j) > 1) assert.ok(Math.abs(o.x - p.x) + Math.abs(o.z - p.z) > 1, 'not beside itself')
  })
  assert.equal(railway({ x: 0, y: 0, z: 0 }, { x: 30, y: 0, z: 0 }, free), null)
})
