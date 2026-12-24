// @name Bridge
// @description Builds a bridge straight ahead.
// @param length number 6 How long
const { block, yaw } = player.state()
const dx = -Math.round(Math.sin(yaw * Math.PI / 180)), dz = Math.round(Math.cos(yaw * Math.PI / 180))
const blocks = []
for (let i = 1; i <= args.length; i++) blocks.push({ x: block.x + dx * i, y: block.y - 1, z: block.z + dz * i, block: 'cobblestone' })
const building = player.build(blocks, { patience: 100 })
await player.goTo({ x: block.x + dx * args.length, y: block.y, z: block.z + dz * args.length }, { place: 'cobblestone' })
await building