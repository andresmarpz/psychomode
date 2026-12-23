// @description Takes one step and goes on running, as a guard does after a fight.
// @background
const { x, y, z } = player.pos()
await player.goTo({ x: Math.floor(x) + 1, y, z: Math.floor(z) })
ui.status('done')
await forever()
