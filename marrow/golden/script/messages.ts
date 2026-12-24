function say(f: () => unknown) { try { f() } catch (e: any) { console.log(e.name + ': ' + e.message) } }
const n: any = null, u: any = undefined
say(() => n.x)
say(() => u[0])
say(() => { n.x = 1 })
say(() => u.f())
say(() => { const o: any = {}; o.missing() })
say(() => { const o: any = {}; o.a.b() })
say(() => 1 instanceof (5 as any))
say(() => 'a' in ('text' as any))
say(() => { for (const x of 5 as any) {} })
say(() => new (5 as any)())

