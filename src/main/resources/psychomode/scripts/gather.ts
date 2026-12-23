// @name Gather
// @description Collects blocks around you, such as wood or stone, with the best tool you have.
// @param block text *_log Block to collect; * stands for anything
// @param item text "" The item it gives, if that has another name
// @param count number 32 How many to have in the end
// @param range number 48 How far to look
// @param dig boolean false May dig its way there
import { gather } from './lib.ts'

let changed = true
on('retarget', (to) => {
  Object.assign(args, to)
  changed = true
  player.halt()
})

let got = 0
while (changed) {
  changed = false
  const item = args.item || args.block
  const start = inventory.count(item)
  const show = (have: number) => ui.status(`${have} of ${args.count}`, have / args.count)
  try {
    show(await gather(args.block, args.count, { item, range: args.range, dig: args.dig, onProgress: show, stop: () => changed }))
  } catch (error) {
    // Something else is to be gathered now.
    if (!changed) throw error
  }
  got = inventory.count(item) - start
  if (!changed && inventory.count(item) < args.count) ui.toast('Gather', `Nothing more in reach; got ${got}`)
}
got
