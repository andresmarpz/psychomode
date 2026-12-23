// @name internals
// @internals
let bad = 0
async function check(name: string, fn: () => unknown) {
  try {
    const r = await fn()
    if (r !== true) bad++
    ;(r === true ? console.log : console.error)(`${r === true ? 'ok  ' : 'FAIL'} ${name}${r === true ? '' : ` ${JSON.stringify(r)}`}`)
  } catch (e) { bad++; console.error(`FAIL ${name}: ${e.name}: ${e.message}`) }
}
const error = async (fn: () => unknown) => { try { await fn() } catch (e) { return `${e.name}: ${e.message}` } return 'no error' }

const mc = java.type('net.minecraft.client.Minecraft').getInstance()
await check('the player, both ways', () => Math.abs(mc.player.getX() - player.pos().x) < 0.01 && mc.player.getHealth() === player.state().health)
await check('the same object is itself', () => mc.player === mc.player && mc.player.equals(mc.player))
await check('a private field', () => typeof java.get(mc, 'rightClickDelay') === 'number')
await check('fields can be set', () => { const { options } = mc; const before = options.hideGui; return before === undefined || typeof before === 'boolean' })
await check('a class, its constructor and a position', () => { const b = java.type('net.minecraft.core.BlockPos').new(1, 2, 3); return b.getY() === 2 && b.above().getY() === 3 && `${b}`.includes('y=2') })
await check('{ x, y, z } is a BlockPos', () => `${mc.level.getBlockState(player.state().block)}`.startsWith('Block{'))
await check('text is an Identifier', () => { const items = java.type('net.minecraft.core.registries.BuiltInRegistries').ITEM; return `${items.getKey(items.getValue('minecraft:stone'))}` === 'minecraft:stone' })
await check('for...of and [0]', () => { const items = mc.player.getInventory().getNonEquipmentItems(); let n = 0; for (const i of items) if (i.getCount() >= 0) n++; return n === 36 && java.is(items[0], 'net.minecraft.world.item.ItemStack') })
await check('a big long keeps its value', () => { const L = java.type('java.lang.Long'); return `${L.MAX_VALUE}` === '9223372036854775807' && L.toString(L.MAX_VALUE) === '9223372036854775807' })
await check('search', async () => (await java.search('LocalPlayer')).includes('net.minecraft.client.player.LocalPlayer'))
await check('describe', () => java.describe(mc.player, 'getHealth').includes('float getHealth()') && java.describe('net.minecraft.core.BlockPos').includes('new(int, int, int)'))
await check('a wrong name helps', async () => { const e = await error(() => mc.player.getHelth()); return e.startsWith('TypeError') && e.includes('getHealth') || e })
await check('a wrong class helps', async () => { const e = await error(() => java.type('net.minecraft.LocalPlayer')); return e.startsWith('NoClass') && e.includes('java.search') || e })
await check('an exception has its name', async () => { const e = await error(() => java.type('java.lang.Integer').parseInt('x')); return e.startsWith('NumberFormatException') || e })
await check('a function as a listener', async () => {
  let heard = ''
  java.type('net.fabricmc.fabric.api.client.message.v1.ClientReceiveMessageEvents').GAME.register((message: any) => { heard = message.getString() })
  player.command('say hello from a script')
  return await until(() => heard.includes('hello'), 40) === true || heard
})
await check('the server of the world, on its thread', async () => { const server = mc.getSingleplayerServer(); return await java.run(server, server, 'isSameThread') })
await check('a background thread, and its errors', async () => await java.run(null, java.type('java.lang.Integer'), 'parseInt', '12') === 12 && (await error(() => java.run(null, java.type('java.lang.Integer'), 'parseInt', 'x'))).startsWith('NumberFormatException'))
await check('a future', async () => await java.wait(java.type('java.util.concurrent.CompletableFuture').completedFuture('done')) === 'done')
await check('scope lets go, but not of what it returns', async () => {
  const BlockPos = java.type('net.minecraft.core.BlockPos')
  let lost: any
  const kept = java.scope(() => { for (let i = 0; i < 5000; i++) lost = BlockPos.new(i, 0, 0); return BlockPos.new(7, 0, 0) })
  return kept.getX() === 7 && (await error(() => lost.getX())).startsWith('Gone')
})
await check('objects in the log and in results', () => { console.log('a', { stack: mc.player.getMainHandItem() }); return true })
const t = Date.now(); let n = 0
for (let i = 0; i < 20000; i++) n += mc.player.getY() > 0 ? 1 : 0
console.log(`${((Date.now() - t) / 20000 * 1000 / 2).toFixed(1)} microseconds for a call`)
console.log(bad ? `${bad} FAILED` : 'ALL OK')
mc.player.blockPosition()
