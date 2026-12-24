// Moves things to and fro between an array, variables that closures share and properties, with garbage made in between,
// so that a collector which misses a write frees what is still there.
function box() {
  let v: any = null
  return { put: (x: any) => { v = x }, take: () => { const x = v; v = null; return x } }
}
function garbage(n: number) {
  for (let i = 0; i < 6; i++) { const t = { a: [i, n], b: 'junk ' + i, c: { d: n } } }
}
const boxes: any[] = [], list: any[] = [], held: any = {}, wide: any = {}
for (let i = 0; i < 12; i++) {
  boxes.push(box())
  list.push({ id: i, name: 'thing ' + i, parts: [i, i + 1] })
}
for (let round = 0; round < 25; round++) {
  for (let i = 0; i < 12; i++) { boxes[i].put(list[i]); list[i] = null }
  garbage(round)
  for (let i = 0; i < 12; i++) held['p' + i] = boxes[i].take()
  garbage(round)
  for (let i = 11; i >= 0; i--) { list[i] = held['p' + i]; held['p' + i] = null }
  garbage(round)
  // Properties that move down when one before them is taken away.
  for (let i = 0; i < 8; i++) wide['w' + i] = { n: i, round }
  for (let i = 0; i < 7; i++) { delete wide['w' + i]; garbage(i) }
  if (wide.w7.round !== round) console.log('lost', round)
  delete wide.w7
}
// From array to array in both directions, so that one of the two is behind the collector whichever it looks at first.
const left: any[] = [], right: any[] = []
for (let i = 0; i < 20; i++) { left.push({ v: 'v' + i }); right.push(null) }
for (let round = 0; round < 40; round++) {
  for (let i = 19; i >= 0; i--) { right[i] = left[i]; left[i] = null }
  garbage(round)
  for (let i = 0; i < 20; i++) { left[i] = right[i]; right[i] = null }
  garbage(round)
  const stack: any[] = []
  for (let i = 0; i < 20; i++) { stack.push(left[i]); left[i] = null }
  garbage(round)
  for (let i = 0; i < 20; i++) left[i] = stack[i]
}
let row = ''
for (const t of left) row += t.v + ' '
console.log(row)
// The same between variables that closures hold.
const one: any[] = [], two: any[] = []
for (let i = 0; i < 16; i++) {
  one.push(box())
  two.push(box())
  one[i].put({ v: 'c' + i })
}
for (let round = 0; round < 40; round++) {
  for (let i = 0; i < 16; i++) two[i].put(one[i].take())
  garbage(round)
  for (let i = 15; i >= 0; i--) one[i].put(two[i].take())
  garbage(round)
}
let cells = ''
for (const b of one) cells += b.take().v + ' '
console.log(cells)
// An object that lives on, whose properties move down each time one before them is taken away.
const ring: any = {}
for (let i = 0; i < 24; i++) ring['r' + i] = { tag: 't' + i }
for (let round = 0; round < 400; round++) {
  const key = 'r' + (round * 7) % 24
  const value = ring[key]
  delete ring[key]
  if (round % 5 === 0) garbage(round)
  ring[key] = value
}
let turned = ''
for (let i = 0; i < 24; i++) turned += ring['r' + i] === undefined ? 'gone ' : ring['r' + i].tag + ' '
console.log(turned)
let out = ''
for (const t of list) out += t.name + '/' + t.id + '/' + t.parts[1] + ' '
console.log(out)
