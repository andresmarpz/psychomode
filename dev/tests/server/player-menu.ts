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
  await player.goTo(B, { touch: true })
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
  await player.goTo(A, { touch: true })
  await player.look(B)
  await player.interact(A, { menu: true })
  container.close()
  await player.look(B)
  await tick(wait)
  command(`dev use ${held}`)
  const got = await until(() => container.state()?.title === 'Barrel', 100)
  console.log(`${wait} ticks after a script's own, button down for ${held}: ${got ? JSON.stringify(await stays()) : 'the player got no menu'}`)
}

// ---------- the script has clicked on its chest, and the answer is still on its way ----------
/**
 * The player takes over just then and opens a barrel. Without taking over there is nothing to test: the script goes on
 * aiming at its chest. Gives null when the chest was open before the player had the controls.
 */
async function races(held: number, after: number) {
  await room()
  // From here both can be reached.
  command('setblock 203 101 201 air', 'setblock 197 101 201 air', 'setblock 202 101 202 chest', 'setblock 198 101 202 barrel')
  await settled()
  await player.look({ x: 202, y: 101, z: 202 })
  const seen: string[] = [], from = ticks()
  const stop = on('menu', () => { seen.push(`${ticks() - from}: ${container.state()?.title ?? 'closed'}`) })
  scripts.run('test/opens', { x: 202, y: 101, z: 202 })
  await tick(after)
  command('dev key left.shift 1')
  await until(() => player.state().paused, 5)
  // Until the shift key is up: who sneaks with something in the hand opens nothing.
  await tick(3)
  const inTime = player.state().paused && !container.state()
  let stayed = false
  if (inTime) {
    command('dev look 198 101 202', `dev use ${held}`)
    stayed = !!(await until(() => container.state()?.title === 'Barrel', 100))
    for (let i = 0; i < 60 && stayed; i++) { await tick(); stayed = container.state()?.title === 'Barrel' }
  }
  stop()
  scripts.stop('test/opens')
  await settled()
  return inTime ? { stayed, after, seen: seen.join(', ') } : null
}
// With the server next door the menu is there before anyone can click.
const asked = ticks()
await settled()
if (ticks() - asked > 7) for (const held of [3, 0]) {
  const went: NonNullable<Awaited<ReturnType<typeof races>>>[] = []
  for (const after of [2, 2, 2, 2, 2, 2]) { const w = await races(held, after); if (w) went.push(w) }
  const what = `the player's own stays when a script's comes in between, button down for ${held}`
  console.log(`${what}: ${went.map((w) => `${w.stayed ? 'stays' : 'GONE'} (${w.seen})`).join(' | ')}`)
  await check(what, () => went.length >= 3 && went.every((w) => w.stayed) || went)
}
await arena()
done()
