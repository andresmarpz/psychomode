// @description Records how the game moves a player who holds fixed keys, for pm_sim's golden_tests.blood
// @background
// Run in a Fabric test game, on a flat world: node dev/game.mjs run marrow/golden/record_moves.ts 600
// Each course prints one line: name | yaw | keys | ticks held | x y z ground vx vy vz, one group a tick, from before the
// first. The speed is what friction left for the next tick: what a walk is given.

const O = { x: 200, y: 101, z: 200 }
type Course = { name: string; keys: string; ticks: number; yaw?: number; y?: number; build?: string[] }

const courses: Course[] = [
  { name: 'walk', keys: 'forward', ticks: 30 },
  { name: 'sprint', keys: 'forward+sprint', ticks: 30 },
  { name: 'diagonal', keys: 'forward+left', ticks: 25, yaw: 30 },
  { name: 'back', keys: 'back', ticks: 20 },
  { name: 'hop', keys: 'jump', ticks: 40 },
  { name: 'sprintjump', keys: 'forward+sprint+jump', ticks: 40 },
  { name: 'ledgeup', keys: 'forward+jump', ticks: 30, build: ['fill 198 101 203 202 101 215 stone'] },
  { name: 'blocked', keys: 'forward', ticks: 20, build: ['fill 198 101 203 202 101 215 stone'] },
  { name: 'stairs', keys: 'forward', ticks: 35, build: ['setblock 200 101 202 stone_slab', 'setblock 200 101 203 oak_stairs[facing=south]', 'fill 200 101 204 200 101 215 stone', 'setblock 200 102 205 oak_stairs[facing=south]', 'fill 200 102 206 200 102 215 stone'] },
  { name: 'fall', keys: 'forward', ticks: 35, y: 104, build: ['fill 199 103 199 201 103 202 stone'] },
  { name: 'sneakedge', keys: 'forward+sneak', ticks: 60, y: 104, build: ['fill 199 103 199 201 103 202 stone'] },
  { name: 'slide', keys: 'forward', ticks: 30, yaw: -30, build: ['fill 202 101 198 202 102 215 stone'] },
  { name: 'water', keys: 'forward+jump', ticks: 90, build: ['fill 198 98 203 202 100 209 water'] },
  { name: 'ladder', keys: 'forward', ticks: 60, build: ['fill 200 101 203 200 105 203 stone', 'fill 200 101 202 200 105 202 ladder[facing=north]'] },
  { name: 'gap', keys: 'forward+sprint+jump', ticks: 30, build: ['fill 198 100 204 202 100 204 air'] },
  { name: 'ice', keys: 'forward+sprint', ticks: 30, build: ['fill 198 100 198 202 100 216 ice'] },
]

declare const psychomodeDev: { command(c: string): void }
const command = (c: string) => psychomodeDev.command(c)
const num = (v: number) => Math.round(v * 1e6) / 1e6

if (player.state().dead) {
  player.respawn()
  await until(() => !player.state().dead, 200)
}
// Nothing to fall from until the chunks are there and the floor is in them.
command('gamemode spectator')
command(`tp @s ${O.x + 0.5} ${O.y} ${O.z + 0.5}`)
const floored = () => [185, 200, 215].every((x) => [185, 200, 215].every((z) => world.is({ x, y: 100, z }, 'stone')))
for (let i = 0; !floored(); i++) {
  if (i === 30) throw new Error('there is no floor')
  command('fill 185 95 185 215 100 225 stone')
  await until(floored, 40)
}

for (const c of courses) {
  command('gamemode creative')
  command('fill 190 101 190 212 112 220 air')
  command('fill 190 95 190 212 100 220 stone')
  for (const b of c.build ?? []) command(b)
  command('gamemode survival')
  command('effect give @s instant_health 1 10')
  command(`tp @s ${O.x + 0.5} ${c.y ?? O.y} ${O.z + 0.5} ${c.yaw ?? 0} 0`)
  await tick(30)
  const row: string[] = []
  const see = () => {
    const s = player.state()
    row.push(`${num(s.x)} ${num(s.y)} ${num(s.z)} ${s.onGround ? 1 : 0} ${num(s.motion.x)} ${num(s.motion.y)} ${num(s.motion.z)}`)
  }
  see()
  const held = player.press(c.keys.split('+'), c.ticks)
  for (let i = 0; i < c.ticks + 12; i++) {
    await tick()
    see()
  }
  await held
  console.log(`${c.name}|${c.yaw ?? 0}|${c.keys}|${c.ticks}|${row.join(';')}`)
}
console.log('ALL OK')
