// The longest one instruction: a push that has to move an array of millions.
const a: number[] = []
for (let i = 0; i < 9000000; i++) a.push(i)
console.log(a.length)
