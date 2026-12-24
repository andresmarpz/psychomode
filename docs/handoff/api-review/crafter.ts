// @name Pickaxe
// @description Makes a stone pickaxe out of logs and cobblestone.
const { steps, missing } = inventory.plan({ stone_pickaxe: 1 })
if (Object.keys(missing).length) throw new Error(`missing: ${JSON.stringify(missing)}`)
for (const s of steps) {
  if (s.at === 'crafting_table' && !(await world.find('crafting_table', { range: 4 })).length) {
    const { block } = player.state()
    await player.place({ x: block.x + 1, y: block.y, z: block.z }, 'crafting_table')
  }
  await inventory.craft(s.id, s.count)
}
inventory.count('stone_pickaxe')