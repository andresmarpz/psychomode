// Probe for 'does not lean out through a closed door' of edges: build places nothing. Drop it once that is repaired.
// @background
import { arena, check, command, done, settled } from './test/check.ts'

declare const psychomodeDev: any

const at = (x: number, y: number, z: number) => ({ x, y, z })
const round = (p: any) => `${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)}`

await arena({ cobblestone: 4 })
command('fill 198 101 200 204 101 204 cobblestone', 'fill 198 102 200 204 103 200 oak_planks', 'setblock 202 101 200 air', 'setblock 200 102 200 oak_door[half=lower,facing=south]', 'setblock 200 103 200 oak_door[half=upper,facing=south]', 'tp @s 200.5 102 200.5')
await settled()
await until(() => world.is(at(200, 103, 200), 'oak_door') && world.is(at(202, 101, 200), 'air'), 60)
await tick(5)
const gap = [{ ...at(202, 101, 200), state: 'cobblestone' }]
let over = false, said = ''
const job = player.goTo(gap, { build: true }).then((r: any) => console.log(`goTo gave ${JSON.stringify(r)}`), (e: any) => console.log(`goTo failed ${e.name}: ${e.message}`)).finally(() => { over = true })
for (let i = 0; i < 600 && !over; i++) {
  await tick()
  const now = `body ${round(player.pos())} way ${JSON.stringify(psychomodeDev.way())}`
  if (now !== said) console.log(`t${i} ${said = now}`)
}
await job
const where = () => `body ${round(player.pos())} yaw ${player.state().yaw.toFixed(1)} pitch ${player.state().pitch.toFixed(1)} sees gap ${world.sees(at(202, 101, 200))} ` +
  JSON.stringify([[201, 101, 200], [203, 101, 200], [202, 100, 200], [202, 101, 201], [202, 102, 200]].map(([x, y, z]) => [x, y, z, world.block(at(x, y, z)).split('[')[0], world.sees(at(x, y, z))]))
console.log(`after goTo: ${where()}`)
for (let i = 0; i < 10; i++) { await tick(); }
console.log(`ten ticks on: ${where()}`)
try { console.log(`build gave ${JSON.stringify(await player.build(gap, { patience: 40 }))}`) } catch (e: any) { console.log(`build failed ${e.name}: ${e.message}`) }
console.log(`after build: ${where()} there ${world.is(gap[0], 'cobblestone')}`)
await check('the probe ran', () => true)
done()
