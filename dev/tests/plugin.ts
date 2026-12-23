// What a mod adds to scripts; the debug game has one, src/dev.
import { check, done, error } from './test/check.ts'

await check('a function, with positions both ways', () => { const r = psychomodeDev.above({ x: 1, y: 2, z: 3 }, 4); return r.at.y === 6 && r.all[0].x === 0 })
await check('a wrong argument', async () => { const e = await error(() => psychomodeDev.above('x' as any)); return e.includes('psychomodeDev.above: argument 1 must be a position') || e })
await check('its own error', async () => { const e = await error(() => psychomodeDev.fail('no')); return e === 'NoLuck: no' || e })
await check('a broken one', async () => { const e = await error(() => psychomodeDev.fail()); return e.startsWith('IllegalStateException') || e })
let slept = 0
on('psychomodeDev.slept', (e) => { slept = e.ms })
await check('one that takes a while', async () => await psychomodeDev.slow(150) === 150)
await check('an event', async () => await until(() => slept === 150, 20) === true)
await check('the end of the script cancels it', async () => {
  scripts.run('test/child', { what: 'never' })
  await tick(3)
  const before = psychomodeDev.cancelled()
  scripts.stop('test/child')
  await tick(2)
  return !before && psychomodeDev.cancelled()
})
done()
