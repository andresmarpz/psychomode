// Who wins the guard's fights, at 9 health and too hungry to sprint, how much health is left and how long it takes.
// The looks are measured by motion.ts. To compare two guards, save the other one beside `guard` and name both: they
// take turns fight by fight, so that the load of the computer is the same for both. Only the usual speed counts.
// @param tries number 10 Fights against each kind, for each guard
// @param guards text "guard" Which scripts, with commas
// @internals
// @background
import { arena, command, settled } from './test/check.ts'
import { challenge, foes, prepare } from './test/duel.ts'

const FOES: Record<string, string[]> = {
  'one zombie': ['zombie 203 101 203 {IsBaby:0b}'], 'two zombies': ['zombie 203 101 203 {IsBaby:0b}', 'zombie 197 101 204 {IsBaby:0b}'],
  skeleton: ['skeleton 206 101 206'], creeper: ['creeper 204 101 204'],
}
const guards = args.guards.split(',')
const server = java.type('net.minecraft.client.Minecraft').getInstance().getSingleplayerServer()
const stopAll = () => guards.forEach((g) => scripts.stop(g))

async function fight(guard: string, who: string[]) {
  stopAll()
  const start = await prepare()
  scripts.run(guard)
  await tick(5)
  await challenge(who)
  const from = ticks(), served = server.getTickCount()
  while (ticks() - from < 600 && !player.state().dead && foes().length) await tick()
  const took = ticks() - from, dead = player.state().dead, left = foes().length, health = dead ? 0 : player.state().health
  // The player's side goes on while the server stands still.
  const lost = took - (server.getTickCount() - served)
  stopAll()
  command('kill @e[type=!player,distance=..60]')
  await settled()
  if (lost > 20) throw new Error(`the server stood still for ${lost} ticks`)
  return { end: dead ? 'DIED' : left ? `alive, ${left} left` : 'won', won: !dead && !left, dead, health, took, start }
}

type Sum = { won: number; died: number; fights: number; health: number; ticks: number }
const sums = new Map<string, Sum>()
for (let i = 0; i < args.tries; i++) {
  for (const [name, who] of Object.entries(FOES)) {
    // In turns, and each goes first as often as the other.
    for (const guard of i % 2 ? [...guards].reverse() : guards) {
      let result: Awaited<ReturnType<typeof fight>> | undefined
      for (let again = 0; !result && again < 5; again++) {
        try {
          result = await fight(guard, who)
        } catch (e) {
          console.log(`AGAIN ${guard} | ${name} ${i + 1} | ${e.message}`)
          await tick(40)
        }
      }
      if (!result) { console.log(`NO FIGHT ${guard} | ${name} ${i + 1}`); continue }
      console.log(`FIGHT ${guard} | ${name} ${i + 1} | ${result.end} ${result.health.toFixed(1)} ${result.took}t | start: ${result.start}`)
      for (const key of [`${guard} | ${name}`, `${guard} | all`]) {
        const s = sums.get(key) ?? { won: 0, died: 0, fights: 0, health: 0, ticks: 0 }
        sums.set(key, { won: s.won + +result.won, died: s.died + +result.dead, fights: s.fights + 1, health: s.health + result.health, ticks: s.ticks + result.took })
      }
    }
  }
}
for (const [key, s] of [...sums].sort()) console.log(`SUM ${key}: won ${s.won}, died ${s.died}, neither ${s.fights - s.won - s.died} of ${s.fights}, health ${(s.health / s.fights).toFixed(1)}, ticks ${Math.round(s.ticks / s.fights)}`)
command('gamerule mob_griefing true')
await arena()
