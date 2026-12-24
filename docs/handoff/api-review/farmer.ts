// @name Potato farmer
// @description Harvests ripe potatoes and plants them again.
let n = 0
for (const p of await world.find('potatoes[age=7]', { range: 16 })) {
  await player.goTo(p, { touch: true })
  await player.mine(p)
  await player.place(p, 'potatoes')
  n++
}
n