// What the planner promises about every way it finds, in small random worlds. A plan is walked here step by step in a
// copy of the world that changes as it digs and builds; none of this uses the planner's own idea of what is safe.
import assert from 'node:assert/strict'
import { gen, property } from '@anomaly/tear/pbt'
import { propTest } from '@anomaly/tear/pbt/node'
import { java } from './java.ts'

const SIZE = 5, HEIGHT = 8, SAFE_DROP = 3
type At = [number, number, number]
interface Step { at: At; move: string; dig: At[] }
interface Plan { complete?: boolean; steps?: Step[] }

class World {
  cells: string[]
  constructor(cells: string) { this.cells = [...cells] }
  index = ([x, y, z]: At) => (x < 0 || y < 0 || z < 0 || x >= SIZE || z >= SIZE || y >= HEIGHT ? -1 : (y * SIZE + z) * SIZE + x)
  at = (p: At) => this.cells[this.index(p)] ?? '?'
  set(p: At, c: string) { this.cells[this.index(p)] = c }
  open = (p: At) => '.~H'.includes(this.at(p))
  solid = (p: At) => '#Bs'.includes(this.at(p))
  holds = ([x, y, z]: At) => this.solid([x, y - 1, z]) || '~H'.includes(this.at([x, y, z])) || this.at([x, y - 1, z]) === 'H'
}

const beside = ([x, y, z]: At): At[] => [[x, y + 1, z], [x + 1, y, z], [x - 1, y, z], [x, y, z + 1], [x, y, z - 1]]

/** Walks a plan, and fails at the first step that a body could not take or would regret. */
function walk(world: World, from: At, plan: Plan, may: { dig: boolean; blocks: number }) {
  let [x, y, z] = from, blocks = may.blocks
  for (const [i, step] of plan.steps!.entries()) {
    const [tx, ty, tz] = step.at, name = `step ${i + 1}, ${step.move} to ${step.at}`
    const far = Math.abs(tx - x) + Math.abs(tz - z)
    assert.ok(far <= 2 && Math.abs(tx - x) <= 2, `${name}: too far from ${[x, y, z]}`)
    assert.ok(ty - y <= 1, `${name}: too high`)
    for (const d of step.dig) {
      const c = world.at(d)
      if (world.open(d)) continue
      assert.ok(may.dig, `${name}: digs without leave`)
      assert.ok('#s'.includes(c), `${name}: digs ${c} at ${d}`)
      for (const n of beside(d)) assert.ok(!'~!'.includes(world.at(n)), `${name}: lets ${world.at(n)} in at ${n}`)
      world.set(d, '.')
      // What lies on it and can fall comes down, and is dug as well.
      for (let k: At = [d[0], d[1] + 1, d[2]]; world.at(k) === 's'; k = [k[0], k[1] + 1, k[2]]) {
        for (const n of beside(k)) assert.ok(!'~!'.includes(world.at(n)), `${name}: sand lets ${world.at(n)} in at ${n}`)
        world.set(k, '.')
      }
    }
    if (step.move === 'PILLAR' || step.move === 'BRIDGE') {
      const under: At = [tx, ty - 1, tz]
      if (!world.solid(under)) {
        assert.equal(world.at(under), '.', `${name}: no room for a block`)
        assert.ok(blocks-- > 0, `${name}: has no block left`)
        world.set(under, '#')
      }
    }
    assert.ok(world.open([tx, ty, tz]), `${name}: feet in ${world.at([tx, ty, tz])}`)
    assert.ok(world.open([tx, ty + 1, tz]), `${name}: head in ${world.at([tx, ty + 1, tz])}`)
    assert.ok(world.holds([tx, ty, tz]), `${name}: nothing there to stand on`)
    if (ty > y && far) assert.ok(world.open([x, y + 2, z]), `${name}: hits its head`)
    if (y - ty > SAFE_DROP) assert.equal(world.at([tx, ty, tz]), '~', `${name}: falls ${y - ty} blocks`)
    // On the way down nothing is in between, and no lava.
    for (let h = ty; h <= y + 1; h++) if (far) assert.ok(world.open([tx, h, tz]), `${name}: ${world.at([tx, h, tz])} in the way at height ${h}`)
    if (far === 2 && Math.abs(tx - x) === 1) for (const c of [[tx, y, z], [x, y, tz], [tx, y + 1, z], [x, y + 1, tz]] as At[]) assert.ok(world.open(c), `${name}: cuts the corner at ${c}`)
    ;[x, y, z] = step.at
  }
  return [x, y, z]
}

/** Whether there is a way on foot over flat ground, which even the simplest planner must find. */
function flat(world: World, from: At, to: At) {
  const seen = new Set([String(from)]), queue = [from]
  for (let p; (p = queue.shift());) {
    if (String(p) === String(to)) return true
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n: At = [p[0] + dx, p[1], p[2] + dz]
      if (seen.has(String(n)) || world.at(n) !== '.' || world.at([n[0], n[1] + 1, n[2]]) !== '.' || !world.solid([n[0], n[1] - 1, n[2]])) continue
      seen.add(String(n))
      queue.push(n)
    }
  }
  return false
}

const place = gen.tuple(gen.int({ min: 0, max: SIZE - 1 }), gen.int({ min: 1, max: HEIGHT - 2 }), gen.int({ min: 0, max: SIZE - 1 }))
/** A box of one kind: a corner, how far it goes, and of what. Mostly air and stone; the rest is what makes trouble. */
const box = gen.tuple(
  place,
  gen.tuple(gen.int({ min: 0, max: 4 }), gen.int({ min: 0, max: 3 }), gen.int({ min: 0, max: 4 })),
  gen.oneOf(gen.constantFrom('#', '.'), gen.constantFrom('#', '.', 's', '~', '!', '|', 'H', 'B')),
)
const worlds = gen.record({
  /** What the lowest layer is of. */
  floor: gen.constantFrom('#', '#', '.', '!', '~'),
  boxes: gen.array(box, { maxLength: 9 }),
  from: place,
  to: place,
  dig: gen.bool(),
  blocks: gen.int({ min: 0, max: 6 }),
})

propTest('every way can be walked', { maxRuns: Number(process.env.RUNS ?? 5000), timeout: 600_000 }, property(worlds, async (w, cx) => {
  const { floor, boxes, from, to, dig, blocks } = w as { floor: string; boxes: [At, At, string][]; from: At; to: At; dig: boolean; blocks: number }
  const world = new World(floor.repeat(SIZE * SIZE) + '.'.repeat(SIZE * SIZE * (HEIGHT - 1)))
  for (const [[x, y, z], [w, h, d], c] of boxes) {
    for (let i = x; i <= Math.min(SIZE - 1, x + w); i++) for (let j = y; j <= Math.min(HEIGHT - 1, y + h); j++) for (let k = z; k <= Math.min(SIZE - 1, z + d); k++) world.set([i, j, k], c)
  }
  // The body stands where it is.
  for (const [p, c] of [[from, '.'], [[from[0], from[1] + 1, from[2]], '.'], [[from[0], from[1] - 1, from[2]], '#']] as [At, string][]) world.set(p, c)
  const plan = await java<Plan>({ op: 'plan', size: SIZE, height: HEIGHT, cells: world.cells.join(''), from, to, dig, blocks })
  if (!plan.steps) {
    cx.collect('no way')
    assert.ok(!flat(world, from, to), 'there is a way on foot')
    return
  }
  cx.collect(plan.steps.some((s) => s.dig.length) ? 'digs' : plan.steps.some((s) => /PILLAR|BRIDGE/.test(s.move)) ? 'builds' : 'walks')
  let end
  try {
    end = walk(world, from, plan, { dig, blocks })
  } catch (e) {
    e.message += `\nof ${plan.steps.map((s) => `${s.move} ${s.at}${s.dig.length ? ` dig ${s.dig.join(' ')}` : ''}`).join(' > ')}`
    throw e
  }
  if (plan.complete) assert.deepEqual(end, to, 'ends elsewhere')
}).cover('walks', 5).cover('digs', 3).cover('builds', 5))
