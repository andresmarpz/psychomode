// @description Goes to a place and then only waits, for the test of who moves the character meanwhile.
// @param x number 0 Where
// @param y number 0 Where
// @param z number 0 Where
await player.goTo({ x: args.x, y: args.y, z: args.z })
ui.status('waits')
await tick(4000)