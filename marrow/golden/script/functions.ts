const fact = function f(n: number): number { return n <= 1 ? 1 : n * f(n - 1) }
console.log(fact(5))
function defaults(a: number, b = a * 2, c = b + 1) { return [a, b, c] }
const [x, y, z] = defaults(1)
console.log(x, y, z, defaults(1, undefined, 0)[1], defaults(1, 5)[2])
function id<T>(v: T): T { return v }
console.log(id<string>('typed'), id<number[]>([1]).length)
async function later() { await tick(); return 'ran' }
console.log(await later())
let early = 0
function bump() { early += 1; return early }
console.log(bump() + bump() * 10)
