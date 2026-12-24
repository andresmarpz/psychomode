// @background
import { arena, command, settled } from './test/check.ts'
const at = (x: number, y: number, z: number) => ({ x, y, z })
const text = (e: any) => `${e?.name}: ${e?.message}`
async function go(name: string, scene: () => Promise<unknown>, args: any = {}, seconds = 60) {
  try { await scene() } catch (e) { console.log(`TRY ${name}: scene failed, ${text(e)}`); return }
  const from = ticks(); let ended = false
  const run = scripts.call(`api/${name}`, args).then((r) => `gives ${JSON.stringify(r)}`, (e) => `FAILS ${text(e)}`).then((r) => { ended = true; return r })
  const out = await Promise.race([run, sleep(seconds).then(() => { scripts.stop(`api/${name}`); return 'TOO LONG' })])
  console.log(`TRY ${name}: ${out} after ${ticks() - from} ticks; has ${inventory.items().map((i) => `${i.count} ${i.id}`).join(', ')}`)
}
await go('eater', async () => { await arena({ bread: 4 }); command('difficulty normal', 'effect give @s hunger 20 250'); await until(() => player.state().food < 12, 400); command('effect clear @s') })
await go('torches', async () => { await arena({ torch: 6 }); command('time set midnight') }, { range: 6 }, 60)
await go('smelter', async () => { await arena({ raw_iron: 3, coal: 2 }); command('setblock 204 101 204 furnace[facing=north]'); await settled() })
await go('listing', async () => { await arena(); command('setblock 204 101 204 chest[facing=north]', 'setblock 197 101 204 chest[facing=north,type=left]', 'setblock 196 101 204 chest[facing=north,type=right]', 'item replace block 204 101 204 container.0 with dirt 9', 'item replace block 197 101 204 container.0 with stone 5'); await settled() })
await go('home', async () => { await arena(); places.set('apitry', at(207, 101, 207)) }, { place: 'apitry' })
await go('home', async () => { await arena() }, { place: 'nowhere' })
await go('farmer', async () => { await arena({ potato: 1 }); command('gamerule random_tick_speed 0', 'fill 203 100 203 206 100 204 farmland[moisture=7]', 'fill 203 101 203 206 101 204 potatoes[age=7]'); await settled() })
await go('bridge', async () => { await arena({ cobblestone: 32 }); command('fill 195 105 195 200 105 205 stone', 'tp @s 200.5 106 200.5 -90 0'); await settled(); await tick(20) })
await go('breeder', async () => { await arena({ wheat: 4 }); command('summon cow 204 101 203', 'summon cow 205 101 204'); await until(() => world.entities({ type: 'cow' }).length > 1, 60) }, {}, 40)
await go('crafter', async () => { await arena({ oak_log: 3, cobblestone: 8 }) })
await go('archer', async () => { await arena({ iron_sword: 1 }); command('difficulty normal', 'time set midnight', 'summon zombie 205 101 205 {IsBaby:0b}'); await until(() => world.entities({ hostile: true }).length, 60) })

await arena({ dirt: 5, iron_axe: 1 })
command('setblock 203 101 203 chest', 'setblock 202 101 200 oak_log', 'summon cow 206 101 200'); await settled()
const P: any = player, I: any = inventory, C: any = container, W: any = world, U: any = ui
const wrong: Record<string, () => unknown> = {
  'goTo far block': () => P.goTo(at(200, 130, 200)), 'goTo text': () => P.goTo('home'), 'goTo reach text': () => P.goTo(at(201, 101, 201), { reach: 'near' }), 'goTo option': () => P.goTo(at(201, 101, 201), { range: 2 }), 'goTo empty list': () => P.goTo([]), 'goTo nothing': () => P.goTo(undefined),
  'mine air': () => P.mine(at(201, 101, 201)), 'mine far': () => P.mine(at(212, 100, 212)), 'mine list': () => P.mine([at(202, 101, 200)]), 'mine three numbers': () => P.mine(202, 101, 200),
  'place none': () => P.place(at(201, 101, 201), 'stone'), 'place unknown': () => P.place(at(201, 101, 201), 'dirrt'), 'place minecraft:': () => P.place(at(201, 101, 202), 'minecraft:dirt'), 'place item name': () => P.place(at(201, 101, 203), 'potato'), 'place no block': () => P.place(at(201, 101, 203)), 'place in the air': () => P.place(at(200, 104, 202), 'dirt'), 'place where I stand': () => P.place(P.state().block, 'dirt'),
  'build none': () => P.build([{ ...at(201, 101, 199), block: 'stone' }]), 'build without block': () => P.build([at(201, 101, 199)]),
  'hold none': () => P.hold('diamond'), 'hold unknown': () => P.hold('dimond'), 'eat none': () => P.eat(), 'eat dirt': () => P.eat('dirt'), 'attack far': () => P.attack(W.entities({ type: 'cow' })[0]), 'attack nothing': () => P.attack(undefined), 'press unknown': () => P.press('space'),
  'interact no menu': () => P.interact(at(201, 100, 201), { menu: true }), 'interact far': () => P.interact(at(212, 100, 212)), 'command slash': () => P.command('/time query daytime'),
  'take without menu': () => C.take('dirt'), 'put without menu': () => C.put('dirt'), 'trade without menu': () => C.trade(0), 'close without menu': () => C.close(), 'click without menu': () => C.click(3),
  'take what it lacks': async () => { await P.interact(at(203, 101, 203), { menu: true }); try { return [await C.take('diamond'), await C.put('diamond'), await C.take('dimond')] } finally { C.close() } },
  'craft unknown': () => I.craft('dimond'), 'craft without': () => I.craft('chest'), 'craft needs table': async () => { command('give @s oak_planks 8'); await until(() => I.count('oak_planks') >= 8, 40); return I.craft('chest') }, 'count unknown': () => I.count('dimond'), 'recipes unknown': () => I.recipes('dimond'), 'plan unknown': () => I.plan({ dimond: 1 }), 'about unknown': () => I.about('dimond'), 'drop none': () => I.drop('diamond'), 'swap wrong': () => I.swap(99, 0),
  'block numbers': () => W.block(200, 100, 200), 'block list': () => W.block([200, 100, 200]), 'block far': () => W.block([9999, 100, 9999]), 'find unknown': () => W.find('dimond_ore'), 'find radius': () => W.find('stone', { radius: 4 }), 'entities unknown': () => W.entities({ type: 'zombi' }), 'entity gone': () => W.entity(999999), 'light far': () => W.light([9999, 100, 9999]),
  'is typo': () => W.is(at(202, 101, 200), 'oak_logg'), 'is wrong state': () => W.is(at(202, 101, 200), 'oak_log[facing=up]'),
  'status 50': () => U.status('x', 50), 'highlight color': () => U.highlight(at(201, 101, 201), { color: 'rainbow' }), 'ask option': () => U.ask('x', 'yes'),
  'run unknown': () => scripts.run('gatherer'), 'run option': () => scripts.run('gather', { amount: 3 }), 'run type': () => scripts.call('api/home', { place: 5 }), 'stop unknown': () => scripts.stop('nothere'), 'on typo': () => on('damage', () => {}), 'schematic': () => schematic.open({ file: 'nothere', at: at(200, 101, 200) }), 'memory function': () => { memory.set('apitry f', () => 1); return memory.get('apitry f') }, 'store map': () => { store.set('apitry m', new Map([[1, 2]])); return store.get('apitry m') }, 'store undefined': () => store.get('apitry none'), 'agent.ask bare': () => (agent as any).ask('x'),
  'until sync': () => until(() => false, 3), 'sleep text': () => (sleep as any)('1'), 'tick 0': () => tick(0), 'every 0': () => { const s = (every as any)(0, () => {}); s(); return 'ok' }, 'setTimeout': () => (0, eval)('typeof setTimeout'), 'region big': () => { const r = region(at(0, 0, 0), at(3000, 200, 3000)); return r.size },
}
for (const [k, f] of Object.entries(wrong)) {
  const t = ticks()
  const out = await Promise.race([(async () => f())().then((r) => `gives ${JSON.stringify(r) ?? 'undefined'}`, (e) => `throws ${text(e)}`), sleep(15).then(() => 'STILL GOING after 15 s')])
  console.log(`WRONG ${k}: ${out.slice(0, 330)} (${ticks() - t})`)
}
places.forget('apitry'); memory.set('apitry f'); store.set('apitry m')
command('gamerule random_tick_speed 3'); await arena()
console.log('TRIED ALL')