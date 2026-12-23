// @library
// For the tests in dev/tests: import { check, error, arena, done } from './test/check.ts'

let bad = 0

/** One thing to test: fn gives true, or what it got instead. */
export async function check(name: string, fn: () => unknown) {
  let got: any
  try {
    got = await fn()
  } catch (e) {
    got = `${e.name}: ${e.message}`
  }
  if (got === true) return console.log(`ok   ${name}`)
  bad++
  console.error(`FAIL ${name}: ${JSON.stringify(got)}`)
}

/** The error of something that should fail. */
export async function error(fn: () => unknown) {
  try { await fn() } catch (e) { return `${e.name}: ${e.message}` }
  return 'no error'
}

export const command = (...commands: string[]) => commands.forEach((c) => player.command(c))

/** An empty stone floor, 31 blocks wide with its middle at 200 100 200, and the player on it with only these things. */
export async function arena(items: Record<string, number> = {}, mode = 'survival') {
  container.close()
  // A command overtakes the closing of a menu, and what it changes then is lost to the client.
  await tick(3)
  if (player.state().dead) { player.respawn(); await tick(20) }
  // Nothing can happen to it until there is a floor.
  command('gamemode spectator', 'tp @s 200.5 101 200.5 0 0', 'difficulty peaceful', 'time set noon', 'weather clear', 'effect clear @s', 'clear @s')
  await until(() => world.loaded({ x: 185, y: 100, z: 185 }) && world.loaded({ x: 215, y: 100, z: 215 }), 1200)
  command('fill 185 101 185 215 131 215 air', 'fill 185 95 185 215 100 215 stone', 'kill @e[type=!player,distance=..60]', 'gamerule advance_time false', 'effect give @s instant_health', 'effect give @s saturation', 'tp @s 200.5 101 200.5 0 0')
  await until(() => world.is({ x: 200, y: 100, z: 200 }, 'stone') && world.is({ x: 200, y: 101, z: 200 }, 'air'), 200)
  command(`gamemode ${mode}`)
  for (const [id, n] of Object.entries(items)) command(`give @s ${id} ${n}`)
  await tick(10)
  await until(() => player.state().onGround && Object.entries(items).every(([id, n]) => inventory.count(id) >= n), 60)
}

export function done() {
  console.log(bad ? `${bad} FAILED` : 'ALL OK')
}
