function* count(to: number): Generator<number, string> {
  for (let i = 0; i < to; i++) yield i
  return 'end'
}
let out = ''
for (const n of count(4)) out += n
console.log(out)
const g = count(2)
for (let i = 0; i < 4; i++) { const s = g.next(); console.log(s.value, s.done) }
function* talk() {
  const heard: any = yield 'first'
  try {
    yield 'heard ' + heard
  } catch (e) {
    yield 'caught ' + e
  }
  return
}
const t = talk()
console.log(t.next('lost').value, t.next('word').value, t.next().value, t.next().done)
function* forever() { let i = 0; while (true) yield i++ }
for (const n of forever()) { if (n > 2) break; console.log('n', n) }
class Tree {
  constructor(public_: number) { (this as any).size = public_ }
  *items() { for (let i = 0; i < (this as any).size; i++) yield i * 10 }
}
for (const x of new Tree(3).items()) console.log(x)
function* inner() { yield 1; yield 2 }
function* outer() { for (const x of inner()) yield x * 100 }
for (const x of outer()) console.log(x)
function* bad() { yield 1; throw new Error('inside') }
try { for (const x of bad()) console.log(x) } catch (e: any) { console.log(e.message) }
