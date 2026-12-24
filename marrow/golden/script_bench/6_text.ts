// A text of 100 KB built by += 8 characters, 5 times over. ns per +=.
// @ops 64000
function run() {
  let t = ''
  for (let i = 0; i < 12800; i++) t += 'abcdefg '
  return t.length
}
let n = 0
for (let k = 0; k < 5; k++) n += run()
console.log(n)
