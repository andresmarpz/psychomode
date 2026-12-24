// @name Light up
// @description Puts torches where monsters could spawn.
// @param range number 8 How far
let placed = 0
const floor = await world.find('stone', { range: args.range, open: true, limit: 400 })
for (const f of floor) {
  const at = { x: f.x, y: f.y + 1, z: f.z }
  if (!world.is(at, 'air') || world.light(at).block > 0) continue
  if (!inventory.count('torch')) break
  await player.goTo([{ ...at, state: 'torch' }], { build: true })
  await player.place(at, 'torch')
  await tick(5)
  placed++
}
ui.message(`${placed} torches`)
placed