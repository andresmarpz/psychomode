// Scripts that run other scripts and share the character with them.
import { arena, check, done, error } from './test/check.ts'

const child = (args: object) => scripts.call('test/child', args as any)
await arena()
await check('gives the result', async () => (await child({ a: 3 })).sum === 5)
await check('fails with its error', async () => { const e = await error(() => child({ what: 'fail' })); return e.startsWith('NoItem') && e.endsWith('in test/child') || e })
await check('walks while this script has the character', async () => {
  const at = await withBody(() => child({ what: 'walk', a: 205, b: 203 }), { priority: 5 })
  return at.x === 205 && at.z === 203 || at
})
await check('and this script has it afterwards', async () => { await player.goTo({ x: 200, z: 200 }); return player.state().block.x === 200 })
let pongs = 0
on('pong', () => { pongs++ })
await check('stops when the one that called it does', async () => {
  scripts.run('test/caller', { what: 'wait' })
  await tick(4)
  scripts.send('test/child', 'ping')
  await tick(3)
  scripts.stop('test/caller')
  const late = await error(async () => scripts.send('test/child', 'ping'))
  scripts.send('*', 'ping')
  await tick(4)
  const { state } = scripts.list().find((s) => s.name === 'test/child')!
  return pongs === 1 && state === 'stopped' && late.includes('not running') || [pongs, state, late]
})
await check('an event for nobody is an error', async () => {
  scripts.run('test/caller', { what: 'wait' })
  await tick(4)
  const got = [await error(async () => scripts.send('test/child', 'pin')), await error(async () => scripts.send('nothing', 'ping')), await error(async () => scripts.send('*', 'retarget', { a: 1 })), await error(async () => scripts.send('test/child', 'retarget', { nothing: 1 }))]
  scripts.stop('test/caller')
  return got[0].includes('does not listen') && got[1].startsWith('NoScript') && got[2].startsWith('TypeError') && got[3].includes('nothing') || got
})
await check('stopping it is an error here', async () => {
  const e = error(() => child({ what: 'wait' }))
  await tick(2)
  scripts.stop('test/child')
  return (await e).startsWith('Stopped') || await e
})
await check('a copy with the same title is not taken for it', async () => {
  const { x, y, z } = player.state().block, state = () => scripts.list().find((s) => s.name === 'test/waits')?.state
  scripts.run('test/twin')
  await tick(4)
  const ran = scripts.run('test/waits', { x, y, z })
  await tick(4)
  const stopped = scripts.stop('test/waits'), now = state()
  // Whatever happened, nothing of it goes on.
  if (now === 'running') scripts.run('test/waits', { x, y, z })
  return ran === 'test/waits' && stopped && now === 'stopped' || [ran, stopped, now]
})
await check('no going round in circles', async () => { const e = await error(() => child({ what: 'deep' })); return e.includes("can't be called") || e })
await check('no such script', async () => { const e = await error(() => scripts.call('nothing')); return e.startsWith('NoScript') || e })
done()
