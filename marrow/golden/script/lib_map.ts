const m = new Map<string, number>([['a', 1], ['b', 2]])
m.set('c', 3).set('a', 10)
console.log(m.get('a'), m.get('zz'), m.has('b'), m.size, [...m], [...m.keys()], [...m.values()], [...m.entries()])
console.log(m.delete('b'), m.delete('b'), m.size, m.has('b'))
for (const [k, v] of m) console.log(k, v)
m.forEach((v, k) => console.log(k + '=' + v))
const keys = { id: 1 }
const n = new Map()
n.set(1, 'one').set('1', 'text').set(keys, 'obj').set(null, 'null').set(undefined, 'undef').set(true, 't').set(NaN, 'nan').set(-0, 'zero')
console.log(n.get(1), n.get('1'), n.get(keys), n.get({ id: 1 }), n.get(null), n.get(undefined), n.get(true), n.get(NaN), n.get(0), n.size)
const s = new Set([1, 2, 2, 3, 'a', 'a'])
console.log(s.size, s.has(2), s.has('2'), [...s], Array.from(s), [...s.values()])
s.add(4).add(1)
console.log(s.size, s.delete(1), [...s])
// Entries added while a loop runs are visited, and deleted ones are not.
const queue = new Set([0])
for (const x of queue) if (x < 200) { queue.add(x + 1); queue.delete(x) }
console.log(queue.size, [...queue])
const grow = new Set([0, 1])
let rounds = 0
for (const x of grow) { rounds++; if (x < 50) grow.add(x + 2) }
console.log(rounds, grow.size)
const big = new Map()
for (let i = 0; i < 1000; i++) big.set('k' + i, i)
for (let i = 0; i < 1000; i += 2) big.delete('k' + i)
console.log(big.size, big.get('k999'), big.get('k998'), [...big.keys()].slice(0, 3))
s.clear()
console.log(s.size, [...s], s instanceof Set, m instanceof Map, m instanceof Set, [] instanceof Array, typeof m)
console.log(new Map(m).size, Object.fromEntries(m), new Set('hello').size)
