// Writes marrow/packages/pm_text/case_tables.blood from what this Node says of every code point.
//   node marrow/golden/case_tables.mjs
import { writeFileSync } from 'node:fs'

const LAST = 0x10ffff
const chr = String.fromCodePoint
const scalar = (c) => c < 0xd800 || c > 0xdfff

/** Runs of code points with the same distance to their mapping, one or two apart: [first, last, step, distance]. */
function ranges(map) {
  const out = []
  for (const [c, to] of map) {
    const d = to - c, r = out.at(-1)
    if (r && r[3] === d && (r[2] === 0 ? c - r[1] <= 2 : c - r[1] === r[2])) {
      r[2] ||= c - r[1]
      r[1] = c
    } else out.push([c, c, 0, d])
  }
  return out.map(([a, b, s, d]) => [a, b, s || 1, d])
}

/** Runs of code points that have a property: [first, last]. */
function runs(test) {
  const out = []
  for (let c = 0; c <= LAST; c++) {
    if (!scalar(c) || !test(chr(c))) continue
    const r = out.at(-1)
    if (r && r[1] === c - 1) r[1] = c
    else out.push([c, c])
  }
  return out
}

const lower = [], upper = [], special = []
for (let c = 128; c <= LAST; c++) {
  if (!scalar(c)) continue
  const s = chr(c), l = [...s.toLowerCase()], u = [...s.toUpperCase()]
  if (l.length === 1) { if (l[0] !== s) lower.push([c, l[0].codePointAt(0)]) }
  else if (c !== 0x130) throw new Error(`a second lower case of many: ${c.toString(16)}`)
  if (u.length === 1) { if (u[0] !== s) upper.push([c, u[0].codePointAt(0)]) }
  else special.push([c, ...u.map((x) => x.codePointAt(0)), 0].slice(0, 4))
}

// The simple case folding that `i` with `u` compares by. Characters are one class when a regular expression says so.
const parent = new Map()
const find = (c) => { while (parent.has(c)) c = parent.get(c); return c }
for (let c = 0; c <= LAST; c++) {
  if (!scalar(c)) continue
  const s = chr(c)
  const near = new Set()
  for (const x of [s.toLowerCase(), s.toUpperCase(), s.toUpperCase().toLowerCase(), s.toLowerCase().toUpperCase()])
    if ([...x].length === 1) near.add(x.codePointAt(0))
  // Those that no mapping of one character leads to.
  for (const x of [0x3b9, 0x3b0, 0x390, 0x1fd3, 0x1fe3, 0xfb05, 0xfb06, 0x1e9b, 0x1e61, 0x398, 0x3f4, 0x3a9, 0x2126, 0x1e9e, 0xdf]) near.add(x)
  near.delete(c)
  if (!near.size) continue
  const re = new RegExp(`^\\u{${c.toString(16)}}$`, 'iu')
  for (const x of near) {
    if (!re.test(chr(x))) continue
    const a = find(c), b = find(x)
    if (a !== b) parent.set(Math.max(a, b), Math.min(a, b))
  }
}
const classes = new Map()
for (const c of [...parent.keys()]) {
  const root = find(c)
  if (!classes.has(root)) classes.set(root, [root])
  classes.get(root).push(c)
}
const fold = []
for (const members of classes.values()) {
  // The one everything of the class becomes: the lower case where there is one.
  const to = members.find((m) => chr(m).toLowerCase() === chr(m) && chr(m).toUpperCase() !== chr(m)) ?? Math.min(...members)
  for (const m of members) if (m !== to) fold.push([m, to])
}
fold.sort((a, b) => a[0] - b[0])

const num = (v) => (v < 0 ? `-${-v}` : `${v}`)
function table(name, doc, rows, type) {
  const flat = rows.flat()
  let out = `/// ${doc}\npriv const ${name}: [${type}; ${flat.length}] = [\n`
  let line = '   '
  for (const v of flat) {
    const w = ` ${num(v)},`
    if (line.length + w.length > 118) { out += line + '\n'; line = '   ' }
    line += w
  }
  return out + line + '\n]\n\n'
}

const out = `namespace pm_text

// Made by marrow/golden/case_tables.mjs with Node ${process.versions.node} (Unicode ${process.versions.unicode}); not to be edited.

` +
  table('LOWER', 'Lower case past ASCII: first, last, step, distance.', ranges(lower), 'i32') +
  table('UPPER', 'Upper case past ASCII, of those that give one character.', ranges(upper), 'i32') +
  table('UPPER_MANY', 'Upper case of more than one character: from, to, to, to or 0.', special.map((r) => [r[0], r[1], r[2], r[3] ?? 0]), 'i32') +
  table('FOLD', 'Simple case folding, for `i` with `u`: first, last, step, distance.', ranges(fold), 'i32') +
  table('CASED', 'Letters that have a case: first, last.', runs((s) => /\p{Cased}/u.test(s)), 'i32') +
  table('IGNORABLE', 'What the rule for a sigma at the end of a word looks past: first, last.', runs((s) => /\p{Case_Ignorable}/u.test(s)), 'i32')

writeFileSync(new URL('../packages/pm_text/case_tables.blood', import.meta.url), out.trimEnd() + '\n')
console.log({ lower: ranges(lower).length, upper: ranges(upper).length, special: special.length, fold: ranges(fold).length })
