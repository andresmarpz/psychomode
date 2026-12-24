const o: any = { a: { b: { c: 1 } }, list: [1], f: () => 'called', n: null }
console.log(o?.a?.b.c, o.n?.b.c, o.missing?.b, o.missing?.[0], o.list?.[0])
console.log(o.f?.(), o.g?.(), o.n?.f(), o.a?.b?.d?.e)
let count = 0
const next = () => ++count
o.n?.x[next()]
o.n?.f(next())
console.log(count)
const make = (): any => null
console.log(make()?.x ?? 'fallback')
let self: any = { self: null }
self = self?.self
console.log(self)
