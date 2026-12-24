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
  // The world as it is now, for whoever looks for the cause; what comes next clears it away.
  if (bad === 1) { command('dev save failed'); await tick(10) }
}

/** The error of something that should fail. */
export async function error(fn: () => unknown) {
  try { await fn() } catch (e) { return `${e.name}: ${e.message}` }
  return 'no error'
}

export const command = (...commands: string[]) => commands.forEach((c) => psychomodeDev.command(c))

let mark = 0
/** Waits until all commands so far have done their work and the game here knows it, however far away the server is. */
export async function settled() {
  const now = `settled ${++mark}`
  command(`title @s actionbar "${now}"`)
  if (!(await until(() => ui.hud().actionbar === now, 400))) throw new Error('the commands had no effect')
  // The server tells of blocks and items at the end of its tick.
  await tick(2)
}

/** An empty stone floor, 31 blocks wide with its middle at 200 100 200, and the player on it with only these things. */
export async function arena(items: Record<string, number> = {}, mode = 'survival') {
  container.close()
  // Or whatever walks next would wait for a player who is not there.
  if (player.state().paused) { command('dev key h 1'); await until(() => !player.state().paused, 40) }
  // A command overtakes the closing of a menu, and what it changes then is lost to the client.
  await tick(3)
  command('difficulty peaceful')
  await settled()
  if (player.state().dead) { player.respawn(); await until(() => !player.state().dead, 200); await settled() }
  // Nothing to fall from or through until the floor is there: in a new world that takes a while.
  command('gamemode spectator', 'tp @s 200.5 101 200.5 0 0', 'difficulty peaceful', 'time set noon', 'weather clear', 'effect clear @s', 'clear @s',
    'attribute @s minecraft:max_health base reset')
  // The server refuses to fill what it has not loaded yet, and the client can't see that: again until the floor is there.
  const corners = [185, 200, 215].flatMap((x) => [185, 200, 215].map((z) => ({ x, y: 100, z })))
  for (let i = 0; ; i++) {
    command('fill 185 101 185 215 131 215 air', 'fill 185 95 185 215 100 215 stone')
    if (await until(() => corners.every((p) => world.is(p, 'stone') && world.is({ ...p, y: 101 }, 'air')), 40)) break
    if (i === 30) throw new Error('the arena has no floor')
  }
  command('kill @e[type=!player,distance=..60]', 'gamerule advance_time false', 'effect give @s instant_health 1 10', 'effect give @s saturation')
  command('tp @s 200.5 101 200.5 0 0', `gamemode ${mode}`)
  for (const [id, n] of Object.entries(items)) command(`give @s ${id} ${n}`)
  await settled()
  await tick(8)
  await until(() => player.state().onGround && Object.entries(items).every(([id, n]) => inventory.count(id) >= n), 60)
}

export function done() {
  console.log(bad ? `${bad} FAILED` : 'ALL OK')
}
