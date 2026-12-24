let out = ''
for (const c of 'abc') out += c + '.'
console.log(out)
const fns: (() => number)[] = []
for (const i of [1, 2, 3]) fns.push(() => i)
for (let j = 4; j < 7; j++) fns.push(() => j)
let seen = ''
for (const f of fns) seen += f()
console.log(seen)
let n = 0
do n++; while (n < 5)
console.log(n)
do { if (n-- > 2) continue; break } while (true)
console.log(n)
for (const v of [1, 2, 3, 4]) {
  if (v === 2) continue
  if (v === 4) break
  console.log('v', v)
}
let it: number
for (it of [9, 8]) {}
console.log(it!)
const grow = [1]
for (const g of grow) if (g < 5) grow.push(g + 1)
console.log(grow.length)
for (const i in ['x', 'y']) console.log(typeof i, i)
