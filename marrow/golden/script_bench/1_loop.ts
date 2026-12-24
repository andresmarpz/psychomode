// 20,000,000 rounds of arithmetic on locals. ns per round.
// @ops 20000000
function run(n: number) {
  let s = 0
  for (let i = 0; i < n; i++) s = (s + i * 3) % 1000003
  return s
}
console.log(run(20000000))
