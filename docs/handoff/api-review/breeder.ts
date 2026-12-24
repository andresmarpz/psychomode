// @name Breeder
// @description Feeds two cows.
let fed = 0
for (const cow of world.entities({ type: 'cow', range: 16 }).filter((c) => !c.baby).slice(0, 2)) {
  await player.goTo(cow, { within: 2 })
  await player.interact(cow, { item: 'wheat' })
  fed++
}
const calf = await until(() => world.entities({ type: 'cow' }).find((c) => c.baby), 200)
;[fed, !!calf]