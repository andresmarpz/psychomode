// @internals
// Under a deck over water it gets to the open water in time, whatever the job does meanwhile.
import { arena, check, command, done, settled } from './test/check.ts'

const server = java.type('net.minecraft.client.Minecraft').getInstance().getSingleplayerServer()
await arena()
/** Water four deep under planks that it touches, with one opening in them. */
const deck = async (hole: { x: number; z: number }, ...more: string[]) => {
  command('tp @s 200.5 101 190.5', 'effect give @s instant_health 1 10', 'fill 196 100 196 214 105 214 stone', 'fill 197 101 197 213 104 213 water',
    'fill 197 105 197 213 105 213 oak_planks', `setblock ${hole.x} 105 ${hole.z} air`, ...more)
  await settled()
  await tick(20)
}
/** A job that keeps diving, until the character has had its breath again. */
const works = async (x: number, z: number, hole: { x: number; z: number }) => {
  command(`tp @s ${x}.5 101 ${z}.5`)
  await tick(10)
  let low = 300, health = 20, breathed = null as null | number[]
  // What it did on the way, for whoever looks for the cause.
  const watch = every(5, () => { const s = player.state(), p = player.pos(); console.log(`${ticks()} server ${server.getTickCount()} ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)} air ${s.air} health ${s.health}`) })
  // By the server's ticks: while it stands still no air is counted.
  for (const from = server.getTickCount(); server.getTickCount() - from < 700 && !breathed;) {
    await player.press('sneak', 5)
    const s = player.state()
    low = Math.min(low, s.air)
    health = Math.min(health, s.health)
    if (s.dead) break
    // It had been under, and has its breath again.
    if (low < 260 && s.air > 280) breathed = [Math.floor(player.pos().x), Math.floor(player.pos().z)]
  }
  watch()
  return !player.state().dead && health === 20 && breathed?.join() === `${hole.x},${hole.z}` || { low, health, breathed, air: player.state().air, at: player.pos() }
}

const straight = { x: 211, z: 205 }
await deck(straight)
await check('swims to the opening six blocks away', () => works(205, 205, straight))
const corner = { x: 211, z: 201 }
await deck(corner, 'fill 208 101 197 208 104 205 stone')
await check('swims round a wall to it', () => works(205, 201, corner))
command('effect give @s instant_health 1 10', 'tp @s 200.5 101 190.5', 'fill 196 100 196 214 105 214 air', 'fill 196 100 196 214 100 214 stone')
await arena()
done()
