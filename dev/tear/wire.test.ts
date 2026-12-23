// Values between the game and scripts, through Java's half of the wire format and the engine's together: a script sees
// what Java sent, on every way a value takes, and Java gets back what the script saw.
import assert from 'node:assert/strict'
import { gen, property } from '@anomaly/tear/pbt'
import { propTest } from '@anomaly/tear/pbt/node'
import { java } from './java.ts'

/** As in TearWire.java. */
type Value = null | boolean | { n: string } | { s: string } | { l: Value[] } | { m: [string, Value][] } | { b: number[] } | { i: number[] }
type Way = { seen: string; back: Value }

const NUMBERS = ['0', '-0', '1.5', '-1', '4503599627370497', '1.7976931348623157e308', '5e-324', 'NaN', 'Infinity', '-Infinity']
// Names that mean something to the language, to the engine or to nobody. Not __proto__: a script sees such a field, but
// PsychoScript leaves it out of what it gives back.
const TEXTS = ['', 'a', 'ñ', '\u{1F600}', '\0', '7', '$java', 'then', 'length', 'x'.repeat(5000)]

/** Builds a value from a tape of small numbers, which shrinks to a short one. */
function value(tape: number[], depth: number): Value {
  const next = () => tape.shift() ?? 0
  const kind = next() % (depth ? 8 : 6), n = next()
  const some = <T>(make: (i: number) => T) => Array.from({ length: n % 4 }, (_, i) => make(i))
  switch (kind) {
    case 0: return null
    case 1: return n % 2 === 1
    case 2: return { n: NUMBERS[n % NUMBERS.length] }
    case 3: return { s: TEXTS[n % TEXTS.length] }
    case 4: return { b: some(next) }
    case 5: return { i: some(() => (next() - 128) * 16_777_215) }
    case 6: return { l: some(() => value(tape, depth - 1)) }
    default: return { m: [...new Map(some(() => [TEXTS[next() % TEXTS.length], value(tape, depth - 1)] as [string, Value]))] }
  }
}

/** With numbers as JavaScript writes them, and fields in one order: the language moves those named by a number. */
function plain(v: Value, back = false): unknown {
  if (v === null || typeof v === 'boolean') return v
  if ('n' in v) return { n: Object.is(Number(v.n), -0) ? '-0' : String(Number(v.n)) }
  if ('l' in v) return { l: v.l.map((x) => plain(x, back)) }
  if ('m' in v) return { m: v.m.map(([k, x]) => [k, plain(x, back)] as const).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)) }
  // Java gets an Int32Array back as a list of numbers.
  if ('i' in v && back) return { l: v.i.map((n) => ({ n: String(n) })) }
  return v
}

propTest('a script sees what Java sent, and gives it back', { maxRuns: Number(process.env.RUNS ?? 5000), timeout: 600_000 }, property(gen.array(gen.int({ min: 0, max: 255 }), { maxLength: 60 }), async (tape, cx) => {
  const v = value([...tape as number[]], 4)
  cx.collect(v && typeof v === 'object' && ('l' in v || 'm' in v) ? 'nested' : 'single')
  const ways = await java<Record<string, Way>>({ op: 'wire', value: v })
  assert.deepEqual(Object.keys(ways).sort(), ['event', 'later', 'now'])
  for (const [way, { seen, back }] of Object.entries(ways)) {
    assert.deepEqual(plain(JSON.parse(seen)), plain(v), `${way}: what the script saw`)
    // The host's JSON leaves out a field that is null.
    assert.deepEqual(plain(back ?? null, true), plain(v, true), `${way}: what Java got back`)
  }
}).cover('nested', 10).cover('single', 10))

propTest('nesting is passed on or refused, and never ends the game', { maxRuns: 40, timeout: 600_000 }, property(gen.int({ min: 1, max: 900 }), async (depth) => {
  const ways = await java<Record<string, Way>>({ op: 'wire', value: { d: depth } })
  for (const way of ['now', 'later']) assert.equal(ways[way].seen === 'error', (depth as number) > 256, `${way}, ${depth} deep: ${ways[way].seen.slice(0, 80)}`)
}))
