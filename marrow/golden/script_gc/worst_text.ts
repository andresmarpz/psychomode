// The longest one instruction: reading a text of 16 million units that was built by +=.
let t = ''
for (let i = 0; i < 2000000; i++) t += 'abcdefg '
console.log(t === 'x', t.length)
let u = t + '!'
console.log(u > 'a')
