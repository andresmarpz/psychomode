// @name Snack
// @description Eats when hungry, and says when I get hurt.
// @param below number 14 Eats when food is below this
// @param seconds number 5 How long
let bites = 0
on('hurt', (e) => ui.toast('Ouch', `${e.lost} lost, ${e.health} left`))
every(20, async () => { if (player.state().food < args.below && await player.eat()) bites++ })
await sleep(args.seconds)
bites