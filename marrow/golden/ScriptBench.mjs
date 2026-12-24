// The benchmarks of script_bench in Node, for scale: node marrow/golden/ScriptBench.mjs
import { readFileSync, readdirSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

const dir = new URL('script_bench/', import.meta.url)
for (const name of readdirSync(dir).sort()) {
  if (!name.endsWith('.ts')) continue
  const source = readFileSync(new URL(name, dir), 'utf8')
  const ops = Number(source.match(/@ops (\d+)/)[1])
  const run = new Function('console', stripTypeScriptTypes(source))
  const said = []
  const best = Math.min(...[1, 2, 3].map(() => {
    const from = performance.now()
    run({ log: (x) => said.push(x) })
    return performance.now() - from
  }))
  console.log(`${name} ${(best * 1e6 / ops).toFixed(1)} ns/op ${best.toFixed(0)} ms ${said[0]}`)
}
