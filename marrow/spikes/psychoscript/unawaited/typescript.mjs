import { pathToFileURL } from "node:url"
const ps = await import(pathToFileURL(process.argv[2]).href)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const cases = {
  "fire, then end": `ask(1); return "end"`,
  "fire with then": `ask(2).then(() => console.log("then ran")); return "end"`,
  "async function not awaited": `(async () => { await ask(3); console.log("after await") })(); return "end"`,
  "fire, then await another": `ask(4); await ask(5); return "end"`,
  "fire a failing one": `ask(-1); return "end"`,
  "two steps not awaited": `(async () => { await ask(6); await ask(7) })(); return "end"`,
}
for (const [name, code] of Object.entries(cases)) {
  const seen = []
  const runtime = ps.Runtime.make({
    globals: () => ({
      ask: ps.Host.fn(async ([n], call) => {
        seen.push(`start ${n}`)
        call.signal.addEventListener("abort", () => seen.push(`abort ${n}`))
        await wait(50)
        if (n < 0) throw new Error("ask failed")
        seen.push(`done ${n}`)
        return n
      }),
    }),
  })
  const began = Date.now()
  const out = await runtime.execute(code)
  const at = seen.length
  await wait(200)
  console.log(`${name}: result ${JSON.stringify(out.value)} after ${Date.now() - began - 200} ms; host: ${seen.join(", ")}` +
    `${seen.length > at ? ` (${seen.length - at} after the run ended)` : ""}; logs ${JSON.stringify(out.logs)}; warnings ${JSON.stringify(out.warnings?.map((w) => w.message))}${out.ok === false ? `; error ${out.error?.message}` : ""}`)
}
