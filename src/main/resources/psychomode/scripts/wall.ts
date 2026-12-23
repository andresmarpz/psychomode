// @name Wall
// @description Builds a wall or a floor from where you look, going to the right.
// @param block text cobblestone What to build with
// @param shape choice(wall|floor) wall
// @param length number 12 How long
// @param height number 3 How high, or how deep a floor is
import { FILLERS, FREE, clear } from './lib.ts'

const from = player.target()
if (!from || 'entity' in from) throw new Error('Look at the block where it should begin')
const { yaw } = player.state()
// The four directions, and what is right of each.
const facing = Math.round(yaw / 90) & 3
const [fx, fz] = [[0, 1], [-1, 0], [0, -1], [1, 0]][facing]
const [rx, rz] = [-fz, fx]

const blocks: (Pos & { block: string })[] = []
for (let h = 0; h < args.height; h++) {
  for (let i = 0; i < args.length; i++) {
    // Every other row runs back, so nobody walks a row for nothing.
    const l = h % 2 ? args.length - 1 - i : i
    const at = args.shape === 'floor' ? { x: from.x + rx * l + fx * h, y: from.y, z: from.z + rz * l + fz * h } : { x: from.x + rx * l, y: from.y + 1 + h, z: from.z + rz * l }
    // What is there already stays, such as the ground a floor begins at.
    if (world.is(at, FREE)) blocks.push({ ...at, block: args.block })
  }
}
const need = blocks.length
if (inventory.count(args.block) < need) ui.toast('Wall', `${need} ${args.block} are needed, ${inventory.count(args.block)} are there`)

const rest = () => blocks.filter((b) => !world.is(b, args.block))
/** To where most of it can be placed, on scaffolding when it is too high. */
const go = () => player.goTo(rest(), { build: true }).catch(() => player.goTo(rest(), { build: true, place: FILLERS })).then(() => true, () => false)

let out: string[] = []
for (let idle = 0; rest().length && idle < 3;) {
  const before = rest().length
  ui.status(`${need - before} of ${need}`, 1 - before / need)
  if (await go()) {
    out = (await player.build(rest(), { patience: 4, anyOrder: true })).missing
    if (out.length) break
  }
  idle = rest().length < before ? 0 : idle + 1
  if (idle) await tick(10)
}
await clear(player.scaffolding().filter((b) => !blocks.some((o) => o.x === b.x && o.y === b.y && o.z === b.z)))
const left = rest().length
if (left) ui.toast('Wall', out.length ? `Out of ${out.join(', ')}` : `${left} blocks could not be placed`)
need - left
