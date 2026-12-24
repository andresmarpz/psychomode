// @name survey
// @description How long world.survey takes, and what it costs the picture. Start the game with `up fps=0`
// @param width number 100
// @param depth number 120
// @param columns boolean true
// @background
const { x, z } = player.pos()
const from = { x: Math.floor(x - args.width / 2), z: Math.floor(z - args.depth / 2) }, to = { x: from.x + args.width - 1, z: from.z + args.depth - 1 }
const middle = (all: number[]) => all.sort((a, b) => b - a)[all.length >> 1]

/** The times between frames, while something may go on. */
async function frames(what: (() => Promise<unknown>) | null) {
  const all: number[] = [], took: number[] = []
  for (let i = 0; i < 40; i++) {
    let open = what !== null, last = psychomodeDev.now()
    const begun = last
    what?.().then(() => { open = false; took.push(psychomodeDev.now() - begun) })
    // As many frames without it, so that both have as many chances of a slow one.
    for (let n = 0; n < 10 || open; n++) {
      await frame()
      const now = psychomodeDev.now()
      all.push(now - last)
      last = now
    }
  }
  return { median: middle(all), worst: all[0], second: all[1], frames: all.length, took: took.length ? middle(took) : 0, longest: took[0] ?? 0 }
}
const say = (name: string, r: Awaited<ReturnType<typeof frames>>) => console.log(`BENCH survey ${name}: frames ${r.frames}, median ${r.median.toFixed(1)} ms, second worst ${r.second.toFixed(1)}, worst ${r.worst.toFixed(1)}; a survey ${r.took.toFixed(0)} ms, longest ${r.longest.toFixed(0)}`)

const s = await world.survey(from, to, { columns: args.columns })
console.log(`${args.width} x ${args.depth}, map ${s.map.length} characters, ${s.built.length} built, not loaded ${JSON.stringify(s.unloaded)}`)
for (let round = 0; round < 3; round++) {
  say('without', await frames(null))
  say('with', await frames(() => world.survey(from, to, { columns: args.columns })))
}
console.log('ALL OK')
