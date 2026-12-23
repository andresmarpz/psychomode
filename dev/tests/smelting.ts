// Smelting in several furnaces at once.
import { arena, check, command, done } from './test/check.ts'
import { smelt } from './lib.ts'

// A furnace for each 16 or less, so all three; coal would go in by eights, and take longer.
await arena({ sand: 33, stick: 66 })
command('setblock 203 101 200 furnace', 'setblock 203 101 202 furnace', 'setblock 203 101 204 furnace')
await tick(5)
await check('smelts in several furnaces', async () => { const n = await smelt('sand', 33); return n === 33 && inventory.count('glass') === 33 || [n, inventory.count('glass')] })

await arena()
done()
