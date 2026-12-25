// @background
// A door takes its hinge from what stands beside it, whatever half is clicked. A click that would give the wrong one is
// not made. The player looks south, so what is left of the door is at +x.
import { arena, check, command, done, error, settled } from './test/check.ts'

const at = { x: 200, y: 101, z: 202 }
const door = (hinge: string) => `oak_door[facing=south,hinge=${hinge}]`
const hinge = () => /hinge=(\w+)/.exec(world.state(at) ?? '')?.[1] ?? world.block(at)

await arena({ oak_door: 4 })
for (const [side, x] of [['right', 199], ['left', 201]] as const) {
  const other = side === 'right' ? 'left' : 'right'
  command(`fill 199 101 202 201 102 202 air`, `fill ${x} 101 202 ${x} 102 202 stone`)
  await settled()
  const refused = await error(() => player.place(at, door(other)))
  await tick(10)
  await check(`wall on the ${side}: no door is put down that was asked for with the other hinge`, () => world.is(at, 'air') || [hinge(), refused])
  command(`fill 200 101 202 200 102 202 air`)
  await settled()
  const failed = await error(() => player.place(at, door(side)))
  await check(`wall on the ${side}: a door with that hinge is put down`, () => hinge() === side || [hinge(), failed])
}
for (const side of ['left', 'right']) {
  command(`fill 199 101 202 201 102 202 air`)
  await settled()
  const failed = await error(() => player.place(at, door(side)))
  await check(`alone, the clicked half gives the ${side} hinge`, () => hinge() === side || [hinge(), failed])
}
done()
