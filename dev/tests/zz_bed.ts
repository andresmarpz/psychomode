// Probe for a walk with `touch` to a bed that walks away from within reach. Drop it once the cause is repaired.
// @background
import { arena, check, command, done } from './test/check.ts'

declare const psychomodeDev: any

const bed = { x: 203, y: 101, z: 203 }
const round = (p: any) => `${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)}`
/** What can be reached from the five places of the start cell, and from where the body is. */
const look = (when: string) => console.log(`${when}: ${JSON.stringify(psychomodeDev.reach(bed))}`)

/** The walk, with the body and the way it follows at each tick on which either changed. */
const walk = async (what: string, options: any) => {
  look(`before ${what}`)
  let over = false, said = ''
  const job = player.goTo(bed, options).then((r: any) => console.log(`${what} gave ${JSON.stringify(r)}`), (e: any) => console.log(`${what} failed ${e.name}: ${e.message}`)).finally(() => { over = true })
  for (let i = 0; i < 600 && !over; i++) {
    await tick()
    const now = `body ${round(player.pos())} way ${JSON.stringify(psychomodeDev.way())}`
    if (now !== said) console.log(`${what} t${i} ${said = now}`)
  }
  await job
  look(`after ${what}`)
}

await arena()
command('setblock 203 101 203 red_bed[part=foot,facing=south]', 'setblock 203 101 204 red_bed[part=head,facing=south]')
await tick(5)
command('tp @s 199.8 101 200.5')
await until(() => player.pos().x < 200, 60)
// As `rest()` walks, a few times over: where the first walk ends decides what the second one does.
for (let round = 0; round < 3; round++) {
  await walk(`round ${round} within`, { within: 2 })
  await walk(`round ${round} touch`, { touch: true })
  command('tp @s 199.8 101 200.5')
  await until(() => player.pos().x < 200, 60)
}
await check('the probe ran', () => true)
done()
