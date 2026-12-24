class Counter {
  static made = 0
  private count: number = 0
  readonly name: string
  left?: number
  constructor(name: string, start = 1) {
    this.name = name
    this.count = start
    Counter.made++
  }
  next(): number { return ++this.count }
  static of(name: string) { return new Counter(name, 10) }
  later = () => this.name + ':' + this.count
}
const a = new Counter('a'), b = Counter.of('b')
console.log(a.next(), a.next(), b.next(), Counter.made, a.name, b.later(), a.left)
console.log(a instanceof Counter, ({} as any) instanceof Counter, typeof Counter, typeof a)
const f = a.later
console.log(f())
let keys = ''
for (const k in a) keys += k + ' '
console.log(keys)
class Job {
  private done: string[] = []
  constructor() {}
  async run(steps: number) {
    for (let i = 0; i < steps; i++) { await tick(); this.done.push('s' + i) }
    return this.done.length
  }
}
console.log(await new Job().run(3))
const o = {
  n: 5,
  get2() { return this.n * 2 },
  async soon() { await tick(); return this.n },
  arrow: () => typeof this,
  nested() { return [1].length + (() => this.n)() },
}
console.log(o.get2(), await o.soon(), o.nested())
