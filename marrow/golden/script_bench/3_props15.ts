// An object of 15 names: in each round 3 reads and 2 writes, of names spread over it. ns per access, 5 a round.
// @ops 22500000
function run(n: number) {
  const o = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, i: 9, j: 10, k: 11, l: 12, m: 13, n: 14, o: 15 }
  for (let r = 0; r < n; r++) {
    o.a = o.h + o.o
    o.o = o.a % 7
  }
  return o.a + o.o
}
console.log(run(4500000))
