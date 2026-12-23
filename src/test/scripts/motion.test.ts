// The figures of how the character moves, with movements that are right and faults that are planted.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { figures, parse, type Frame } from '../../../dev/tests/scripts/motion.ts'

/** So many seconds at 60 frames a second, 20 ticks a second; `at` says what is different from standing still. */
const film = (seconds: number, at: (s: number, tick: number) => Partial<Frame>): Frame[] => Array.from({ length: Math.round(seconds * 60) }, (_, i) => {
  const s = i / 60, tick = Math.floor(s * 20 + 1e-9)
  return { ms: s * 1000, tick, yaw: 0, pitch: 0, x: 0, y: 0, z: 0, keys: 0, screen: 0, mob: -1, mobYaw: 0, mobPitch: 0, distance: 0, ...at(s, tick) }
})
/** From 0 to 1 within some seconds, softly at both ends. */
const soft = (s: number, within: number) => { const t = Math.min(1, Math.max(0, s / within)); return t * t * t * (10 - 15 * t + 6 * t * t) }

test('a soft turn has no jump, no flicker and its own speed', () => {
  const f = figures(film(1, (s) => ({ yaw: 90 * soft(s, 0.5) })))
  assert.equal(f.jumps, 0)
  assert.equal(f.flicker, 0)
  // The fastest moment of this curve is 1.875 times its mean speed.
  assert.ok(Math.abs(f.speed - 337) < 10, `${f.speed}`)
})
test('a view that snaps jumps when it starts and when it stops', () => {
  const f = figures(film(1, (s) => ({ yaw: s < 0.5 ? 0 : 40 })))
  assert.equal(f.jumps, 2)
  assert.ok(f.jump > 2000)
})
test('the same movement is the same at half the frames', () => {
  const swift = film(1, (s) => ({ yaw: 120 * soft(s, 0.25) })), all = figures(swift), half = figures(swift.filter((_, i) => i % 2 === 0))
  assert.ok(all.jumps === 0 && half.jumps === 0, JSON.stringify([all, half]))
  assert.ok(Math.abs(all.acceleration - half.acceleration) < all.acceleration * 0.2, JSON.stringify([all, half]))
})
test('a turn that stops dead is one jump', () => {
  assert.equal(figures(film(1, (s) => ({ yaw: Math.min(s, 0.5) ** 2 * 800 }))).jumps, 1)
})
test('the seam between 180 and -180 is no turn', () => {
  const f = figures(film(1, (s) => ({ yaw: ((170 + 20 * soft(s, 0.8) + 180) % 360) - 180 })))
  assert.ok(f.speed < 60 && f.jumps === 0, JSON.stringify(f))
})
test('a view that goes to and fro flickers, one that looks elsewhere and comes back later does not', () => {
  assert.ok(figures(film(1, (s) => ({ yaw: 6 * Math.sin(s * Math.PI * 2 * 4) }))).flicker >= 6)
  assert.equal(figures(film(2, (s) => ({ yaw: 30 * soft(s, 0.4) - 30 * soft(s - 1, 0.4) }))).flicker, 0)
})
test('a trembling hand of a degree is no flicker', () => {
  assert.equal(figures(film(1, (s) => ({ yaw: Math.sin(s * 40) }))).flicker, 0)
})
test('a view that is fixed to a monster is seen, wherever on it', () => {
  const mob = (s: number) => ({ mob: 7, mobYaw: 40 * Math.sin(s * 2), mobPitch: 5 })
  const f = figures(film(3, (s) => ({ ...mob(s), yaw: mob(s).mobYaw + 2, pitch: 8 })))
  assert.ok(f.lock > 0.95 && f.locked > 1, JSON.stringify(f))
})
test('one that follows it roughly is not fixed, nor one that rests while it stands', () => {
  const roughly = figures(film(3, (s) => ({ mob: 7, mobYaw: 40 * Math.sin(s * 2), yaw: 40 * Math.sin(s * 2 - 0.35) })))
  assert.ok(roughly.lock < 0.2, JSON.stringify(roughly))
  assert.equal(figures(film(2, () => ({ mob: 7, mobYaw: 3, yaw: 3 }))).lock, 0)
})
test('keys that flip are counted, and one that is held is not', () => {
  const flips = figures(film(1, (_, tick) => ({ keys: tick % 2 })))
  assert.ok(flips.taps >= 9 && flips.taps === flips.presses, JSON.stringify(flips))
  const held = figures(film(1, (_, tick) => ({ keys: tick > 2 && tick < 15 ? 1 : 0 })))
  assert.deepEqual([held.taps, held.presses], [0, 1])
})
test('a stop on the way is counted, but not one to dig, nor the start and the end', () => {
  // Walks, stands from 1 to 1.4 seconds, and walks on.
  const x = (s: number) => 4 * (Math.min(s, 1) + Math.max(0, s - 1.4))
  assert.equal(figures(film(2.4, (s) => ({ x: x(s) }))).stops, 1)
  assert.equal(figures(film(2.4, (s) => ({ x: x(s), keys: s > 1 && s < 1.4 ? 1 << 7 : 0 }))).stops, 0)
  assert.equal(figures(film(3, (s) => ({ x: 4 * Math.min(1, Math.max(0, s - 1)) }))).stops, 0)
})
test('a frame that took long says nothing of the view', () => {
  const f = figures(film(1, (s) => ({ yaw: s < 0.5 ? 0 : 40, ...(s < 0.5 ? {} : { ms: s * 1000 + 200 }) })))
  assert.deepEqual([f.jumps, f.hitches], [0, 1])
})
test('what was recorded is read back', () => {
  assert.deepEqual(parse('ms,tick,yaw\r\n1.5,0,-3\r\n18,1,4.25\r\n'), [{ ms: 1.5, tick: 0, yaw: -3 }, { ms: 18, tick: 1, yaw: 4.25 }])
})
