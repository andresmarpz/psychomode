// How the character moves while it works, as a watcher sees it: the view, the keys and the walk in each frame. Start the
// game with `up fps=0`, so that it draws as the player's does, and compare only runs at the usual speed.
// @param jobs text "walk,wall,gather,chests,harvest,zombies,skeleton" Which jobs
// @param tries number 3 How often each
// @param label text now What to call this run
// @param film boolean false Keep pictures of it instead of figures, which filming would spoil
// @background
import { arena, command, settled } from './test/check.ts'
import { figures, line, parse } from './test/motion.ts'

const at = (x: number, y: number, z: number) => ({ x, y, z })
const foes = () => world.entities({ hostile: true, range: 40 })

/** The guard at 9 health and too hungry to sprint, as in its tests, against some monsters. */
const fight = (...who: string[]) => ({
  async before() {
    await arena({ iron_sword: 1, bread: 8 })
    command('gamerule spawn_mobs false', 'difficulty normal', 'time set midnight', 'effect give @s hunger 20 200')
    await until(() => player.state().food <= 6, 300)
    command('effect clear @s', 'damage @s 11')
    await settled()
    scripts.run('guard')
    await tick(5)
    command(...who.map((w) => `summon ${w}`))
    if (!(await until(() => foes().length >= who.length, 100))) throw new Error('they did not come')
  },
  async job() {
    await until(() => !foes().length || player.state().dead, 600)
    return player.state().dead ? 'died' : foes().length ? 'not over' : `won with ${player.state().health.toFixed(0)}`
  },
  async after() { scripts.stop('guard') },
})

const JOBS: Record<string, { before(): Promise<unknown>; job(): Promise<unknown>; after?(): Promise<unknown> }> = {
  // Round corners, up and down steps, and through a gap.
  walk: {
    async before() {
      await arena()
      command('fill 192 101 192 192 103 206 stone', 'fill 198 101 194 198 103 212 stone', 'fill 204 101 190 204 103 205 stone', 'setblock 204 101 198 air', 'setblock 204 102 198 air',
        'fill 206 101 206 212 101 212 stone', 'fill 207 102 207 212 102 212 stone', 'fill 208 103 208 212 103 212 stone')
      await settled()
    },
    async job() {
      for (const to of [at(195, 101, 210), at(188, 101, 200), at(195, 101, 190), at(201, 101, 210), at(210, 101, 196), at(210, 104, 210), at(201, 101, 200)]) await player.goTo(to)
      return 'there'
    },
  },
  wall: {
    async before() {
      await arena({ cobblestone: 64, iron_pickaxe: 1 })
      await player.look({ x: 201.5, y: 101, z: 203.5 })
    },
    job: async () => JSON.stringify(await scripts.call('wall', { length: 8, height: 4 })),
  },
  gather: {
    async before() {
      await arena({ iron_axe: 1 })
      command('fill 205 101 205 205 105 205 oak_log', 'fill 195 101 208 195 104 208 oak_log', 'setblock 205 106 205 oak_leaves[distance=1]')
      await settled()
    },
    job: async () => scripts.call('gather', { count: 9, range: 14 }),
  },
  chests: {
    async before() {
      await arena()
      const items = ['dirt 7', 'raw_iron 12', 'bread 5', 'oak_planks 40', 'dirt 11', 'bread 13', 'cobblestone 64', 'string 3', 'iron_ingot 17', 'glass 30', 'coal 21', 'oak_log 9']
      const chests = [[196, 206], [199, 206], [202, 206], [205, 206], [196, 194], [204, 194]]
      command(...chests.map(([x, z]) => `setblock ${x} 101 ${z} chest[facing=${z > 200 ? 'north' : 'south'}]`))
      command(...items.map((item, i) => { const [x, z] = chests[(i * 5) % chests.length]; return `item replace block ${x} 101 ${z} container.${i} with ${item}` }))
      command('setblock 194 101 194 furnace[facing=south]', 'setblock 206 101 194 crafting_table')
      await settled()
      for (const k in memory.get()) if (/^(chest|job|organise)/.test(k)) memory.set(k)
      memory.set('areas', [{ name: 'store', use: 'storage', dimension: 'overworld', from: at(190, 100, 190), to: at(210, 104, 210) }])
    },
    async job() {
      await scripts.call('organise', { rules: 'food: near furnace; ores: near crafting_table; rest: store', go: 'yes' })
      return memory.get('job organise')?.note
    },
    async after() { memory.set('areas') },
  },
  // 160 ripe wheat round two holes with water, harvested and planted again.
  harvest: {
    async before() {
      await arena()
      command('gamerule random_tick_speed 0', 'fill 192 100 203 209 100 211 farmland[moisture=7]', 'fill 192 101 203 209 101 211 wheat[age=7]', ...[196, 205].flatMap((x) => [`setblock ${x} 101 207 air`, `setblock ${x} 100 207 water`]), 'setblock 200 101 197 chest[facing=south]')
      await settled()
      for (const k in memory.get()) if (/^(chest|job|keeper|replant|furnace)/.test(k)) memory.set(k)
      memory.set('areas', [{ name: 'store', use: 'storage', dimension: 'overworld', from: at(199, 100, 196), to: at(201, 102, 198) }, { name: 'field', use: 'farm', dimension: 'overworld', from: at(192, 101, 203), to: at(209, 102, 211) }])
    },
    async job() {
      const end = await scripts.call('keeper', { once: true, go: 'yes', guard: false }) as { trouble: string }
      const count = (y: number, test: (s: string) => boolean) => { const r = region(at(192, y, 203), at(209, y, 211)); let n = 0; for (const i of r.data) if (test(r.palette[i])) n++; return n }
      return `${count(101, (s) => s === 'wheat[age=0]')} of 160, farmland ${count(100, (s) => s.startsWith('farmland'))}${end.trouble && `, ${end.trouble}`}`
    },
    async after() { memory.set('areas'); command('gamerule random_tick_speed 3') },
  },
  // With data of their own they come without what the game gives some at random: one with a spear is another fight.
  zombies: fight('zombie 203 101 203 {IsBaby:0b}', 'zombie 197 101 204 {IsBaby:0b}'),
  skeleton: fight('skeleton 206 101 206'),
}

const had = memory.get('areas')
for (const name of args.jobs.split(',')) for (let i = 0; i < args.tries; i++) {
  const { before, job, after } = JOBS[name]
  ui.status(`${name} ${i + 1}`)
  scripts.stop('guard')
  await before()
  await tick(10)
  const film = `${args.label}-${name}-${i + 1}`
  if (args.film) psychomodeDev.motion(true, film)
  else psychomodeDev.motion(true)
  const end = await job().catch((e) => `${e.name}: ${e.message}`)
  const frames = parse(psychomodeDev.motion(false, film))
  await after?.()
  // Writing the pictures takes longer than what they show.
  if (args.film) await tick(200)
  const f = figures(frames)
  console.log(`MOTION ${args.label} | ${name} | ${end} | ${args.film ? 'filmed' : line(f)}${!args.film && f.fps < 50 ? ' | TOO FEW FRAMES, no result' : ''}`)
}
memory.set('areas', had)
await arena()
