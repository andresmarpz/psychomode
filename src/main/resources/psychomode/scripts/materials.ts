// @name Materials
// @description Gets all materials for a schematic, or a list of items: from the chests, by crafting, smelting and gathering.
// @param file text "" File in the schematics folder; empty for Litematica's
// @param at text "" Where it is built, as x y z, to leave out what is there already
// @param rotation choice(0|90|180|270) 0
// @param items text "" Instead of a schematic, or on top of it: "64 glass, 10 hopper"
// @param into text "" Name of the storage area to bring it to; empty to leave it in any
// @param craft boolean true Craft what is missing
// @param smelt boolean true Smelt what is missing
// @param furnaces number 8 How many more furnaces to put up while there is much to smelt; they are taken down again
// @param gather boolean true Take what is missing out of the gather areas
// @param look number 30 Looks again into chests it has not seen for so many minutes
// @param go choice(ask|show|yes) ask Ask before it begins, only show the plan, or just do it
// @param guard boolean true Fight and eat meanwhile
import { Getter, Job, describe, guard, list, parseItems, parsePos } from './base.ts'
import { total, type Count } from './plan.ts'

const extra = args.items ? parseItems(args.items) : {}
let built: Schematic | null = null, everything: Schematic | null = null

if (args.file || !args.items) {
  const at = parsePos(args.at)
  if (args.file) {
    const files = schematic.files(), file = files.find((f) => f === args.file) ?? files.find((f) => f.toLowerCase().includes(args.file.toLowerCase()))
    if (!file) throw new Error(`there is no schematic "${args.file}"; there are ${files.join(', ') || 'none'}`)
    everything = await schematic.open({ file, at: at ?? player.state().block, rotation: +args.rotation as 0 })
    if (at) built = everything
  } else {
    const placed = schematic.placements().filter((p) => p.enabled && p.file)
    if (!placed.length) throw new Error('Choose a file or items, or place a schematic with Litematica')
    const name = placed.length === 1 ? placed[0].name : await ui.ask('Materials for which schematic?', placed.map((p) => p.name))
    const chosen = placed.find((p) => p.name === name)
    if (!chosen) scripts.stop()
    everything = built = await schematic.open(chosen!)
  }
  if (everything!.unknown.length) console.warn(`this game has no ${everything!.unknown.join(', ')}`)
}

/** What of the schematic is not built. Far away nothing can be seen, so what was seen last counts. */
let rest: Count = everything?.materials ?? {}
function needs() {
  if (built) {
    const todo = schematic.todo(built, { limit: 1, extra: false })
    if (!todo.unloaded) rest = todo.items
  }
  const out: Count = { ...extra }
  for (const id in rest) out[id] = (out[id] ?? 0) + rest[id]
  // A bucket is filled when it is needed, and can be used again.
  for (const id of ['water_bucket', 'lava_bucket']) if (rest[id]) out[id] = Math.min(out[id], id === 'water_bucket' ? 2 : out[id])
  return out
}

const job = new Job('materials')
if (built && schematic.todo(built, { limit: 1 }).unloaded) {
  job.show('going to see what is built')
  await player.goTo({ x: Math.round((built.from.x + built.to.x) / 2), z: Math.round((built.from.z + built.to.z) / 2) }, { reach: 24 }).catch(() => {})
}
const getter = new Getter(job, needs, { craft: args.craft, smelt: args.smelt, furnaces: args.furnaces, gather: args.gather, into: args.into })
const plan = await getter.look(args.look)
const lines = [`Needed: ${list(needs(), 8) || 'nothing'}`, ...describe(plan)]
lines.forEach((l) => console.log(l))

/** What a script gives back is its last line, and only outside of any block. */
let result: unknown
let answer = args.go
if (answer === 'ask') answer = (await ui.ask(lines.join('\n'), ['Begin', 'Not now'])) === 'Begin' ? 'yes' : 'show'
if (answer === 'yes') {
  job.begin()
  const rested = args.guard ? guard() : () => {}
  try {
    const { missing, short } = await getter.run()
    const all = needs(), text = total(short) ? `Got all but ${list(short)}` : 'All materials are there'
    if (total(missing)) console.log(`Bring this for the rest: ${list(missing, 40)}`)
    job.end('done', text)
    ui.toast('Materials', text)
    result = { done: !total(short), needed: total(all), short, missing }
  } catch (error) {
    job.end('failed', error.message)
    throw error
  } finally {
    rested()
  }
} else {
  ui.status('Plan shown')
  result = { needed: needs(), take: plan.take, steps: plan.steps.map((s) => `${s.do} ${s.count} ${s.id}`), missing: plan.missing, short: plan.short }
}
result
