// @name Wall
// @description Builds a wall or a floor from where you look, going to the right.
// @param block text cobblestone What to build with
// @param shape choice(wall|floor) wall
// @param length number 12 How long
// @param height number 3 How high, or how deep a floor is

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
    if (!world.is(at, args.block)) blocks.push({ ...at, block: args.block })
  }
}
const need = blocks.length
if (inventory.count(args.block) < need) ui.toast('Wall', `${need} ${args.block} are needed, ${inventory.count(args.block)} are there`)

let running = true
const building = player.build(blocks, { patience: 60 }).finally(() => { running = false })
while (running) {
  const rest = blocks.filter((b) => !world.is(b, args.block))
  ui.status(`${need - rest.length} of ${need}`, 1 - rest.length / need)
  const me = player.pos()
  // It builds what is near; the walk leads to the next one that is not.
  const next = rest.find((b) => Math.hypot(b.x + 0.5 - me.x, b.y - me.y - 1, b.z + 0.5 - me.z) > 3.5) ?? rest[0]
  if (next) await player.goTo([next], { build: true }).catch(() => player.goTo(next, { reach: 3 })).catch(() => {})
  await tick(4)
}
const { placed, left, missing } = await building
if (left) ui.toast('Wall', missing.length ? `Out of ${missing.join(', ')}` : `${left} blocks could not be placed`)
placed
