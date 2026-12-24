console.log(5 & 3, 5 | 3, 5 ^ 3, ~5, 1 << 31, -8 >> 1, -8 >>> 28, 2 ** 31 | 0, 4294967297 & 3, NaN | 0, 2.9 | 0, -2.9 | 0)
let a = 0, b: number | null = null, c = 7
a ||= 4; b ??= 9; c &&= c + 1
a ||= 100; b ??= 100
let d = 0
d &&= 100
console.log(a, b, c, d)
const o: any = { x: 1, y: 2, 3: 'three', 1: 'one' }
console.log('x' in o, 'z' in o, 0 in [1], 1 in [1], 'length' in [])
console.log(delete o.x, 'x' in o, o.y, void 0, typeof void 0)
let keys = ''
for (const k in o) keys += k + ';'
console.log(keys)
let bits = 5
bits &= 6; bits |= 8; bits ^= 1; bits <<= 2; bits >>= 1; bits >>>= 1
console.log(bits)
