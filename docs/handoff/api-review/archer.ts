// @name Fighter
// @description Fights the nearest monster until it is gone.
const foe = world.entities({ hostile: true, range: 20 })[0]
if (!foe) throw new Error('no monster near')
player.hold('*_sword')
let hits = 0
while (world.entity(foe)) {
  await player.goTo(foe, { within: 2.5 })
  if (await player.attack(foe)) hits++
}
hits