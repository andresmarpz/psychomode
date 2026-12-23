// @name Areas
// @description Marks where jobs may work, and for what. Look at one corner and sneak, then at the opposite one and sneak.
// @param do choice(mark|show|remove) mark
// @param use choice(storage|gather|farm|build|trade|keep out) storage What jobs may do there
// @param name text "" What to call it, such as "ores"; needed to remove one
// @param above number 4 How far it reaches above the higher corner
// @param below number 0 How far it reaches below the lower corner
// @param from text "" One corner, as x y z, instead of looking at it
// @param to text "" The opposite corner
// @background
import { areas, inside, parsePos, type Area } from './base.ts'

const COLORS: Record<string, string> = { storage: '#FFAA00', gather: '#55FF55', farm: '#FFFF55', build: '#55FFFF', trade: '#FF55FF', 'keep out': '#FF5555' }
const { dimension } = player.state()
const all: Area[] = memory.get('areas', [])
const say = (a: Area) => `${a.name}: ${a.use}, ${a.from.x} ${a.from.y} ${a.from.z} to ${a.to.x} ${a.to.y} ${a.to.z}${a.dimension === dimension ? '' : ` in ${a.dimension}`}`

/** The edges of a box, thinned out when it is big. */
function edges(from: Pos, to: Pos) {
  const out: Pos[] = [], size = Math.max(to.x - from.x, to.y - from.y, to.z - from.z), step = Math.max(1, Math.ceil(size / 40))
  const line = (a: number, b: number) => { const l = [b]; for (let i = a; i < b; i += step) l.push(i); return l }
  for (const x of line(from.x, to.x)) for (const y of [from.y, to.y]) for (const z of [from.z, to.z]) out.push({ x, y, z })
  for (const y of line(from.y, to.y)) for (const x of [from.x, to.x]) for (const z of [from.z, to.z]) out.push({ x, y, z })
  for (const z of line(from.z, to.z)) for (const x of [from.x, to.x]) for (const y of [from.y, to.y]) out.push({ x, y, z })
  return out
}
const show = (a: Area, seconds = 15) => ui.highlight(edges(a.from, a.to), { color: COLORS[a.use], seconds, label: `${a.name} (${a.use})` })

/** The block the player looks at when they press sneak. */
async function corner(text: string) {
  ui.message(text)
  while (player.state().sneaking) await tick()
  while (true) {
    ui.status(text)
    const at = player.target()
    ui.clear()
    if (at && !('entity' in at)) ui.highlight(at, { color: COLORS[args.use], seconds: 1 })
    if (player.state().sneaking && at && !('entity' in at)) return { x: at.x, y: at.y, z: at.z }
    await tick(2)
  }
}

let result: unknown
if (args.do === 'mark') {
  const a = parsePos(args.from) ?? await corner('Look at one corner and sneak')
  const b = parsePos(args.to) ?? await corner('Now at the opposite corner, and sneak')
  ui.clear()
  const names = new Set(all.map((o) => o.name.toLowerCase()))
  let name = args.name || args.use
  for (let i = 2; !args.name && names.has(name.toLowerCase()); i++) name = `${args.use} ${i}`
  const area: Area = {
    name, use: args.use, dimension,
    from: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) - args.below, z: Math.min(a.z, b.z) },
    to: { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) + args.above, z: Math.max(a.z, b.z) },
  }
  // One of the same name is marked again.
  memory.set('areas', [...all.filter((o) => o.name.toLowerCase() !== name.toLowerCase()), area])
  show(area)
  ui.toast('Areas', `${name} is for ${area.use === 'keep out' ? 'nobody' : area.use}`)
  result = say(area)
} else if (args.do === 'remove') {
  const me = player.pos()
  const gone = args.name ? all.filter((o) => o.name.toLowerCase() === args.name.toLowerCase()) : areas().filter((o) => inside(o, me)).slice(0, 1)
  if (!gone.length) throw new Error(args.name ? `there is no area "${args.name}"` : 'stand in the area to remove, or give its name')
  memory.set('areas', all.filter((o) => !gone.some((g) => g.name === o.name && g.dimension === o.dimension)))
  result = `removed ${gone.map((g) => g.name).join(', ')}`
} else {
  for (const a of all) { if (a.dimension === dimension) show(a, 30); console.log(say(a)) }
  if (!all.length) console.log('no areas are marked')
  result = all.length
}
ui.status(String(result))
await tick(args.do === 'mark' ? 100 : args.do === 'show' ? 600 : 1)
result
