// A menu that the player has opened is the player's: no script closes it, however long it waits for its hands.
// @background
import { arena, check, command, done, settled } from './test/check.ts'

const A = { x: 203, y: 101, z: 201 }, B = { x: 197, y: 101, z: 201 }
async function room() {
  await arena({ diamond_pickaxe: 1 })
  command('setblock 203 101 201 chest', 'setblock 197 101 201 barrel', 'setblock 200 101 204 dirt')
  await settled()
}
/** The player looks at the barrel and opens it with the mouse. */
async function opens() {
  await player.goTo(B, { see: true })
  await player.look(B)
  command('dev use 3')
  return await until(() => container.state()?.title === 'Barrel', 100) === true
}
/** Whether it is still open after a script has wanted its hands for so many ticks; the player closes it then. */
async function stays() {
  let mined = false
  const work = player.mine({ x: 200, y: 101, z: 204 }).then(() => { mined = true }, () => {})
  let open = true
  for (let i = 0; i < 100 && open; i++) { await tick(); open = container.state()?.title === 'Barrel' }
  const early = mined
  container.close()
  await Promise.race([work, tick(200)])
  return { open, early, after: mined }
}

await room()
await check('stays open while a script waits for its hands, which then goes on', async () => {
  if (!(await opens())) return 'the player got no menu'
  const r = await stays()
  return r.open && !r.early && r.after || r
})
await room()
await check('stays open when a script had one open three seconds before', async () => {
  await player.interact(A, { menu: true })
  container.close()
  await tick(60)
  if (!(await opens())) return 'the player got no menu'
  const r = await stays()
  return r.open && !r.early && r.after || r
})
// Here nobody can be sure whose it is, so this only tells what happens.
for (const held of [3, 0]) for (const wait of [2, 20]) {
  await room()
  await player.goTo(A, { see: true })
  await player.look(B)
  await player.interact(A, { menu: true })
  container.close()
  await player.look(B)
  await tick(wait)
  command(`dev use ${held}`)
  const got = await until(() => container.state()?.title === 'Barrel', 100)
  console.log(`${wait} ticks after a script's own, button down for ${held}: ${got ? JSON.stringify(await stays()) : 'the player got no menu'}`)
}
await arena()
done()
