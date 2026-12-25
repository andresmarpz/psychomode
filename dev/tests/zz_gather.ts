// Probe for a rare miss: the 'gathers wood' check of bundled, so many times in one game. Drop it once that is repaired.
// @background
import { arena, check, command, done } from './test/check.ts'
import { gather } from './lib.ts'

const at = (x: number, y: number, z: number) => ({ x, y, z })
let short = 0
for (let round = 0; round < 15; round++) {
  await arena({ iron_axe: 1 })
  command('fill 205 101 205 205 105 205 oak_log', 'fill 195 101 208 195 104 208 oak_log', 'setblock 205 106 205 oak_leaves[distance=1]')
  await tick(5)
  const snags: string[] = []
  const began = Date.now()
  const n = await gather('*_log', 9, { range: 14, onShort: (why) => snags.push(`short: ${why}`), onSnag: (what) => snags.push(what) })
  const ok = n === 9 && inventory.count('oak_log') === 9
  if (!ok) short++
  const stand = await world.find('oak_log', { range: 20, limit: 20 })
  const lie = world.entities({ type: 'item', range: 24 })
  console.log(`round ${round}: ${n} of 9 in ${Math.round((Date.now() - began) / 100) / 10} s` + (ok ? '' : ` standing ${JSON.stringify(stand.map((b) => [b.x, b.y, b.z]))} lying ${JSON.stringify(lie.map((e) => [e.item!.id, +e.x.toFixed(1), +e.y.toFixed(1), +e.z.toFixed(1)]))} at ${JSON.stringify(player.pos())} | ${snags.join(' | ')}`))
}
await check(`all rounds gave all nine (${short} did not)`, () => short === 0)
done()
