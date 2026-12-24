// What Node answers, for the Blood tests of pm_text. Seeded: run again, it writes the same files.
//   node marrow/golden/TextGolden.mjs
import { writeFileSync } from 'node:fs'

let seed = 0x9e3779b97f4a7c15n
const MASK = (1n << 64n) - 1n
function bits64() {
  seed ^= (seed << 13n) & MASK
  seed ^= seed >> 7n
  seed ^= (seed << 17n) & MASK
  return seed
}
const below = (n) => Number(bits64() % BigInt(n))
const pick = (all) => all[below(all.length)]

const view = new DataView(new ArrayBuffer(8))
const fromBits = (b) => (view.setBigUint64(0, BigInt.asUintN(64, b)), view.getFloat64(0))
const toBits = (x) => (view.setFloat64(0, x), view.getBigUint64(0))
const hex = (x) => (Number.isNaN(x) ? 'nan' : toBits(x).toString(16))
/** A string as its code units, four hex digits each; "-" for the empty one. */
const units = (s) => Array.from({ length: s.length }, (_, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('') || '-'
const save = (name, lines) => {
  writeFileSync(new URL(name, import.meta.url), lines.join('\n') + '\n')
  console.log(name, lines.length)
}

// ---------- numbers ----------

function number() {
  switch (below(8)) {
    case 0: return fromBits(bits64())
    case 1: return below(2000000) - 1000000
    case 2: return (below(2000000) - 1000000) / pick([2, 4, 8, 10, 100, 1000, 16, 64, 1024])
    case 3: return (below(2) ? -1 : 1) * Number(bits64() % 100000000000000000n) * 10 ** (below(50) - 25)
    case 4: return Number(bits64()) * (below(2) ? 1 : 1024)
    case 5: return fromBits((BigInt(below(2)) << 63n) | (BigInt(950 + below(150)) << 52n) | (bits64() >> 12n))
    case 6: return (below(200001) - 100000 + 0.5) / pick([1, 10, 100, 1000, 10000])
    default: return fromBits(toBits(10 ** (below(60) - 30)) + BigInt(below(5) - 2))
  }
}
const edges = [0, -0, 1, -1, NaN, Infinity, -Infinity, 0.1, 0.2, 0.3, 0.5, 1.5, 2.5, -2.5, 1.005, 1.45, 100, 1e20, 1e21,
  123e18, 1e22, 1e23, 1e-6, 1e-7, 1.5e-7, 5e-324, -5e-324, 2.2250738585072014e-308, 1.7976931348623157e308,
  2 ** 31, 2 ** 32, 2 ** 53, 2 ** 53 - 1, 2 ** 63, 2 ** 64, 1e15, 1e16, 1e17, 0.000001234, 1234567.891, -1e-10, 4.35,
  8.345, 1.255, 0.045, 1e-101, 999.9999999999999, 0.9999999999999999, 36, 35, 255, 4294967295.5]

const written = []
for (let i = 0; i < 6000; i++) {
  const x = i < edges.length ? edges[i] : number()
  const digits = i % 3 === 0 ? below(101) : below(8)
  const radix = i % 2 === 0 ? pick([2, 16, 8, 36]) : 2 + below(35)
  written.push([hex(x), String(x), digits, x.toFixed(digits), below(4), x.toFixed(written.length % 4),
    radix, x.toString(radix)].join('\t'))
}
save('text_numbers.txt', written)

const spaces = ['', ' ', '\t', '\n', '\r', '\v', '\f', '\u00a0', '\ufeff', '\u2028', '\u2029', '\u1680', '\u2003', '\u3000',
  '\u202f', '\u205f', '\u200b', '\u0085', '\u180e']
const pieces = ['0', '1', '2', '7', '9', '00', '123', '456789', '.', '.', 'e', 'E', '+', '-', 'x', 'X', 'o', 'b', 'a', 'f', 'z',
  'Infinity', 'Inf', 'NaN', 'n', '_', ',', ' ', '0x', '0b', '0o', '1e', 'e+', 'é', '😀', '１']
const read = []
const fixed = ['', ' ', '0', '-0', '+0', '1', '-1', '.5', '5.', '.', '-.5', '+.5e-3', '1e400', '-1e400', '1e-400', '1e999999999999999999',
  '0e999999999999999999', '1e+0000000000000000000001', 'Infinity', '-Infinity', '+Infinity', 'infinity', 'inf', 'nan', '0x', '0x10', '-0x10',
  '+0x10', '0X1F', '0b101', '0o17', '0b2', '010', '08', '1_000', '1,5', '12px', '  42  ', '\u00a0 7 \ufeff', '9007199254740993',
  '2.2250738585072011e-308', '2.4703282292062328e-324', '2.4703282292062327e-324', '1.7976931348623159e308', '0.1e1', '1.e5', 'e5',
  '.e5', '1e', '1e+', '-', '+', '--1', '1-1', '123456789012345678901234567890', '0.1000000000000000055511151231257827021181583404541015625',
  '0x' + 'f'.repeat(13), '0x' + 'f'.repeat(14), '0x20000000000001', '0x20000000000003', '0x' + 'f'.repeat(300), '1'.repeat(400),
  '0b' + '1'.repeat(1100), '7'.repeat(25), '0x1.8', '100000000000000000000000', 'zz', 'Infinityx', '-Infinity5']
for (let i = 0; i < 6000; i++) {
  let s = i < fixed.length ? fixed[i] : ''
  if (i >= fixed.length && i % 7 === 0) s = Array.from({ length: 1 + below(60) }, () => pick('0123456789abcdefghijklmnopqrstuvwxyz'.slice(0, pick([2, 3, 8, 10, 16, 36])))).join('')
  if (!s && i >= fixed.length) {
    if (below(3) === 0) s = String(number())
    else for (let k = 1 + below(6); k > 0; k--) s += pick(pieces)
    if (below(3) === 0) s = pick(spaces) + s + pick(spaces)
    if (below(8) === 0) s += pick(['px', 'a', '.', 'e', ' 1', '_'])
  }
  const radix = below(3) === 0 ? 0 : pick([2, 8, 10, 16, 36, 2 + below(35), 1, 37, -2])
  read.push([units(s), hex(Number(s)), hex(parseFloat(s)), radix, hex(parseInt(s, radix || undefined))].join('\t'))
}
save('text_parse.txt', read)

// ---------- strings ----------

const letters = ['a', 'B', 'z', 'Q', '0', '9', ' ', ' ', '_', '-', ':', '.', ',', '$', '&', '<', '>', 'é', 'É', 'ß', 'ẞ', 'İ', 'ı',
  'Σ', 'σ', 'ς', 'Ω', 'Ω', 'ǅ', 'ﬁ', 'ŉ', 'K', 'ſ', 'ǰ', 'ΐ', 'ᾳ', '\u0301', '\u0345', '\u00ad', '\u200d', "'", '’', '·', '^', 'ꭰ',
  '😀', '𐐀', '𐐨', '𝐀', '👨‍👩‍👧', '\ud800', '\udc00', '\udfff', '\u00a0', '\ufeff', '\u3000', '\n', '\t', '中']
function text(most) {
  let s = ''
  const plain = below(2)
  for (let k = below(most + 1); k > 0; k--) s += plain ? pick(letters.slice(0, 17)) : pick(letters)
  return s
}
const index = () => pick([-100, -7, -3, -2, -1, 0, 0, 1, 2, 3, 4, 5, 8, 100])
const strings = []
for (let i = 0; i < 1500; i++) {
  const s = i === 0 ? '' : text(14)
  // A needle that is often there.
  const at = below(s.length + 1)
  const n = below(3) === 0 ? text(2) : s.slice(at, at + below(4))
  const a = index(), b = index(), other = below(4) === 0 ? s + text(1) : text(6)
  const w = pick([0, 1, 5, 12, 20]), filler = pick([' ', '0', 'ab', '', '😀', 'é-'])
  const template = pick(['x', '$$', '$&', '$`', "$'", '$1', '$0', '$<a>', '$', 'a$$$&b', '$&$&', "[$`|$']", 'é$&'])
  const out = [
    s.length, a, b, s.charCodeAt(a), s.codePointAt(a) ?? 'u', units(s.charAt(a)), s.at(a) === undefined ? 'u' : units(s.at(a)),
    units(s.slice(a, b)), units(s.substring(a, b)), units(s.slice(a)), s.indexOf(n, a), s.lastIndexOf(n, a), s.includes(n),
    s.startsWith(n, a), s.endsWith(n, b), units(s.toLowerCase()), units(s.toUpperCase()), units(s.trim()), units(s.trimStart()),
    units(s.trimEnd()), units(s.padStart(w, filler)), units(s.padEnd(w, filler)), Math.sign(s < other ? -1 : s > other ? 1 : 0),
    units(s.replace(n, template)), units(s.replaceAll(n, template)), s.split(n, b < 0 ? undefined : b).map(units).join(','),
    units(s.concat(other)), units(s.repeat(b > 0 && b < 9 ? b : 2)),
  ]
  strings.push([units(s), units(n), units(other), w, units(filler), units(template), ...out].join('\t'))
}
// Every code point that changes its case, and a sigma among what it looks past.
const cases = []
for (let c = 0; c <= 0x10ffff; c++) {
  if (c >= 0xd800 && c <= 0xdfff) continue
  const s = String.fromCodePoint(c)
  if (s.toLowerCase() !== s || s.toUpperCase() !== s) cases.push([units(s), units(s.toLowerCase()), units(s.toUpperCase())].join('\t'))
}
for (const before of ['', 'a', 'A', ' ', '1', '\u0301', 'a\u0301', 'a.', "a'", '𝐀', 'a𐐨', '\ud800', 'ǅ', 'Σ'])
  for (const after of ['', 'a', ' ', '.', '\u0301', '\u0301a', "'b", '𝐀', '1', 'Σ']) {
    const s = before + 'Σ' + after
    cases.push([units(s), units(s.toLowerCase()), units(s.toUpperCase())].join('\t'))
  }
save('text_strings.txt', strings)
save('text_case.txt', cases)
