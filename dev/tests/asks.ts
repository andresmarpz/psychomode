// What scripts ask agents, as far as it goes without one: dev/agent.mjs has the rest.
import { check, done, error } from './test/check.ts'

await check('goes on with otherwise in time', async () => {
  const at = Date.now(), got = await agent.ask('Is anybody there?', { seconds: 1, otherwise: { x: 7, list: [1, null] } }), took = Date.now() - at
  return got.x === 7 && got.list.length === 2 && got.list[1] === null && took >= 950 && took < 5000 || [got, took]
})
await check('null is an answer too', async () => await agent.ask('Nobody?', { seconds: 0, otherwise: null }) === null)
await check('each of several ends by itself', async () => {
  const all = await Promise.all([0.6, 0.2, 0.4].map((seconds, i) => agent.ask('Which?', { seconds, otherwise: i })))
  return all.join() === '0,1,2' || all
})
await check('has to say how long and what otherwise', async () => {
  const a = await error(() => agent.ask('What?', { seconds: 1 } as any)), b = await error(() => agent.ask('What?', { otherwise: 1 } as any))
  return a.startsWith('TypeError') && b.startsWith('TypeError') || [a, b]
})
await check('no questions without end', async () => {
  const all = await Promise.all(Array.from({ length: 21 }, () => error(() => agent.ask('Again?', { seconds: 1, otherwise: 0 }))))
  return all.filter((e) => e.startsWith('TooMany')).length === 1 || all
})
await check('telling does not wait', () => { const at = ticks(); agent.tell('found something', { x: 1 }); return ticks() === at })
done()
