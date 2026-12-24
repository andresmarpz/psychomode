// @name Pickaxe
// @description Makes a stone pickaxe out of logs and cobblestone.
const { steps, missing } = inventory.plan({ stone_pickaxe: 1 })
if (Object.keys(missing).length) throw new Error(`missing: ${JSON.stringify(missing)}`)
for (const s of steps) {
  if (s.at === 'crafting_table' && !(await world.find('crafting_table', { range: 4 })).length) {
    const { at } = player.state()
    await player.place({ x: at.x + 1, y: at.y, z: at.z }, 'crafting_table')
  }
  await inventory.craft(s.id, s.count)
}
inventory.count('stone_pickaxe')