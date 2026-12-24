const pair: [number, string] = [1, 'two']
const [a, b] = pair
const [c, d = 4, ...more] = [3, undefined, 5, 6]
const { x, y: why = 10, z: { deep } = { deep: 'none' }, ...others } = { x: 1, q: 2, r: 3 } as any
console.log(a, b, c, d, more.length, more[0], more[1])
console.log(x, why, deep, others.q, others.r, 'x' in others)
let m = 1, n = 2
;[m, n] = [n, m]
console.log(m, n)
const box = { left: 0, right: 0 }
;[box.left, box.right] = [8, 9]
console.log(box.left + box.right)
let p = 0, q = 0
;({ p, q = 5 } = { p: 3 } as any)
console.log(p, q)
const [first, second] = 'hi'
console.log(first, second)
function takes({ name, size = 2 }: { name: string; size?: number }, [u, v]: number[] = [1, 1]) {
  return `${name} ${size} ${u + v}`
}
console.log(takes({ name: 'n' }), takes({ name: 'm', size: 9 }, [20, 3]))
for (const [key, value] of [['a', 1], ['b', 2]] as [string, number][]) console.log(key, value)
const k = 'computed'
const { [k]: got } = { computed: 'yes' }
console.log(got)
const [, two, , four = 40] = [1, 2, 3]
console.log(two, four)
