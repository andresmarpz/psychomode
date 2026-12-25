// Writes one program per case into ./cases and what Node gets for each into expected.txt.
const fs = require('fs')
const path = require('path')

const prelude = `const churn = () => { let n = 0; for (let i = 0; i < 3000; i++) n += [{ i, t: 'junk' + i }].length; return n }
const job = async (i) => { await ask(i); churn(); return 'r' + i }
`

const cases = {
  gen_two_next: `const make = () => { const g = async function* (o) { await job(1); yield o.text; await job(2); yield o.text }; return g({ text: 'kept' + 1 }) }
return JSON.stringify(await Promise.all((() => { const it = make(); return [it.next(), it.next()] })()))`,
  gen_one_next: `const make = () => { const g = async function* (o) { await job(1); yield o.text }; return g({ text: 'kept' + 1 }) }
return JSON.stringify(await make().next())`,
  arguments_after_await: `async function f() { await job(1); churn(); return arguments[0].t + arguments.length }
return await f({ t: 'a' + 1 }, 2)`,
  arguments_reassigned: `async function f() { arguments = [{ t: 're' + 1 }]; await job(1); churn(); return arguments[0].t }
return await f(0)`,
  rest_after_await: `async function f(...r) { await job(1); churn(); return r[0].t }
return await f({ t: 'rest' + 1 })`,
  for_await_gen: `const make = () => { const g = async function* (o) { for (let i = 0; i < 3; i++) { await job(i); yield o.t + i } }; return g({ t: 'k' + 1 }) }
const out = []; for await (const x of make()) out.push(x); return out.join()`,
  for_await_array: `const out = []; for await (const x of [job(1), { t: 'mid' + 1 }, job(2)]) out.push(x.t || x); return out.join()`,
  for_await_iterator: `const make = () => { let i = 0; const o = { t: 'v' + 1 }; return { [Symbol.asyncIterator]() { return { next: async () => { await job(i); i++; return { value: o.t + i, done: i > 3 } } } } } }
const out = []; for await (const x of make()) out.push(x); return out.join()`,
  yield_star: `async function* inner(o) { await job(1); yield o.t; await job(2); yield o.t + 2 }
async function* outer() { yield* inner({ t: 'ys' + 1 }) }
const out = []; for await (const x of outer()) out.push(x); return out.join()`,
  promise_all: `return (await Promise.all([1, 2, 3].map(async (i) => { const o = { t: 'o' + i }; const x = await job(i); return o.t + x }))).join()`,
  promise_race: `const mk = (i) => { const o = { t: 'w' + i }; return job(i).then((x) => o.t + x) }
return await Promise.race([mk(1), mk(2)])`,
  promise_all_settled: `const mk = async (i) => { const o = { t: 's' + i }; await job(i); if (i === 2) throw new Error(o.t); return o.t }
return (await Promise.allSettled([mk(1), mk(2), mk(3)])).map((r) => r.status + ':' + (r.value || r.reason.message)).join()`,
  then_closure: `return await ask(1).then(((o) => () => { churn(); return o.t })({ t: 'c' + 1 }))`,
  try_return_finally: `async function f() { try { return { t: 'ret' + 1 } } finally { await job(1); churn() } }
return (await f()).t`,
  try_throw_finally: `try { try { throw { t: 'thr' + 1 } } finally { await job(1); churn() } } catch (e) { return e.t }`,
  catch_binding: `try { throw { t: 'cb' + 1 } } catch (e) { await job(1); churn(); return e.t }`,
  destructure_array: `const [a, b, c] = [{ t: 'a' + 1 }, await job(1), { t: 'c' + 1 }]; return a.t + b + c.t`,
  spread_object: `const o = { ...{ x: { t: 's' + 1 } }, y: await job(1), z: { t: 'z' + 1 } }; return o.x.t + o.y + o.z.t`,
  destructure_default: `const make = () => ({ p: { t: 'p' + 1 }, r: { t: 'r' + 1 } })
const { p, q = await job(1), r } = make(); return p.t + q + r.t`,
  destructure_iterator: `const g = function* () { yield { t: 'x' + 1 }; yield undefined; yield { t: 'z' + 1 } }
const [x, y = await job(1), z] = g(); return x.t + y + z.t`,
  call_spread: `const f = (a, b) => a.t + b; return f(...[{ t: 'sp' + 1 }], await job(1))`,
  receiver: `const make = () => ({ t: 'm' + 1, f(x) { return this.t + x } }); return make().f(await job(1))`,
  computed_member: `const make = () => ({ r1: { t: 'cm' + 1 } }); return make()[await job(1)].t`,
  compound_assign: `const make = () => ({ a: { b: 'b' + 1 } }); const x = make(); x.a.b += await job(1); make().a.b += await job(2); return x.a.b`,
  new_args: `const C = () => class { constructor(a, x) { this.v = a.t + x } }; return new (C())({ t: 'n' + 1 }, await job(1)).v`,
  template: `const make = () => ({ t: 'T' + 1, toString() { return this.t } }); return \`\${make()} \${'u' + 1} \${await job(1)}\``,
  binary_valueof: `const make = () => ({ t: 'V' + 1, valueOf() { return this.t } }); return make() + (await job(1))`,
  string_concat: `return ('s' + 'tr' + 1) + (await job(1)) + ('e' + 'nd' + 2)`,
  array_literal: `const a = [{ t: 'l' + 1 }, await job(1), { t: 'l' + 2 }]; return a[0].t + a[1] + a[2].t`,
  bound_function: `const f = (async function () { await job(1); churn(); return this.t }).bind({ t: 'bd' + 1 }); return await f()`,
  async_method_this: `const make = () => ({ t: 'tm' + 1, async am() { await job(1); churn(); return this.t } }); return await make().am()`,
  private_field: `class C { #x = { t: 'pf' + 1 }; async f() { await job(1); churn(); return this.#x.t } } return await new C().f()`,
  for_of_gen: `const g = function* () { const a = { t: 'g' + 1 }; yield a.t; yield a.t + '2' }
const out = []; for (const x of g()) { await job(1); out.push(x) } return out.join()`,
  map_iteration: `const out = []; for (const [k, v] of new Map([[{ t: 'k' + 1 }, { t: 'v' + 1 }], [{ t: 'k' + 2 }, { t: 'v' + 2 }]]).entries()) { await job(1); out.push(k.t + v.t) } return out.join()`,
  paused_sync_gen: `const gen = function* (o) { yield 1; yield o.t }; const g = gen({ t: 'pg' + 1 }); g.next(); await job(1); churn(); return g.next().value`,
  new_promise_resolve_in_then: `return await new Promise((res) => { job(1).then(() => res('done' + 1)) })`,
  new_promise_resolve_passed: `const p = new Promise((res) => { ask(1).then(res) }); await p; churn(); return 'done' + 1`,
  deferred: `let resolve; const p = new Promise((r) => (resolve = r)); job(1).then(() => resolve({ t: 'd' + 1 })); return (await p).t`,
  map_async: `return (await Promise.all(Array.from({ length: 3 }, async (_, i) => ({ t: 'ma' + i, x: await job(i) })))).map((o) => o.t + o.x).join()`,
  reduce_chain: `return await [1, 2, 3].reduce((p, i) => p.then(async (acc) => acc + (await job(i))), Promise.resolve('s' + 1))`,
  session_state: `const store = []
return { run: async () => { const o = { t: 'st' + 1 }; store.push({ t: 'kept' + 1 }); const x = await job(1); store.push(o); churn(); return store.map((s) => s.t).join() + x } }`,
}

const out = path.join(__dirname, 'cases')
fs.mkdirSync(out, { recursive: true })
const AsyncFunction = (async () => {}).constructor
;(async () => {
  const lines = []
  for (const name of Object.keys(cases).sort()) {
    const source = prelude + cases[name] + '\n'
    fs.writeFileSync(path.join(out, name + '.js'), source)
    let got
    try {
      let value = await new AsyncFunction('ask', source)(async () => 1)
      if (name.startsWith('session_')) value = await value.run()
      got = JSON.stringify(value)
    } catch (e) {
      got = 'error ' + e.message
    }
    lines.push(name + ' ' + got)
  }
  fs.writeFileSync(path.join(__dirname, 'expected.txt'), lines.join('\n') + '\n')
  console.log(lines.length + ' cases')
})()
