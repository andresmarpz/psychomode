// @background
// The player takes the controls by moving, keeps them, and gives them back.
import { arena, check, command, done, settled } from './test/check.ts'

const at = () => player.pos()
const moved = (a: Pos, b: Pos) => Math.hypot(a.x - b.x, a.z - b.z)
const walks = async (n: number) => { const a = at(); await tick(n); return moved(a, at()) }
/** Whether it gets going. It first looks for a way, which takes seconds on a computer that is busy with other games. */
const goes = async () => {
  const a = at(), from = ticks()
  await until(() => moved(a, at()) > 1, 200)
  const took = ticks() - from
  if (took > 40) console.log(`it stood for about ${took} ticks first`)
  return moved(a, at()) > 1 && !player.state().paused || [moved(a, at()), player.state().paused]
}

for (const key of ['w', 'a', 's', 'd', 'space', 'left.shift']) {
  await arena()
  scripts.run('test/walk')
  await check(`walks before ${key}`, async () => { await tick(30); return goes() })
  await check(`${key} takes over within two ticks`, async () => {
    command(`dev key ${key} 6`)
    const t = ticks()
    await until(() => player.state().paused, 20)
    return ticks() - t <= 3 && player.state().paused || [ticks() - t, player.state().paused]
  })
  await check('and it lets go of everything', async () => { await tick(25); const d = await walks(40); return d < 0.05 && player.state().paused || d })
  await check('H gives the controls back, and it goes on', async () => {
    command('dev key h 1')
    await until(() => !player.state().paused, 20)
    return goes()
  })
  scripts.stop('test/walk')
  await tick(5)
}
// ---------- a script that only waits looks after the body, but not against the player ----------
const waits = () => until(() => scripts.list().find((s) => s.name === 'test/waits')?.status === 'waits', 200)
/** Holds a key for so long, and tells what the character did meanwhile. */
async function holds(key: string, n: number) {
  const from = at(), seen: { y: number; sneaking: boolean }[] = []
  command(`dev key ${key} ${n}`)
  await tick()
  for (let i = 1; i < n; i++) { await tick(); const { y, sneaking } = player.state(); seen.push({ y, sneaking }) }
  return { from, seen, last: seen[seen.length - 1] }
}
for (const later of [0, 40]) {
  await check(`the player walks over an edge ${later ? 'while a script waits' : 'right after its last step'}`, async () => {
    await arena()
    command('fill 199 109 197 201 109 201 stone', 'effect give @s slow_falling 60', 'tp @s 200.5 110 198.5 0 0')
    await settled()
    await until(() => player.state().onGround, 60)
    // The last block before the edge, so that the player is over it while the last step still counts.
    scripts.run('test/waits', { x: 200, y: 110, z: 201 })
    await waits()
    await tick(later)
    const r = await holds('w', 30)
    return r.last.y < 109.5 && !r.seen.some((s) => s.sneaking) || r
  })
  scripts.stop('test/waits')
}
await check('the player dives while a script waits, also with little air', async () => {
  await arena()
  command('fill 198 101 198 202 108 202 glass', 'fill 199 101 199 201 108 201 water', 'tp @s 200.5 101 200.5 0 0')
  await settled()
  scripts.run('test/waits', { x: 200, y: 101, z: 200 })
  await waits()
  // Half of the air is gone after 150 ticks; from then on a waiting script swims up by itself.
  const r = await holds('left.shift', 220), { air } = player.state()
  const rose = Math.max(...r.seen.map((s, i) => i ? s.y - r.seen[i - 1].y : 0))
  return air < 140 && rose < 0.02 && r.last.y < 101.5 || [air, rose, r.from, r.seen.filter((_, i) => i % 20 === 0)]
})
await check('and is brought up for air once they let go', async () => await until(() => player.state().air >= 290, 300) === true || player.state())
scripts.stop('test/waits')
await arena()
done()
