// About 200 MB alive (counted as the engine counts), then short-lived objects for a while.
// @ops 3000000
const keep: any[] = []
for (let i = 0; i < 524288; i++) keep.push({ x: i, y: 'item ' + i, z: [i, i] })
let last = 0
for (let i = 0; i < 3000000; i++) {
  const o = { a: i, b: [i] }
  last = o.a + o.b[0]
  if (i % 100 === 0) keep[i % keep.length] = { x: i, y: 'new ' + i, z: [i] }
}
console.log(keep.length, last)
