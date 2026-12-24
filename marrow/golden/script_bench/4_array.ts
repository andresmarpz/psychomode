// 100,000 pushes, then 100,000 reads and writes by index, 20 times over. ns per push, read or write.
// @ops 6000000
function run() {
  const a: number[] = []
  for (let i = 0; i < 100000; i++) a.push(i)
  let s = 0
  for (let i = 0; i < a.length; i++) {
    s += a[i]
    a[i] = s % 1000
  }
  return s
}
let last = 0
for (let k = 0; k < 20; k++) last = run()
console.log(last)
