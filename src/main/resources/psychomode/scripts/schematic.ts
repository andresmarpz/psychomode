// @name Schematic builder
// @description Builds a schematic block by block, with scaffolding that it takes away again.
// @param file text "" File in the schematics folder; empty for Litematica's
// @param clear choice(ask|yes|no) ask Dig away what is in the way
// @param chests number 0 Take materials from the chests of storage areas this near; 0 for none
// @param craft boolean true Craft what is missing
import { areas, chests as marked, FILLERS, FREE, clear as mine, distance, eyes, fetch, fillBuckets, make, middle, pickUp } from './lib.ts'

type Block = Pos & { block: string; state: string; kind: string; item?: string }
const LOST = ['NoPath', 'Stuck', 'Unreachable', 'Refused', 'Timeout', 'Replaced', 'Unsafe']
const key = (p: Pos) => `${p.x} ${p.y} ${p.z}`

async function source() {
  if (args.file) return { file: args.file, at: args.at ?? player.state().at }
  const placed = schematic.placements().filter((p) => p.enabled && p.file)
  if (!placed.length) throw new Error('Place a schematic with Litematica first, or choose a file')
  if (placed.length === 1) return placed[0]
  const name = await ui.ask('Which schematic should be built?', placed.map((p) => p.name))
  const chosen = placed.find((p) => p.name === name)
  if (!chosen) scripts.stop()
  return chosen!
}

if (args.chests && !areas('storage').length) throw new Error('mark a storage area first, with the script Areas, or set chests to 0')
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
/** Why a block could not be placed when it was last tried, and why the last walk led nowhere. */
const reasons = new Map<string, string>()
let noWay = ''
/** Blocks that were there before, where the schematic has none. */
const foreign = new Set<string>()
/** Blocks that were there before in the place of others, and stay. */
const kept = new Set<string>()
const HOLDS_THINGS = ['*chest', 'barrel', '*shulker_box', 'hopper', 'dispenser', 'dropper', '*furnace', 'smoker', 'brewing_stand', 'crafter']
/** Has to stay, or a block of the schematic breaks or falls. */
const supports = new Map(plan.supports.map((p) => [key(p), p]))
const standing = () => [...helpers.values()].filter((p) => world.is(p, FILLERS) && !supports.has(key(p)) && (schematic.state(plan, p) ?? 'air') === 'air')
/** Where the chests are looked for, and how far from there. */
const middleOf = { x: (plan.from.x + plan.to.x) / 2, y: plan.from.y, z: (plan.from.z + plan.to.z) / 2 }
const chestRange = args.chests + Math.max(plan.to.x - plan.from.x, plan.to.z - plan.from.z) / 2

function show(left: number, doing = '') {
  ui.status(`${plan.blocks - left} of ${plan.blocks}${doing && ` · ${doing}`}`, Math.max(0, plan.blocks - left) / plan.blocks)
}

// ---------- getting there ----------

/** Where the build itself goes: scaffolding there would have to be taken away first. */
const ours = schematic.todo(plan, { limit: 100000, extra: false }).blocks.filter((b) => !FILLERS.includes(b.item!)).map(({ x, y, z }) => ({ x, y, z }))

/** Goes there, where it helps through its own scaffolding or by putting up more. False when nothing helps. */
async function reach(to: any, how: { touch?: boolean; build?: boolean } = {}) {
  let why = ''
  const from = player.pos()
  const avoid = ours.filter((b) => distance(b, from) < 48)
  for (let i = 0; i < 2; i++) {
    const had = inventory.count(FILLERS)
    // Shut in by what it built it goes out through that, and mends it later.
    for (const dig of [standing, () => [...standing(), ...around()]]) {
      try {
        return await player.goTo(to, { ...how, dig: dig(), place: blocks(), avoid, seconds: 120 })
      } catch (error) {
        if (!LOST.includes(error.name)) throw error
        why = `${error.name}: ${error.message}`
      } finally {
        remember(player.scaffolding())
      }
    }
    if (had > 23 || !(await moreBlocks())) break
  }
  noWay = why
  const { x, y, z } = player.state().at, [first] = [to].flat()
  console.log(`no way from ${x} ${y} ${z} to ${key(first)}: ${why}`)
  return false
}

/** Its own blocks near where it stands, but glass, which would be lost. */
function around() {
  const { at } = player.state()
  const out: Pos[] = []
  for (let x = at.x - 3; x <= at.x + 3; x++) for (let y = at.y - 2; y <= at.y + 4; y++) for (let z = at.z - 3; z <= at.z + 3; z++) {
    const b = { x, y, z }
    if (inside(b) && !foreign.has(key(b)) && !world.is(b, [...FREE, '*glass*', 'chest', 'hopper', 'barrel', '*shulker_box'])) out.push(b)
  }
  return out
}

const clear = (blocks: Pos[]) => mine(blocks, (to) => reach(to, { touch: true })).finally(() => remember(player.scaffolding()))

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
  /** Down from the scaffolding, if there is no other way to the chests. */
  const toChests = async () => {
    const outside = (await marked(chestRange, middleOf)).filter((c) => !inside(c))
    if (outside.length) await reach(outside, { touch: true })
  }
  const buckets = ['bucket', 'water_bucket']
  /** Where water froze, ice that is broken over a floor or more water is water again. */
  const thaw = async () => {
    const ice = (await world.find('ice', { range: 64, limit: 100 })).filter((b) => !inside(b) && !world.is({ ...b, y: b.y - 1 }, 'air'))
    if (!ice.length || !(await reach(ice, { touch: true }))) return false
    let broken = 0
    for (const b of ice.filter((b) => distance(middle(b), eyes()) < 4.5)) {
      if (broken < 4 && world.sees(b)) await player.mine(b).then(() => broken++, (error) => { if (!LOST.includes(error.name)) throw error })
    }
    return broken > 0
  }
  const water = async () => {
    show(left, 'fetching water')
    const fill = async () => await fillBuckets(Math.min(items.water_bucket, inventory.count(buckets)), inside) > 0
    if (await fill()) return true
    if (await thaw() && await fill()) return true
    // Down from the scaffolding first.
    const pools = (await world.find('water[level=0]', { range: 64, limit: 400 })).filter((w) => !inside(w))
    return pools.length > 0 && !!(await reach(pools, { touch: true })) && await fill()
  }
  if (items.water_bucket) {
    if (!inventory.count(buckets) && args.chests) {
      show(left, 'fetching buckets')
      await toChests()
      // Many at once, as each trip is long.
      await fetch({ bucket: Math.min(items.water_bucket, 9) }, chestRange, middleOf)
      if (!inventory.count(buckets)) await fetch({ water_bucket: items.water_bucket }, chestRange, middleOf)
    }
    if (!inventory.count(buckets) && args.craft) await make('bucket').catch(() => false)
    if (await water()) return true
  }
  await craft()
  if (args.chests && lacking().length) {
    show(left, 'fetching materials')
    await toChests()
    if (!any) await fetch(items, chestRange, middleOf)
    else for (const id of [...spare, ...FILLERS]) {
      const short = Math.max(...Object.values(items)) - inventory.count(any)
      if (short > 0) await fetch({ [id]: inventory.count(id) + short }, chestRange, middleOf)
    }
    await craft()
  }
  if (some()) return true
  const what = lacking().map(([id, n]) => id !== 'water_bucket' ? `${n - count(id)} ${id.replaceAll('_', ' ')}` : inventory.count(buckets) ? 'water within 48 blocks' : 'a bucket').join(', ')
  ui.toast('Schematic builder', `Needs ${what}`)
  for (let seconds = 1; !some(); seconds++) {
    if (player.state().dead) throw new Error('the character died')
    show(left, `waiting for ${what}`)
    await tick(20)
    if (seconds % 5 === 0 && items.water_bucket && inventory.count(buckets) && await water()) return true
    // Perhaps somebody has put some into a chest.
    if (seconds % 30 === 0 && args.chests) await fetch(items.water_bucket ? { ...items, bucket: 3 } : items, chestRange, middleOf)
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
  if (best.stand && best.column.length > 3) return !!(await reach(best.stand)) && !world.is(best.column[0], FREE)
  // Low enough to be put up from the ground.
  const filler = spare.find((f) => inventory.count(f) >= best.column.length) ?? FILLERS.find((f) => inventory.count(f) >= best.column.length)
  if (!filler) return false
  const column = best.column.reverse().map((c) => ({ ...c, state: filler }))
  for (let i = 0; i < 6; i++) {
    const rest = column.filter((c) => world.is(c, FREE))
    if (!rest.length) return true
    if (!(await reach(rest.slice(0, 1), { build: true }))) return false
    await player.build(rest, { patience: 6 })
    remember(column.filter((c) => world.is(c, filler)))
  }
  return false
}

/** The supports still to be put up, as blocks of whatever there is most of. */
function propped(): Block[] {
  const [filler] = [...blocks()].sort((a, b) => inventory.count(b) - inventory.count(a))
  return [...supports.values()].filter((p) => world.is(p, FREE)).map((p) => ({ ...p, block: filler, state: filler, kind: 'missing', item: filler }))
}
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
const touching = (p: Pos) => SIDES.some(([x, y, z]) => !world.is({ x: p.x + x, y: p.y + y, z: p.z + z }, FREE))

/** Whether the block is there and only has to be used, such as a door that stands open: that takes no item. */
const set = (b: Block) => world.is(b, b.block) && !/type=double|(layers|candles|pickles|eggs|_amount)=/.test(b.state)
const has = (b: Block) => inventory.count(b.item!) > 0 || set(b)

const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const planned = (p: Pos) => !/^(air|cave_air|water|lava)\b/.test(schematic.state(plan, p) ?? 'air')
/** Whether it would shut in a block that is still missing under it, such as the floor under a chest. */
function shuts(b: Block) {
  const under = { x: b.x, y: b.y - 1, z: b.z }
  return planned(under) && world.is(under, FREE) && AROUND.every(([x, z]) => {
    const beside = { x: under.x + x, y: under.y, z: under.z + z }
    return planned(beside) || !world.is(beside, FREE)
  })
}

/** Puts scaffolding where a block that lies or points a certain way has to be clicked on, when nothing will be there. */
async function brace(b: Block) {
  const axis = /axis=([xyz])/.exec(b.state)?.[1], facing = /^hopper\[.*facing=(\w+)/.exec(b.state)?.[1]
  const sides = SIDES.filter(([x, y, z]) => axis ? { x, y, z }[axis] : facing && facing === (x > 0 ? 'east' : x < 0 ? 'west' : z > 0 ? 'south' : z < 0 ? 'north' : y < 0 ? 'down' : ''))
  for (const [x, y, z] of sides) {
    const at = { x: b.x + x, y: b.y + y, z: b.z + z }, filler = blocks().find((f) => inventory.count(f) > 0)
    if (!filler || planned(at) || !world.is(at, FREE) || !touching(at)) continue
    const helper = { ...at, state: filler }
    if (!(await reach([helper], { build: true }))) continue
    await player.build([helper], { patience: 6 }).catch((error) => { if (!LOST.includes(error.name)) throw error })
    if (!world.is(at, filler)) continue
    remember([at])
    return true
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
  let since = 0, rounds = 0, stocked = false
  const froze = new Map<string, number>(), braced = new Set<string>()
  while (true) {
    const { at: near, food } = player.state()
    if (food < 15 && hungry) hungry = await player.eat().then(() => true, () => false)
    const query = { extra: false, fluid: !!fluid, near, limit: 400 }
    // Never up without enough to get down and across again.
    if (more && inventory.count(spare) < 16 && inventory.count(FILLERS) < 40) more = await moreBlocks(false)
    const open = (b: Block) => !given.has(key(b)) && !kept.has(key(b)) && (!fluid || b.block === fluid)
    const all = schematic.todo(plan, { ...query, ready: true })
    show(schematic.todo(plan, { limit: 1, extra: false }).left)
    const wrong = all.blocks.filter((b) => b.kind === 'wrong' && open(b))
    if (wrong.length) {
      for (const b of wrong) if (world.is(b, 'ice')) froze.set(key(b), (froze.get(key(b)) ?? 0) + 1)
      await clear(wrong)
      // Where it freezes again and again it is too cold for open water.
      for (const b of wrong) if (!world.is(b, FREE) || (froze.get(key(b)) ?? 0) > 2) {
        given.add(key(b))
        reasons.set(key(b), world.is(b, FREE) ? 'it freezes there' : 'what stands there could not be taken away')
      }
      continue
    }
    const props = fluid ? [] : propped().filter(open)
    const ready = [...props, ...schematic.todo(plan, query).blocks.filter(open)].sort((a, b) => a.y - b.y)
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
    /** What can be placed as things stand; the rest once these are there. */
    const waits = (b: Block) => !fluid && !given.has(`${b.x} ${b.y - 1} ${b.z}`) && shuts(b)
    const now = [...props.filter(touching), ...all.blocks.filter((b) => open(b) && !waits(b))]
    /** All that is needed from here on, as much as fits. */
    const need = () => {
      const out: Record<string, number> = {}
      for (const b of ready) if (!set(b)) out[b.item!] = Math.min(all.items[b.item!] ?? props.length, 640)
      const there = ready.filter(set).map((b) => b.item)
      for (const id in all.items) if (!fluid && !id.endsWith('_bucket') && !there.includes(id)) out[id] ??= Math.min(all.items[id], 640)
      return out
    }
    if (!now.length) {
      // Not up a pillar first and then down again for what goes there.
      if (!stocked && ready.some((b) => !has(b))) {
        stocked = true
        await supply(need())
        continue
      }
      if (!(await hold(ready))) {
        given.add(key(ready[0]))
        reasons.set(key(ready[0]), 'there is nothing beside it to place it on')
      }
      continue
    }
    // What is far from all that can be placed would only lead astray.
    const have = ready.filter((b) => has(b) && !waits(b) && now.some((n) => Math.abs(n.y - b.y) < 4 && distance(n, b) < 10))
    if (!now.some(has)) {
      await supply(need())
      continue
    }
    const work = fluid === 'water' ? poured(have) : have
    const there = await reach(work.slice(0, fluid ? 12 : 150), { build: true })
    const { placed } = await player.build(work, { patience: fluid ? 6 : 2, anyOrder: !fluid })
    if (placed || there && there.built) {
      stocked = false
      since++
      lost = 0
      continue
    }
    if (there) lost = 0
    else if (++lost > 12) throw new Error(`no way from here to the rest, as to ${work[0].state} at ${key(work[0])}`)
    const k = key(there && there.aim || work[0])
    const n = (failures.get(k) ?? 0) + 1
    failures.set(k, n)
    if (n < 2) continue
    const stuck = work.find((b) => key(b) === k)
    if (stuck && !braced.has(k)) {
      braced.add(k)
      if (await brace(stuck)) { failures.delete(k); continue }
    }
    given.add(k)
    reasons.set(k, there ? 'no click from where it stood gave it' : noWay)
  }
}

async function answer(blocks: number) {
  if (args.clear !== 'ask') return args.clear === 'yes'
  return (await ui.ask(`${blocks} blocks are in the way of the schematic. Should they be dug away?`, ['Dig them away', 'Leave them'])) === 'Dig them away'
}

/** All that stands where the schematic has air or another block. What holds things is never dug away. */
const before = schematic.todo(plan, { limit: 100000 }).blocks.filter((b) => b.kind !== 'missing' && !helpers.has(key(b)) && !supports.has(key(b)))
const inTheWay = before.filter((b) => !world.is(b, HOLDS_THINGS))
if (inTheWay.length && await answer(inTheWay.length)) {
  show(plan.blocks, 'clearing')
  await clear(inTheWay)
}
for (const b of before) if (!world.is(b, FREE)) {
  foreign.add(key(b))
  if (b.kind === 'wrong') kept.add(key(b))
}
if (kept.size) console.warn(`left ${kept.size} blocks that stand where the schematic has others`)
if (inventory.count(spare) < 128) await stock(192, spare)
const missing = () => schematic.todo(plan, { limit: 1, extra: false }).left
for (let fewest = Infinity, idle = 0; idle < 2;) {
  await build(null)
  await build('water')
  await build('lava')
  const scaffold = standing()
  if (scaffold.length) {
    show(missing(), 'removing scaffolding')
    await clear(scaffold)
    await pickUp(FILLERS, 20)
  }
  // What the scaffolding was in the way of can be built now, and what was taken out to get at it is put back.
  const rest = missing() + standing().length
  if (!rest) break
  if (rest >= fewest) idle++
  fewest = Math.min(fewest, rest)
}
if (!standing().length) store.set(memory)
const { left } = schematic.todo(plan, { limit: 1, extra: false })
show(left)
for (const b of left ? schematic.todo(plan, { limit: 20, extra: false }).blocks : []) {
  console.warn(`missing ${b.state} at ${key(b)}: ${kept.has(key(b)) ? 'another block stands there' : reasons.get(key(b)) ?? 'not tried'}`)
}
const held = plan.supports.filter((p) => world.is(p, FILLERS)).length
if (held) console.log(`left ${held} blocks standing that the schematic does not have, as others would break without them`)
const own = standing()
if (own.length) console.warn(`could not take away ${own.length} blocks of the scaffolding: ${own.slice(0, 20).map(key).join('; ')}`)
ui.toast('Schematic builder', (left ? `Not done: ${left} blocks are missing` : own.length ? 'Not done' : 'Done') + (own.length ? `, ${own.length} blocks of scaffolding still stand` : '') + (held ? `, with ${held} supports` : ''))
const result = { left, scaffolding: own }
result
