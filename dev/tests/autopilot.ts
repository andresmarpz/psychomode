// Getting materials on a small base, stopped on the way, and nothing of the player's lost.
// @background
import { check, done } from './test/check.ts'
import { home, job, sorted } from './test/home.ts'
import { carried, stock, survey } from './base.ts'

await home()
await check('gets materials: crafts, smelts and digs, and keeps what is the player\'s', async () => {
  const mine = sorted(carried()), j = await job('materials', { items: '1 hopper, 16 glass, 12 oak_stairs, 4 lantern, 1 white_bed', into: 'vault' }, [300, 500])
  await survey(0)
  const s = stock('vault')
  return s.hopper === 1 && s.glass === 16 && s.oak_stairs === 12 && s.lantern === 4 && s.white_bed === 1 && j.state === 'done' && sorted(carried()) === mine || [j, s, carried()]
})
await check('takes its own furnaces away again', async () => (await world.find('furnace', { range: 60, limit: 30 })).length === 3 && !world.entities({ type: 'item', range: 60 }).length)
player.command('tp @s 200.5 101 200.5')
done()
