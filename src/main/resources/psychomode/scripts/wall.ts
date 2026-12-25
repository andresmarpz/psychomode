// @name Wall
// @description Builds a wall or a floor from where you look, going to the right.
// @param block text cobblestone What to build with
// @param shape choice(wall|floor) wall
// @param length number 12 How long
// @param height number 3 How high, or how deep a floor is
import { FILLERS, FREE, clear, orders } from './lib.ts'

const from = player.target()
if (!from || 'entity' in from) throw new Error('Look at the block where it should begin')
const start: Pos = from
const { yaw } = player.state()
// The four directions, and what is right of each.
const facing = Math.round(yaw / 90) & 3
const [fx, fz] = [[0, 1], [-1, 0], [0, -1], [1, 0]][facing]
const [rx, rz] = [-fz, fx]

type Cell = Pos & { state: string }
/** What is still free of it. */
function plan() {
  const cells: Cell[] = []
  for (let h = 0; h < args.height; h++) {
    for (let i = 0; i < args.length; i++) {
      // Every other row runs back, so nobody walks a row for nothing.
      const l = h % 2 ? args.length - 1 - i : i
      const at = args.shape === 'floor' ? { x: start.x + rx * l + fx * h, y: start.y, z: start.z + rz * l + fz * h } : { x: start.x + rx * l, y: start.y + 1 + h, z: start.z + rz * l }
      // What is there already stays, such as the ground a floor begins at.
      if (world.is(at, FREE)) cells.push({ ...at, state: args.block })
    }
  }
  if (inventory.count(args.block) < cells.length) ui.toast('Wall', `${cells.length} ${args.block} are needed, ${inventory.count(args.block)} are there`)
  return cells
}

const order = orders(args)
/** `planned` has the cells of the plans before too: what is built of them stays when the wall changes. */
const planned: Cell[] = []
let blocks: Cell[] = [], built = 0, out: string[] = []
const rest = () => blocks.filter((b) => !world.is(b, b.state))
/** To where most of it can be placed, on scaffolding when it is too high. */
const go = () => player.goTo(rest(), { build: true }).catch((error) => {
  if (order.changed()) throw error
  return player.goTo(rest(), { build: true, place: FILLERS })
}).then(() => true, () => false)

async function build() {
  for (let idle = 0; rest().length && idle < 3 && !order.changed();) {
    const before = rest().length, all = built + blocks.length
    ui.status(`${all - before} of ${all}`, 1 - before / all)
    if (await go()) {
      // In the order of the plan: with the smallest turn first it picked here and there, and the view bobbed.
      out = (await player.build(rest(), { patience: 4 })).missing
      if (out.length) break
    }
    idle = rest().length < before ? 0 : idle + 1
    if (idle) await tick(10)
  }
  const same = (a: Pos, b: Pos) => a.x === b.x && a.y === b.y && a.z === b.z
  if (!order.changed()) await clear(player.scaffolding().filter((b) => !blocks.some((o) => same(o, b)) && !planned.some((o) => same(o, b) && world.is(b, o.state))))
}

do {
  order.take()
  built += blocks.length - rest().length
  blocks = plan()
  planned.push(...blocks)
  out = []
  try {
    await build()
  } catch (error) {
    if (!order.changed()) throw error
  }
} while (order.changed())
const left = rest().length
if (left) ui.toast('Wall', out.length ? `Out of ${out.join(', ')}` : `${left} blocks could not be placed`)
built + blocks.length - left
