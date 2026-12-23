// Places with a name: from a script, from the chat, and as a target to walk to.
import { arena, check, done, error } from './test/check.ts'

await arena()
const marked = memory.get('areas')
memory.set('areas', [{ name: 'Test ores', use: 'gather', dimension: 'overworld', from: { x: 190, y: 100, z: 190 }, to: { x: 200, y: 104, z: 194 } }])
for (const p of places.list()) if (p.name.startsWith('test ')) places.forget(p.name)
const say = async (command: string) => { player.command(command); await tick(3) }

await check('a script names where the player stands', () => {
  const p = places.set('test here'), { x, y, z } = player.pos()
  return p.x === Math.floor(x) && p.y === Math.floor(y) && p.z === Math.floor(z) && p.dimension === 'overworld' && Date.now() / 1000 - p.time! < 5 || p
})
await check('and walks to a place by its name', async () => {
  places.set('test corner', { x: 206, y: 101, z: 204 })
  await player.goTo(places.get('Test Corner')!)
  const { x, z } = player.pos()
  return Math.abs(x - 206.5) < 1 && Math.abs(z - 204.5) < 1 || [x, z]
})
await check('the player names one in the chat, for scripts', async () => {
  await say('psycho place set test Spot 2')
  const p = places.get('test spot 2')
  return p?.name === 'test Spot 2' && p.x === 206 && p.z === 204 || p
})
await check('and forgets it', async () => { await say('psycho place forget test spot 2'); return places.get('test spot 2') === null })
await check('an area is found by its name', () => { const p = places.get('test ores'); return p?.use === 'gather' && p.x === 195 && p.y === 100 && p.z === 192 && p.from!.x === 190 || p })
await check('and keeps it', async () => (await error(() => places.set('TEST ORES'))).includes('area') && places.list().filter((p) => p.name.toLowerCase() === 'test ores').length === 1)
await check('one in another dimension says so', () => { places.set('test hell', { x: 1, y: 2, z: 3, dimension: 'the_nether' }); return places.get('test hell')?.dimension === 'the_nether' })
await check('a name that is none is null', () => places.get('test nowhere') === null && !places.forget('test nowhere'))

for (const p of places.list()) if (p.name.startsWith('test ')) places.forget(p.name)
memory.set('areas', marked)
done()
