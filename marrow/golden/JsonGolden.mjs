// What Node's JSON and Date answer, for the Blood tests of pm_text. Seeded: run again, it writes the same files.
//   node marrow/golden/JsonGolden.mjs
import { writeFileSync } from 'node:fs'

// A time without a zone is local time; the golden file is made where local time is UTC.
process.env.TZ = 'UTC'

let seed = 0x9e3779b97f4a7c15n
const MASK = (1n << 64n) - 1n
const bits = () => (seed ^= (seed << 13n) & MASK, seed ^= seed >> 7n, seed ^= (seed << 17n) & MASK)
const below = (n) => Number(bits() % BigInt(n))
const pick = (all) => all[below(all.length)]

/** Printable ASCII as it is, every other code unit and the backslash as \XXXX. */
const esc = (s) => s.replace(/[^ -\[\]-~]/g, (c) => '\\' + c.charCodeAt(0).toString(16).padStart(4, '0'))
const save = (name, lines) => {
  const out = lines.join('\n') + '\n'
  writeFileSync(new URL(name, import.meta.url), out)
  console.log(name, lines.length, 'cases', out.length, 'bytes')
}

// ---------- JSON ----------

const CHARS = ['a', 'b', 'Z', '0', ' ', '"', '\\', '/', '\b', '\f', '\n', '\r', '\t', '\0', '\x01', '\x1f', '\x7f', '\u2028', '\u2029',
  'é', '中', '😀', '\ud800', '\udc00', '\ud83d']
const string = () => Array.from({ length: below(8) }, () => pick(CHARS)).join('')
const number = () => pick([0, -0, 1, -1, 0.5, 100, 1e21, 1e-7, 123456789, -2.5e10, 9007199254740993, below(1e6) / pick([1, 3, 1000]), 1e308, 5e-324])
function value(depth) {
  switch (below(depth > 3 ? 5 : 8)) {
    case 0: return null
    case 1: return below(2) === 0
    case 2: return number()
    case 3: case 4: return string()
    case 5: case 6: return Array.from({ length: below(4) }, () => value(depth + 1))
    // Keys that are not numbers and not twice there, so that Node keeps their order.
    default: return Object.fromEntries(Array.from({ length: below(4) }, (_, i) => ['k' + i + string(), value(depth + 1)]))
  }
}

const json = []
const INDENTS = [0, 1, 2, 4, 10, 12, -1, '', '\t', '--', 'abcdefghijklm', 2.7]
function parsed(text, indent = 0) {
  let out
  try {
    out = esc(JSON.stringify(JSON.parse(text), null, indent))
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw e
    out = 'bad'
  }
  json.push([esc(text), typeof indent === 'string' ? 's' + esc(indent) : 'n' + Math.trunc(indent), out].join('\t'))
}

const HAND = ['', ' ', 'null', 'true', 'false', 'nul', 'True', 'NaN', 'Infinity', '-Infinity', 'undefined', '0', '-0', '01', '1.', '.5', '+1',
  '-', '1e', '1e+', '1e5', '1E-5', '1.5e+3', '1e999', '-1e999', '0x1', '--1', '1 2', '[1,]', '[,1]', '[1 2]', '[', ']', '{', '}', '[]', '{}',
  '[[],{}]', '{"a":1,}', '{"a" 1}', '{a:1}', "{'a':1}", "'a'", '{"a":}', '{:1}', '{"a":1 "b":2}', '""', '"', '"a', '"\\q"', '"\\u12"',
  '"\\u12g4"', '"\\u0041"', '"\\ud800"', '"\\ud83d\\ude00"', '"\\/"', '"\t"', '"\n"', '"\u2028"', '"\x7f"', '\ufeff1', '\u00a01', '1\f',
  ' \t\r\n [ 1 , 2 ] \t\r\n', '{"":{"":[null]}}', '/*x*/1', '1//', '[1]]', '{}{}', '"\\', '{"a', '[tru]', 'nullx', '2.5E2', '-01', '00', '1.e5']
for (const t of HAND) parsed(t, pick([0, 2]))
for (const i of INDENTS) parsed('{"a":[1,2,{"b":[],"c":{}}],"d":"e"}', i)
for (let i = 0; i < 260; i++) {
  const text = JSON.stringify(value(0), null, pick([0, 0, 0, 1, '\t']))
  parsed(text, i % 3 === 0 ? pick(INDENTS) : 0)
  // The same, broken: a piece taken out, put in, or cut off.
  const at = below(text.length + 1)
  const broken = pick([text.slice(0, at) + text.slice(at + 1), text.slice(0, at) + pick(['"', ',', ':', '[', ']', '{', '}', '\\', '0', '-', '.', 'e', ' ', '\x01']) + text.slice(at), text.slice(0, at)])
  // A change can make a key a number or twice there, which Node then moves.
  let moved = false
  try {
    const walk = (v) => v && typeof v === 'object' && Object.entries(v).forEach(([k, x]) => (moved ||= !Array.isArray(v) && /^\d+$/.test(k), walk(x)))
    walk(JSON.parse(broken))
  } catch {}
  if (!moved) parsed(broken)
}
save('json.txt', json)

// ---------- Date ----------

const date = []
const fields = (t) => {
  const d = new Date(t)
  return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds(), d.getUTCDay()].join(',')
}
const LAST = 8.64e15
const moments = [0, 1, -1, 86400000, -86400000, 951782400000, 951868799999, -62198755200000, -62198755200001, -62135596800000, 253402300799999,
  253402300800000, LAST, -LAST, LAST + 1, -LAST - 1, NaN, Infinity, 1.9, -1.9, 1700000000000]
// Around the turns of years and Februaries, where the calendar's exceptions are: every hundredth and four hundredth year.
for (const year of [-400, -100, -1, 0, 1, 4, 100, 400, 1600, 1700, 1800, 1900, 1904, 2000, 2001, 2100, 2200, 2300, 2400, 9999])
  for (const [month, day] of [[0, 1], [1, 28], [1, 29], [2, 1], [11, 31]]) {
    const d = new Date(0)
    d.setUTCFullYear(year, month, day)
    const t = d.getTime()
    date.push(['t', String(t), d.toISOString(), fields(t)].join('\t'))
    date.push(['p', esc(d.toISOString()), String(t)].join('\t'))
  }
for (let i = 0; i < 300; i++) {
  const t = i < moments.length ? moments[i] : pick([
    () => below(4e12),
    () => below(4e12) - 2e12,
    () => (below(2e9) - 1e9) * 8640000,
    () => below(2e9) * 1000000 - 1e15,
  ])()
  let iso = 'RangeError', of = '-'
  try {
    iso = new Date(t).toISOString()
    of = fields(t)
  } catch {}
  date.push(['t', String(t), iso, of].join('\t'))
}
for (let i = 0; i < 300; i++) {
  const args = [pick([1970, 2000, 2026, 0, 99, 100, -1, 275760, 275761, -271821, 1969 + below(200)]), below(40) - 14, below(70) - 20,
    below(60) - 20, below(130) - 40, below(130) - 40, below(3000) - 1000].slice(0, 1 + below(7))
  if (i % 25 === 0) args[below(args.length)] = pick([NaN, Infinity, 1.7, -1.7, 1e20])
  date.push(['u', args.map(String).join(','), String(Date.UTC(...args))].join('\t'))
}
const two = (n) => String(n).padStart(2, '0')
/** The one format the language prescribes. */
const ISO = /^([+-]\d{6}|\d{4})(-\d\d(-\d\d)?)?(T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?)?$/
const texts = ['2026-12-24', '2026-12', '2026', '2026-12-24T10:20', '2026-12-24T10:20Z', '2026-12-24T10:20:30', '2026-12-24T10:20:30.5Z',
  '2026-12-24T10:20:30.123456789Z', '2026-12-24T24:00:00Z', '2026-12-24T24:00:01Z', '2026-12-24T25:00Z', '2026-12-24T10:60Z', '2026-13-01',
  '2026-00-01', '2026-02-29', '2024-02-29', '2026-02-31', '2026-04-31', '2026-12-32', '2026-12-00', '+275760-09-13T00:00:00.000Z',
  '+275760-09-13T00:00:00.001Z', '-000000-01-01', '-000001-01-01', '+002026-01-01', '2026-12-24T10:20+01:30', '2026-12-24T10:20-23:59',
  '2026-12-24T10:20+24:00', '', 'x', 'T10:20', '2026-12-24T', '2026-12-24T10', '2026-12-24T10:20:30.Z', '2026-12-24T10:20:61Z']
for (let i = 0; i < 200; i++) {
  let s = `${pick([1970, 2000, 2026, 1600, 9999])}-${two(1 + below(12))}-${two(1 + below(28))}`
  if (below(3)) s += `T${two(below(24))}:${two(below(60))}` + (below(2) ? `:${two(below(60))}` + (below(2) ? '.' + below(1000) : '') : '') + pick(['Z', '', '+02:00', '-11:45'])
  texts.push(s)
}
for (const s of texts) {
  const t = Date.parse(s)
  // What Node takes beyond the format is its own; this engine says NaN there.
  // The year -0 there is not; Node takes it by guessing.
  if (!Number.isNaN(t) && (!ISO.test(s) || s.startsWith('-000000'))) continue
  date.push(['p', esc(s), String(t)].join('\t'))
}
save('date.txt', date)
