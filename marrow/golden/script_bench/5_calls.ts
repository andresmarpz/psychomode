// 5,000,000 calls of a small function. ns per call, with the round of the loop around it.
// @ops 5000000
function add(a: number, b: number) {
  return a + b
}
function run(n: number) {
  let s = 0
  for (let i = 0; i < n; i++) s = add(s, i)
  return s
}
console.log(run(5000000))
