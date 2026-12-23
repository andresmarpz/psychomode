import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LEVELS, UNSOLD, chance, findRow, footprint, heldBy, long, parseWants, rolls, row, type Offer, type Side } from '../../main/resources/psychomode/scripts/trades.ts'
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

const key = (p: { x: number; y: number; z: number }) => `${p.x} ${p.y} ${p.z}`
test('stalls keep villagers in and lecterns apart', () => {
  for (const open of ['north', 'south', 'east', 'west'] as Side[]) for (const count of [1, 2, 3, 4, 7]) {
    const one = { at: { x: 10, y: 64, z: -5 }, open, count }, stalls = row(one)
    const solid = new Set(stalls.flatMap((s) => s.walls).map(key)), gates = new Set(stalls.map((s) => key(s.gate))), lecterns = stalls.map((s) => s.lectern), { free } = footprint(one)
    for (const s of stalls) {
      for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [low, high] = [0, 1].map((up) => key({ x: s.cell.x + x, y: s.cell.y + up, z: s.cell.z + z }))
        // A wall of two, the gate, or where the lectern is a hole that is too low for him.
        assert.ok(gates.has(low) || solid.has(high) && (solid.has(low) || low === key(s.lectern)), `${open} ${count} ${low}`)
      }
      assert.ok([s.cell, { ...s.cell, y: s.cell.y + 1 }, s.lectern, s.gate, { ...s.gate, y: s.gate.y + 1 }, s.stopper, s.torch].every((p) => !solid.has(key(p))))
      const far = (l: typeof s.cell) => Math.abs(l.x - s.cell.x) + Math.abs(l.y - s.cell.y) + Math.abs(l.z - s.cell.z)
      assert.deepEqual(lecterns.filter((l) => far(l) <= 1), [s.lectern])
      assert.ok([...s.walls, s.cell, s.lectern, s.gate, s.stopper, s.torch].every((p) => free.some((f) => key(f) === key(p))))
      // Each block has something to be put against, without the lectern.
      const there = new Set<string>()
      for (const w of s.walls) {
        assert.ok(w.y === 64 || [[1, 0, 0], [-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([x, y, z]) => there.has(key({ x: w.x + x, y: w.y + y, z: w.z + z }))), key(w))
        there.add(key(w))
      }
    }
    assert.equal(solid.size, stalls.flatMap((s) => s.walls).length - 2 * Math.floor((count - 1) / 2), 'only the walls between two pairs are shared')
  }
})

test('finds room for a row', async () => {
  const area = { from: { x: 0, y: 63, z: 0 }, to: { x: 20, y: 68, z: 9 } }, pillar = new Set(['10 64 5'])
  const what = (x: number, y: number, z: number) => y <= 63 ? 'floor' : pillar.has(`${x} ${y} ${z}`) ? 'other' : 'free'
  const first = (await findRow(area, 8, { x: 10, y: 64, z: 0 }, what, new Set(), () => {}))!
  assert.ok(first && first.count >= 6, JSON.stringify(first))
  const taken = new Set(row(first).flatMap((s) => [...s.walls, s.cell, s.gate, s.lectern, s.torch]).map(key)), way = new Set(footprint(first).free.map(key).filter((k) => !taken.has(k)))
  assert.ok(!footprint(first).free.some((p) => pillar.has(key(p))))
  const next = await findRow(area, 8, { x: 10, y: 64, z: 0 }, (x, y, z) => taken.has(`${x} ${y} ${z}`) ? 'other' : what(x, y, z), way, () => {})
  if (next) for (const s of row(next)) for (const p of [...s.walls, s.cell, s.gate]) assert.ok(!taken.has(key(p)) && !way.has(key(p)))
  assert.equal(await findRow({ from: area.from, to: { x: 3, y: 68, z: 3 } }, 4, area.from, what, new Set(), () => {}), null)
  assert.equal(long(1), 4)
  assert.equal(long(4), 11)
})
