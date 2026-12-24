let n = 0
console.log(await until(() => ++n > 3 && n), await until(() => false, 2))
let runs = 0
const stop = every(2, () => { runs++ })
await sleep(0.5)
stop()
const after = runs
await tick(10)
console.log(after > 3, runs === after, typeof on, typeof next, typeof region, typeof withBody)
const from = ticks()
await sleep(1)
console.log(ticks() - from)
