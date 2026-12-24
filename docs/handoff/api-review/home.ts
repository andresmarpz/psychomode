// @name Go home
// @description Walks to a place with a name.
// @param place text home Where to
const to = places.get(args.place)
if (!to) throw new Error(`there is no place ${args.place}`)
if (to.dimension !== player.state().dimension) throw new Error('that is in another dimension')
await player.goTo(to, { within: 2 })