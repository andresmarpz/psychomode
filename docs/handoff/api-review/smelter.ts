// @name Smelter
// @description Smelts all raw iron in the nearest furnace.
const [furnace] = await world.find('furnace', { range: 16 })
if (!furnace) throw new Error('no furnace near')
await player.goTo(furnace, { touch: true })
await player.interact(furnace, { menu: true })
const n = await container.put('raw_iron')
await container.put('coal', Math.ceil(n / 8))
let got = 0
while (got < n) {
  await until(() => container.state()?.items.some((i) => i.slot === 2), 300)
  got += await container.take('iron_ingot')
}
container.close()
got