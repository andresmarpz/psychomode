const a = [1, 2]
const b = [0, ...a, 3, ...'xy']
console.log(b.length, b[1], b[4], b[5])
function sum(first: number, ...rest: number[]) {
  let s = first
  for (const r of rest) s += r
  return s + ':' + rest.length
}
console.log(sum(1), sum(1, 2, 3), sum(...a), sum(10, ...a, 20))
const base = { x: 1, y: 2 }
const more = { ...base, y: 3, ...null, ...{ z: 4 } }
console.log(more.x, more.y, more.z, base.y)
const list: number[] = []
list.push(...a, ...a)
console.log(list.length)
