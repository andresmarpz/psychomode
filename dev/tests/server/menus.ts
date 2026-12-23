// On a server far away: a menu that opens late is still the script's own, and does not hold its hands for ever.
import { arena, check, command, done, settled } from './test/check.ts'
import { open } from './lib.ts'

const at = (x: number, z: number) => ({ x, y: 101, z })
let opened = 0
on('menu', (e) => { if (e.open) opened++ })
/** Whether the hands can still do something, within 10 seconds. */
async function free(): Promise<string> {
  const spare = at(200, 204)
  command('setblock 200 101 204 dirt')
  await settled()
  const did = await Promise.race([player.mine(spare).then(() => 'free', (e) => `${e.name}: ${e.message}`), tick(200).then(() => 'stuck')])
  if (did !== 'stuck') return did
  const menu = container.state()
  // Only the player could do this.
  command('dev esc')
  await tick(40)
  return `stuck behind ${menu?.type ?? 'no menu'}`
}

for (const [name, x, z, block] of [['a chest', 203, 202, 'chest'], ['a furnace', 197, 202, 'furnace'], ['a crafting table', 203, 198, 'crafting_table'], ['a lectern', 197, 198, 'lectern']] as const) {
  await arena({ diamond_pickaxe: 1, writable_book: 1 })
  command(`setblock ${x} 101 ${z} ${block}`)
  await settled()
  if (block === 'lectern') { await player.interact(at(x, z), { item: 'writable_book' }); await until(() => world.is(at(x, z), 'lectern[has_book=true]'), 100) }
  const went: string[] = []
  for (let i = 0; i < 6; i++) {
    opened = 0
    const began = ticks()
    const error = await player.interact(at(x, z), { menu: true }).then(() => '', (e) => `${e.name}: ${e.message}`)
    const took = ticks() - began, menu = container.state()?.type ?? 'none'
    // A job looks inside and goes on with its work.
    container.close()
    await tick(1)
    const hands = await free()
    went.push(`${took} ticks, ${error || menu}, ${opened} opened, hands ${hands}`)
  }
  console.log(`${name}: ${went.join('; ')}`)
  await check(`opens ${name} and goes on`, () => went.every((w) => w.endsWith('hands free') && !/none|Error|NoMenu/.test(w)) || went)
}

await check('what is in a chest is there when open gives it back', async () => {
  await arena()
  command('setblock 203 101 202 chest', ...[0, 5, 13, 26].map((slot, i) => `item replace block 203 101 202 container.${slot} with iron_ingot ${10 + i}`))
  await settled()
  const count = () => (container.state()?.items ?? []).filter((i) => i.slot < 27 && i.id === 'iron_ingot').reduce((sum, i) => sum + i.count, 0)
  const late: string[] = []
  for (let i = 0; i < 25; i++) {
    await open(at(203, 202))
    const first = count(), began = ticks()
    if (first !== 46) {
      await until(() => count() === 46, 100)
      late.push(`${i}: ${first} of 46, all after ${ticks() - began} ticks`)
    }
    container.close()
    await tick(3 + i % 4)
  }
  return !late.length || late
})

await check('one stopped while its chest is opening leaves the hands of the next free', async () => {
  await arena({ diamond_pickaxe: 1 })
  command('setblock 203 101 202 chest')
  await settled()
  const went: string[] = []
  for (const after of [2, 6, 10, 14, 18]) {
    scripts.run('test/opens', { x: 203, y: 101, z: 202 })
    await tick(after + 6)
    scripts.stop('test/opens')
    went.push(`${after}: ${await free()}`)
  }
  console.log(`stopped after: ${went.join('; ')}`)
  return went.every((w) => w.endsWith('free')) || went
})
await arena()
done()
