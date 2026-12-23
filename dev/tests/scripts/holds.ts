// @description Opens a chest, takes a stack on the cursor if it is told to, and waits, for a test that disturbs it.
// @param x number 0 Where
// @param y number 0 Where
// @param z number 0 Where
// @param slot number -1 What to take on the cursor
// @param wait number 400 For how many ticks
await player.interact({ x: args.x, y: args.y, z: args.z }, { menu: true })
if (args.slot >= 0) container.click(args.slot)
if (args.wait) await tick(args.wait)
