// @name Bridge
// @description Builds a bridge straight ahead.
// @param length number 6 How long
const { at, yaw } = player.state()
const dx = -Math.round(Math.sin(yaw * Math.PI / 180)), dz = Math.round(Math.cos(yaw * Math.PI / 180))
const blocks = []
for (let i = 1; i <= args.length; i++) blocks.push({ x: at.x + dx * i, y: at.y - 1, z: at.z + dz * i, state: 'cobblestone' })
const building = player.build(blocks, { patience: 100 })
await player.goTo({ x: at.x + dx * args.length, y: at.y, z: at.z + dz * args.length }, { place: 'cobblestone' })
await building