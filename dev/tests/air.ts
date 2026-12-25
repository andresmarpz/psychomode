// Live: under a ceiling over deep water the body has to swim to the hole, not press its head against the planks.
import { arena, check, command, done, settled } from './test/check.ts'

await arena()
command('fill 196 96 196 204 100 214 stone', 'fill 197 97 197 203 100 213 water', 'fill 197 101 197 203 101 213 oak_planks', 'setblock 200 101 207 air', 'tp @s 200.5 98 202.5')
await settled()
// The reflexes are for a script that has held the character.
await player.press('sneak', 1)
await check('comes up through a hole five blocks away', async () => {
  let least = 300
  for (let t = 0; t < 700; t += 5) {
    await tick(5)
    const s = player.state()
    least = Math.min(least, s.air)
    if (s.dead || least < 200 && s.air >= 300) break
  }
  const s = player.state()
  return !s.dead && least > 0 && s.air >= 300 && s.health === 20 || [least, s.air, s.health, s.x, s.y, s.z]
})
done()
