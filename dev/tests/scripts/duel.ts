// @library
// The start of a fight of the guard, the same each time: import { prepare, challenge } from './test/duel.ts'
import { arena, command, settled } from './check.ts'

export const foes = () => world.entities({ hostile: true, range: 40 })

/**
 * The arena at night, the player hurt to 9 health and too hungry to sprint, a sword in charge, and nothing left from
 * what came before. Gives what it found, and throws when it is not so.
 */
export async function prepare() {
  await arena({ iron_sword: 1, bread: 8 })
  // What the arena killed has left things behind.
  command('kill @e[type=!player,distance=..60]', 'gamerule spawn_mobs false', 'gamerule mob_griefing false', 'difficulty normal', 'time set midnight', 'effect give @s hunger 20 200')
  await until(() => player.state().food <= 6, 300)
  command('effect clear @s', 'damage @s 11')
  await settled()
  await until(() => player.state().health === 9 && player.state().attack >= 1, 100)
  const s = player.state(), left = world.entities({ range: 60 }).filter((e) => e.type !== 'player').map((e) => e.type)
  const found = `health ${s.health} food ${s.food} attack ${s.attack.toFixed(2)} at ${s.x.toFixed(1)},${s.y.toFixed(1)},${s.z.toFixed(1)} effects ${s.effects.length} left ${left.join(' ') || 'nothing'}`
  if (s.dead || s.health !== 9 || s.food > 6 || s.attack < 1 || s.effects.length || left.length || Math.hypot(s.x - 200.5, s.z - 200.5) > 0.1) throw new Error(`not the start state: ${found}`)
  return found
}

/** Sends the monsters, and waits until the player can see all of them: without that there was no fight. */
export async function challenge(who: string[]) {
  command(...who.map((w) => `summon ${w}`))
  if (!(await until(() => world.entities({ hostile: true, range: 40, visible: true }).length >= who.length, 200))) throw new Error('no fight: they did not come')
}
