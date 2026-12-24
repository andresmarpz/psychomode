// Sorting chests on a small base, stopped on the way: like next to special ones, loose stacks, a full chest. Nothing is lost.
// @background
import { check, done, settled } from './test/check.ts'
import { cmd, home, job, sorted } from './test/home.ts'
import { carried, findChests, plus, stock, survey } from './base.ts'

await home()
player.command('gamemode creative')
await tick(5)
const put = (p: string, slot: number, what: string) => cmd(`item replace block ${p} container.${slot} with ${what}`)
const A = '408 101 400', B = '410 101 400', C = '405 101 400', D = '403 101 419'
const junk = ['dirt 7', 'gravel 33', 'raw_iron 12', 'bread 5', 'diamond 3', 'oak_planks 40', 'redstone 9', 'dirt 11', 'gravel 20', 'bread 13', 'cobblestone 64', 'dirt 64', 'string 3', 'bone 8', 'egg 9', 'dirt 1', 'iron_ingot 17', 'glass 30', 'white_wool 12', 'wheat_seeds 40', 'dirt 2', 'coal 21', 'gold_ingot 4', 'cooked_beef 31', 'rotten_flesh 9', 'gravel 1', 'dirt 3']
for (let i = 0; i < 27; i++) await put(A, i, junk[i])
const odd = ['enchanted_book[stored_enchantments={mending:1}]', 'enchanted_book[stored_enchantments={sharpness:5}]', 'enchanted_book[stored_enchantments={mending:1}]', 'iron_sword', 'iron_sword[enchantments={sharpness:3}]', 'iron_sword[custom_name="Old Tom",damage=40]', 'potion[potion_contents={potion:"strong_healing"}] 1', 'potion[potion_contents={potion:"swiftness"}] 1', 'shulker_box[container=[{slot:0,item:{id:"diamond",count:5}}]]', 'white_shulker_box', 'filled_map[map_id=1]', 'filled_map[map_id=2]', 'iron_pickaxe[damage=100]', 'iron_pickaxe', 'ender_pearl 16', 'ender_pearl 7']
for (let i = 0; i < odd.length; i++) await put(B, i, odd[i])
for (let i = 0; i < 30; i += 3) await put(C, i, 'dirt 5')
await put(D, 4, 'iron_ore 20'); await put(D, 9, 'bread 40')
player.command('gamemode survival')
// What the server still has to tell of would be missing in the count before.
await settled()
if (!(await until(() => ['iron_sword', 'cooked_beef', 'torch', 'iron_axe'].every((id) => inventory.count(id)), 400))) throw new Error('its things did not come')
await survey(0)
await check('sorts chests by rules and loses nothing', async () => {
  const all = sorted(plus(stock(), carried())), j = await job('organise', { rules: '2 stacks food: 410 101 400; enchanted_book mending: 410 101 400; ores: vault; blocks: near crafting_table; tools, weapons: 400 101 404; rest: store' }, [100, 160])
  await survey(0)
  const after = sorted(plus(stock(), carried())), ores = Object.keys(stock('vault')), at = (x: number, z: number) => (findChestsNow.find((c) => c.x === x && c.z === z)?.items ?? {}) as Record<string, number>
  const findChestsNow = await findChests()
  return after === all && ores.includes('raw_iron') && !ores.includes('hopper') && at(410, 400)['enchanted_book mending 1'] === 2 && at(400, 404)['iron_sword "Old Tom"'] === 1 && j.note === 'All is where it should be' || [j, all, after, ores]
})
await check('gives its result to who called it', async () => { const r = await scripts.call('organise', { rules: 'rest: store, vault', go: 'show' }); return Object.keys(r?.chests ?? {}).length > 0 || r })
await check('leaves no guard behind', () => !['running', 'waiting'].includes(scripts.list().find((s) => s.name === 'guard')?.state ?? ''))
player.command('tp @s 200.5 101 200.5')
done()
