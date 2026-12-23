// @name Schematic builder
// @description Builds a schematic block by block, with scaffolding that it takes away again.
// @param file text "" File in the schematics folder; empty for Litematica's
// @param clear choice(ask|yes|no) ask Dig away what is in the way
// @param chests number 24 Take materials from chests this near; 0 for none
// @param craft boolean true Craft what is missing
import { FILLERS, distance, fetch, fillBuckets, make, pickUp } from './lib.ts'

type Block = Pos & { block: string; kind: string; item?: string }
const FREE = ['air', 'cave_air', 'water', 'lava', 'short_grass', 'tall_grass', 'snow', 'fern']
const LOST = ['NoPath', 'Stuck', 'Unreachable', 'Refused', 'Timeout', 'Replaced', 'Unsafe']
const key = (p: Pos) => `${p.x} ${p.y} ${p.z}`
const middle = (p: Pos) => ({ x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 })
const eyes = () => { const { x, y, z } = player.pos(); return { x, y: y + 1.6, z } }

async function source() {
  if (args.file) return { file: args.file, at: args.at ?? player.state().block }
  const placed = schematic.placements().filter((p) => p.enabled && p.file)
  if (!placed.length) throw new Error('Place a schematic with Litematica first, or choose a file')
  if (placed.length === 1) return placed[0]
  const name = await ui.ask('Which schematic should be built?', placed.map((p) => p.name))
  const chosen = placed.find((p) => p.name === name)
  if (!chosen) scripts.stop()
  return chosen!
}

const plan = await schematic.open(await source())
if (plan.unknown.length) console.warn(`this game has no ${plan.unknown.join(', ')}`)
const inside = (p: Pos) => p.x >= plan.from.x && p.x <= plan.to.x && p.y >= plan.from.y && p.y <= plan.to.y && p.z >= plan.from.z && p.z <= plan.to.z
/** What scaffolding is made of: rather not what the build itself needs. */
const spare = FILLERS.filter((f) => !plan.materials[f])
/** What to put up now; what the build needs too when there is no other, as it comes back. */
const blocks = () => inventory.count(spare) >= 12 ? spare : FILLERS

/** Takes blocks for scaffolding from the chests, until there are so many. */
async function stock(count: number, kinds: string[]) {
  for (const id of kinds) {
    const short = count - inventory.count(kinds)
    if (short > 0 && args.chests) await fetch({ [id]: inventory.count(id) + short }, chestRange, middleOf)
  }
}

/** More blocks for scaffolding: what stands of it is taken down, or some are fetched. `wait` for the player to bring some. */
async function moreBlocks(wait = true) {
  if (supplying) return false
  supplying = true
  try {
    const { left } = schematic.todo(plan, { limit: 1, extra: false })
    if (standing().length > 11) {
      show(left, 'moving the scaffolding')
      await clear(standing())
      await pickUp(FILLERS, 20)
    }
    if (inventory.count(FILLERS) < 48) await stock(128, spare)
    if (inventory.count(FILLERS) < 24) await stock(64, FILLERS)
    if (inventory.count(FILLERS) > 23) return true
    return wait && await gatherUp({ dirt: 64 }, FILLERS)
  } finally {
    supplying = false
  }
}
/** Whether there may be more to get. */
let more = true

/** Blocks put up only to stand on or to hold something, to be taken away in the end. */
const memory = `helpers ${plan.from.x} ${plan.from.y} ${plan.from.z}`
const helpers = new Map<string, Pos>(store.get(memory, []).map((p: Pos) => [key(p), p]))
function remember(blocks: Pos[]) {
  const before = helpers.size
  for (const { x, y, z } of blocks) helpers.set(`${x} ${y} ${z}`, { x, y, z })
  if (helpers.size > before) store.set(memory, [...helpers.values()])
}
let hungry = true, lost = 0
/** Blocks that were there before, where the schematic has none. */
const foreign = new Set<string>()
const standing = () => [...helpers.values()].filter((p) => world.is(p, FILLERS) && (schematic.block(plan, p) ?? 'air') === 'air')
/** Where the chests are looked for, and how far from there. */
const middleOf = { x: (plan.from.x + plan.to.x) / 2, y: plan.from.y, z: (plan.from.z + plan.to.z) / 2 }
const chestRange = args.chests + Math.max(plan.to.x - plan.from.x, plan.to.z - plan.from.z) / 2

function show(left: number, doing = '') {
  ui.status(`${plan.blocks - left} of ${plan.blocks}${doing && ` · ${doing}`}`, Math.max(0, plan.blocks - left) / plan.blocks)
}

// ---------- getting there ----------

/** Goes there, where it helps through its own scaffolding or by putting up more. False when nothing helps. */
async function reach(to: any, how: { see?: boolean; build?: boolean } = {}) {
  for (let i = 0; i < 2; i++) {
    const had = inventory.count(FILLERS)
    // Shut in by what it built it goes out through that, and mends it later.
    for (const dig of [standing, () => [...standing(), ...around()]]) {
      try {
        return await player.goTo(to, { ...how, dig: dig(), place: blocks(), minutes: 2 })
      } catch (error) {
        if (!LOST.includes(error.name)) throw error
      } finally {
        remember(player.scaffolding())
      }
    }
    if (had > 23 || !(await moreBlocks())) return false
  }
  return false
}

/** Its own blocks near where it stands, but glass, which would be lost. */
function around() {
  const { block: at } = player.state()
  const out: Pos[] = []
  for (let x = at.x - 3; x <= at.x + 3; x++) for (let y = at.y - 2; y <= at.y + 4; y++) for (let z = at.z - 3; z <= at.z + 3; z++) {
    const b = { x, y, z }
    if (inside(b) && !foreign.has(key(b)) && !world.is(b, [...FREE, '*glass*', 'chest', 'hopper', 'barrel', '*shulker_box'])) out.push(b)
  }
  return out
}

// ---------- taking away ----------

/** Mines blocks from the top down, and with them the pillar it stands on. Returns how many it could not get at. */
async function clear(blocks: Pos[]) {
  const left = new Map(blocks.map((b) => [key(b), b]))
  for (let failures = 0, fewest = Infinity, idle = 0; failures < 4 && idle < 8; idle++) {
    for (const [k, b] of left) if (world.is(b, FREE)) left.delete(k)
    if (left.size < fewest) idle = 0
    fewest = Math.min(fewest, left.size)
    if (!left.size) break
    const { block: at } = player.state()
    const eye = eyes()
    const under = (b: Pos) => b.x === at.x && b.z === at.z && b.y < at.y
    const near = [...left.values()].filter((b) => !under(b) && distance(middle(b), eye) < 4.7 && world.sees(b)).sort((a, b) => b.y - a.y || distance(middle(a), eye) - distance(middle(b), eye))
    if (near.length) {
      let mined = 0
      for (const b of near) await player.mine(b).then(() => { mined++ }, (error) => { if (!LOST.includes(error.name)) throw error })
      if (!mined) failures++
      continue
    }
    const below = [...left.values()].filter(under)
    if (left.has(key({ ...at, y: at.y - 1 }))) {
      // A few at a time, so that what is beside can be reached on the way down.
      let y = at.y - 1
      while (y > at.y - 3 && left.has(key({ ...at, y: y - 1 }))) y--
      try {
        await player.goTo({ x: at.x, y, z: at.z }, { dig: below, minutes: 0.5 })
        continue
      } catch (error) {
        if (!LOST.includes(error.name)) throw error
      }
    }
    const top = Math.max(...[...left.values()].map((b) => b.y))
    if (!(await reach([...left.values()].filter((b) => b.y > top - 3), { see: true }))) failures++
  }
  return left.size
}

// ---------- materials ----------

let supplying = false
async function supply(items: Record<string, number>, any?: string[]) {
  supplying = true
  try { return await gatherUp(items, any) } finally { supplying = false }
}

/** Gets materials: from chests, by crafting, or from the player. `any` counts these instead of each item. */
async function gatherUp(items: Record<string, number>, any?: string[]) {
  const count = (id: string) => inventory.count(any ?? id)
  const lacking = () => Object.entries(items).filter(([id, n]) => count(id) < n)
  const some = () => Object.keys(items).some((id) => count(id) > 0)
  const craft = async () => { if (args.craft) for (const [id, n] of lacking()) await make(id, n - count(id)).catch(() => false) }
  const { left } = schematic.todo(plan, { limit: 1, extra: false })
  if (items.water_bucket) {
    const buckets = ['bucket', 'water_bucket']
    if (!inventory.count(buckets) && args.chests) await fetch({ water_bucket: items.water_bucket, bucket: 3 }, chestRange, middleOf)
    if (!inventory.count(buckets) && args.craft) await make('bucket').catch(() => false)
    show(left, 'fetching water')
    if (await fillBuckets(Math.min(items.water_bucket, inventory.count(buckets)), inside)) return true
  }
  await craft()
  if (args.chests && lacking().length) {
    show(left, 'fetching materials')
    // Down from the scaffolding first, if there is no other way to the chests.
    const chests = await world.find(['chest', 'barrel', 'trapped_chest'], { range: chestRange, near: middleOf, limit: 50 })
    const outside = chests.filter((c) => !inside(c))
    if (outside.length) await reach(outside, { see: true })
    if (!any) await fetch(items, chestRange, middleOf)
    else for (const id of [...spare, ...FILLERS]) {
      const short = Math.max(...Object.values(items)) - inventory.count(any)
      if (short > 0) await fetch({ [id]: inventory.count(id) + short }, chestRange, middleOf)
    }
    await craft()
  }
  if (some()) return true
  const what = lacking().map(([id, n]) => `${n - count(id)} ${id.replaceAll('_', ' ')}`).join(', ')
  ui.toast('Schematic builder', `Needs ${what}`)
  while (!some()) {
    if (player.state().dead) throw new Error('the character died')
    show(left, `waiting for ${what}`)
    await tick(20)
  }
  return true
}

// ---------- building ----------

/** A block with nothing beside it to click on: gets scaffolding under it when it is low, or beside it. */
async function hold(blocks: Block[]) {
  const planned = new Set(blocks.map(key))
  let best: { cost: number; block: Block; column: Pos[]; stand: Pos | null } | null = null
  for (const b of blocks.slice(0, 60)) {
    for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const column: Pos[] = []
      let y = dx || dz ? b.y : b.y - 1
      for (; y > b.y - 64; y--) {
        const at = { x: b.x + dx, y, z: b.z + dz }
        if (planned.has(key(at)) || !world.is(at, FREE)) break
        column.push(at)
      }
      if (!column.length || planned.has(`${b.x + dx} ${y} ${b.z + dz}`) || y <= b.y - 64) continue
      const cost = column.length + (dx || dz ? 3 : column.length > 3 ? 40 : 0) + distance(b, player.pos()) / 4
      if (!best || cost < best.cost) best = { cost, block: b, column, stand: dx || dz ? { x: b.x + dx, y: b.y + 1, z: b.z + dz } : null }
    }
  }
  if (!best) return false
  if (inventory.count(FILLERS) < Math.min(best.column.length, 64)) await moreBlocks()
  if (best.stand && best.column.length > 3) return reach(best.stand)
  // Low enough to be put up from the ground.
  const filler = spare.find((f) => inventory.count(f) >= best.column.length) ?? FILLERS.find((f) => inventory.count(f) >= best.column.length)
  if (!filler) return false
  const column = best.column.reverse().map((c) => ({ ...c, block: filler }))
  for (let i = 0; i < 6; i++) {
    const rest = column.filter((c) => world.is(c, FREE))
    if (!rest.length) return true
    if (!(await reach(rest.slice(0, 1), { build: true }))) return false
    await player.build(rest, { patience: 6 })
    remember(column.filter((c) => world.is(c, filler)))
  }
  return false
}

/** Pours every second one first: water between two sources becomes one by itself. */
const poured = (blocks: Block[]) => [...blocks].sort((a, b) => a.y - b.y || ((a.x + a.z) & 1) - ((b.x + b.z) & 1))

/** Places what is still to do of a kind; true when nothing of it is left but what was given up. */
async function build(fluid: 'water' | 'lava' | null) {
  const given = new Set<string>()
  const failures = new Map<string, number>()
  /** Those given up get another chance when more stands around them. */
  let since = 0, rounds = 0
  while (true) {
    const { block: near, food } = player.state()
    if (food < 15 && hungry) hungry = await player.eat().then(() => true, () => false)
    const query = { extra: false, fluid: !!fluid, near, limit: 400 }
    // Never up without enough to get down and across again.
    if (more && inventory.count(spare) < 16 && inventory.count(FILLERS) < 40) more = await moreBlocks(false)
    const mine = (b: Block) => !given.has(key(b)) && (!fluid || b.block === fluid)
    const all = schematic.todo(plan, { ...query, ready: true })
    show(schematic.todo(plan, { limit: 1, extra: false }).left)
    const wrong = all.blocks.filter((b) => b.kind === 'wrong' && mine(b))
    if (wrong.length) {
      await clear(wrong)
      for (const b of wrong) if (!world.is(b, FREE)) given.add(key(b))
      continue
    }
    const ready = schematic.todo(plan, query).blocks.filter(mine)
    if (!ready.length) {
      if (!given.size || !since || ++rounds > 3) {
        for (const k of given) console.warn(`could not place ${k}`)
        return
      }
      since = 0
      given.clear()
      failures.clear()
      continue
    }
    if (!all.blocks.some(mine)) {
      if (!(await hold(ready))) given.add(key(ready[0]))
      continue
    }
    const have = ready.filter((b) => inventory.count(b.item!) > 0)
    if (!have.length) {
      // All that is needed from here on, as much as fits.
      const need: Record<string, number> = {}
      for (const b of ready) need[b.item!] = Math.min(all.items[b.item!], 640)
      for (const id in all.items) if (!fluid && !id.endsWith('_bucket')) need[id] ??= Math.min(all.items[id], 640)
      await supply(need)
      continue
    }
    const work = fluid === 'water' ? poured(have) : have
    const there = await reach(work.slice(0, fluid ? 12 : 150), { build: true })
    const { placed } = await player.build(work, { patience: fluid ? 6 : 2, anyOrder: !fluid })
    if (placed || there && there.built) {
      since++
      lost = 0
      continue
    }
    if (there) lost = 0
    else if (++lost > 12) throw new Error(`no way from here to the rest, as to ${work[0].block} at ${key(work[0])}`)
    const k = key(there && there.aim || work[0])
    const n = (failures.get(k) ?? 0) + 1
    failures.set(k, n)
    if (n > 1) given.add(k)
  }
}

async function answer(blocks: number) {
  if (args.clear !== 'ask') return args.clear === 'yes'
  return (await ui.ask(`${blocks} blocks are where the schematic has air. Should they be dug away?`, ['Dig them away', 'Leave them'])) === 'Dig them away'
}

const extra = schematic.todo(plan, { limit: 100000 }).blocks.filter((b) => b.kind === 'extra' && !helpers.has(key(b)))
if (extra.length && await answer(extra.length)) {
  show(plan.blocks, 'clearing')
  await clear(extra)
}
for (const b of extra) if (!world.is(b, FREE)) foreign.add(key(b))
if (inventory.count(spare) < 128) await stock(192, spare)
await build(null)
await build('water')
await build('lava')

const scaffold = standing()
if (scaffold.length) {
  show(0, 'removing scaffolding')
  await clear(scaffold)
  await pickUp(FILLERS, 20)
}
if (!standing().length) store.set(memory)
const { left } = schematic.todo(plan, { limit: 1, extra: false })
show(left)
ui.toast('Schematic builder', left ? `Done but for ${left} blocks` : 'Done')
left
