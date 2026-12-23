// @name memory
// @description What the shared memory costs the game's thread when it is as large as it may get
// @param letters number 240000 How large
// @internals
// @background
const System = java.type('java.lang.System'), UiApi = java.type('dev.psychomode.api.UiApi')
const before = memory.get()
const items = ['cobblestone', 'oak_planks', 'iron_ingot', 'bread', 'torch', 'white_wool', 'gunpowder', 'string', 'dirt', 'sand', 'coal', 'stick']
let size = 0, n = 0
for (; size < args.letters; n++) {
  const c = { x: n % 1000, y: 64, z: Math.floor(n / 1000), block: 'chest', size: 27, used: 12, items: Object.fromEntries(items.map((k, i) => [k, (n * 7 + i * 13) % 64 + 1])), seen: 1700000000 + n }
  const key = `chest bench ${c.x} ${c.y} ${c.z}`
  memory.set(key, c)
  size += key.length + JSON.stringify(c).length + 6
  if (n % 50 === 0) await tick()
}
await tick(60)

const since = (t: any) => Number(System.nanoTime() - t) / 1e6
const measure = async (name: string, run: (i: number) => void) => {
  const all: number[] = []
  for (let i = 0; i < 60; i++) {
    const t = System.nanoTime()
    run(i)
    all.push(since(t))
    await tick(3)
  }
  all.sort((a, b) => b - a)
  console.log(`BENCH memory: ${name}, ${n} chests, ${size} letters: worst ${all[0].toFixed(2)} ms, second ${all[1].toFixed(2)}, median ${all[30].toFixed(2)}`)
}
await measure('nothing', () => {})
// The ticks up to the one that writes, as the game does them.
await measure('write', (i) => { memory.set('bench', i); for (let k = 0; k < 21; k++) UiApi.tick() })
await measure('get all', () => { memory.get() })
await measure('get one', () => { memory.get('chest bench 5 64 0') })
await measure('set one', (i) => { memory.set('chest bench 5 64 0', { x: 5, y: 64, z: 0, items: { dirt: i }, seen: 1700000000 + i }) })

for (const k in memory.get()) if (!(k in before)) memory.set(k)
console.log('ALL OK')
