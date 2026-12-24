const a = [5, 1, 4, 1, 3]
console.log(a.map((x) => x * 2), a.filter((x, i) => i % 2 === 0), a.find((x) => x > 3), a.findIndex((x) => x === 4))
console.log(a.some((x) => x === 3), a.every((x) => x > 0), a.reduce((s, x) => s + x), a.reduce((s, x) => s + x, 'n'))
console.log(a.slice().sort(), a.slice().sort((x, y) => y - x), [10, 9, 1, undefined, 2].sort())
console.log(a.includes(4), a.indexOf(1), a.lastIndexOf(1), a.indexOf(9), [NaN].includes(NaN), [NaN].indexOf(NaN))
console.log(a.join(), a.join('-'), [1, null, undefined, [2, [3]]].join(), a.at(-1), a.at(9))
console.log(a.slice(1, 3), a.slice(-2), a.concat([1], 2, [[3]]), a.length)
const b = [1, 2, 3, 4, 5]
console.log(b.splice(1, 2), b, b.splice(1, 0, 'x', 'y'), b, b.splice(-1), b)
console.log(b.shift(), b.pop(), b.unshift(7, 8), b, b.reverse(), [].pop(), [].shift())
console.log([[1, 2], [3], 4].flat(), [[1, [2, [3]]]].flat(2), [1, 2].flatMap((x) => [x, x * 10]))
console.log(Array.from({ length: 3 }, (_, i) => i * i), Array.from('h\u{1F600}'), Array.isArray([]), Array.isArray('a'))
console.log([3, 1, 2].reverse(), new Array(3).fill(0), [1, 2, 3].findLast((x) => x < 3), [...[1, 2].entries()])
const people = [{ n: 'b', age: 3 }, { n: 'a', age: 3 }, { n: 'c', age: 1 }]
console.log(people.sort((x, y) => x.age - y.age).map((p) => p.n).join(''))
const many = []
for (let i = 0; i < 500; i++) many.push((i * 7919) % 503)
const sorted = many.slice().sort((x, y) => x - y)
console.log(sorted.every((v, i) => i === 0 || sorted[i - 1] <= v), sorted.length, sorted[0], sorted.at(-1))
let seen = 0
a.forEach((x, i, all) => { seen += x * i + all.length })
console.log(seen, [1, 2, 3].map(String), ['1', '', 'a'].filter(Boolean), ['3', '4'].map(Number))
try { [].reduce((s, x) => s) } catch (e) { console.log(e.name, e.message) }
try { [1].map(5 as any) } catch (e) { console.log(e.name) }
console.log([1, [2]].toString(), [1, 2] + '', new Error('x').toString(), (5).toString(), true ? 'ok' : '')
