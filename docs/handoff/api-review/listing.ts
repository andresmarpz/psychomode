// @name What is in my chests
// @description Lists what is in the chests around me.
const all: Record<string, number> = {}
for (const chest of await world.find('chest', { range: 16 })) {
  await player.goTo(chest, { touch: true })
  await player.interact(chest, { menu: true })
  for (const item of container.state()!.items) all[item.id] = (all[item.id] ?? 0) + item.count
  container.close()
}
for (const id in all) ui.message(`${all[id]} ${id}`)
all