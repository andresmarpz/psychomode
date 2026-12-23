// @background
// The player takes the controls by moving, keeps them, and gives them back.
import { arena, check, command, done } from './test/check.ts'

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
await arena()
done()