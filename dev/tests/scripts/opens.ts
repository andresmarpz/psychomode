// @description Opens a chest and keeps it open, for a test that stops it on the way.
// @param x number 0 Where
// @param y number 0 Where
// @param z number 0 Where
await player.interact({ x: args.x, y: args.y, z: args.z }, { menu: true })
await tick(400)
