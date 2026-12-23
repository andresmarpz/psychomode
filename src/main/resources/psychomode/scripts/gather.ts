// @name Gather
// @description Collects blocks around you, such as wood or stone, with the best tool you have.
// @param block text *_log Block to collect; * stands for anything
// @param item text "" The item to count; empty for all that the block gives
// @param count number 32 How many to have in the end
// @param range number 48 How far to look
// @param dig boolean false May dig through earth and rock on its way
// @param builds choice(ask|yes|no) ask Take blocks of what looks built too, once there are no others
import { gather, gives, orders } from './lib.ts'

const order = orders(args)
let got = 0
// Each order starts anew: what looks built, what the player said about it and what can't be reached were about other blocks.
do {
  const to = order.take()
  // Another block gives another item.
  if (to.block && !to.item) args.item = ''
  const item = args.item || gives(args.block)
  const start = inventory.count(item)
  const show = (have: number, doing = '') => ui.status(`${have} of ${args.count}${doing && `, ${doing}`}`, have / args.count)
  const name = args.block.replaceAll('*', '').replaceAll('_', ' ').trim()
  const builds = args.builds === 'yes' || args.builds === 'ask' && (async (n: number) => (await ui.ask(`All ${name} left here looks built: ${n} blocks. Take it?`, ['Take it', 'Leave it'])) === 'Take it')
  try {
    show(await gather(args.block, args.count, { item, range: args.range, dig: args.dig, builds, onProgress: show, stop: order.changed }))
  } catch (error) {
    if (!order.changed()) throw error
  }
  got = inventory.count(item) - start
  if (!order.changed() && inventory.count(item) < args.count) ui.toast('Gather', `Nothing more in reach; got ${got}`)
} while (order.changed())
got
