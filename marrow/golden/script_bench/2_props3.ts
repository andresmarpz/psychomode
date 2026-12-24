// An object of 3 names: in each round 3 reads and 2 writes. ns per access, 5 a round.
// @ops 22500000
function run(n: number) {
  const o = { a: 1, b: 2, c: 3 }
  for (let i = 0; i < n; i++) {
    o.a = o.b + o.c
    o.c = o.a % 7
  }
  return o.a + o.c
}
console.log(run(4500000))
