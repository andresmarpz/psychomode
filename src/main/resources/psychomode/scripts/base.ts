// @library
// What the jobs share: the areas the player allows, what is in the chests, trips, furnaces, getting things, and a runner
// that can be stopped and started again at any point. See docs/AUTOPILOT.md.
import { allowed, areas, arrived, chestKey, distance, FILLERS, inside, keepOut, kind, landed, noteChest, pickUp, stackOf, type Area, type Chest } from './lib.ts'
import { FUELS, load, plan, slots, stops, total, type Count, type Plan, type Recipe, type Sources, type Step } from './plan.ts'

export { allowed, areas, inside, kind, stackOf, type Area, type Chest }
export type { Use } from './lib.ts'

/** Errors of one step that a job goes round, instead of ending. */
export const LOST = ['NoPath', 'Stuck', 'Unreachable', 'Refused', 'Timeout', 'Replaced', 'Unsafe', 'NoMenu', 'Gone', 'NoItem', 'Full', 'NoTable', 'NoRecipe', 'NoTool']
export const key = (p: Pos) => `${p.x} ${p.y} ${p.z}`
export const words = (id: string) => id.replaceAll('_', ' ')
export const list = (c: Count, most = 6) => {
  const all = Object.entries(c).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])
  return all.slice(0, most).map(([id, n]) => `${n} ${words(id)}`).join(', ') + (all.length > most ? ` and ${all.length - most} more` : '')
}
export const middle = (p: Pos) => ({ x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 })
const eyes = () => { const { x, y, z } = player.pos(); return { x, y: y + 1.6, z } }
const now = () => Math.floor(Date.now() / 1000)
const add = (to: Count, id: string, n: number) => { if (n) to[id] = (to[id] ?? 0) + n }
export const plus = (...all: Count[]) => { const out: Count = {}; for (const c of all) for (const id in c) add(out, id, c[id]); return out }
export const fail = (name: string, message: string) => Object.assign(new Error(message), { name })

/** "64 oak_planks, hopper 10, glass" as counts. */
export function parseItems(text: string): Count {
  const out: Count = {}
  for (const part of text.split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)\s*x?\s+(.+)$/) ?? part.match(/^(.+?)\s+x?(\d+)$/)?.map((v, i, a) => i === 1 ? a[2] : i === 2 ? a[1] : v) ?? [part, '1', part]
    const id = m[2].trim().toLowerCase().replace(/^minecraft:/, '').replaceAll(' ', '_')
    if (!stackOf(id)) throw new Error(`there is no item "${id}"`)
    add(out, id, +m[1])
  }
  return out
}

/** "10 64 -20" as a position, or null when it is empty. */
export function parsePos(text: string): Pos | null {
  const n = (text ?? '').match(/-?\d+/g)?.map(Number)
  if (!n?.length) return null
  if (n.length !== 3) throw new Error(`"${text}" should be three numbers, such as 10 64 -20`)
  return { x: n[0], y: n[1], z: n[2] }
}

// ---------- areas ----------

/** The blocks of an area that match, by looking at a copy of it, a few layers at a time. */
export async function scan(a: { from: Pos; to: Pos }, each: (state: string, x: number, y: number, z: number, r: Region) => void, wanted: (state: string) => boolean) {
  const layer = (a.to.x - a.from.x + 1) * (a.to.z - a.from.z + 1), high = Math.max(1, Math.floor(60000 / layer))
  for (let y = a.from.y; y <= a.to.y; y += high) {
    const r = region({ ...a.from, y }, { ...a.to, y: Math.min(a.to.y, y + high - 1) })
    const good = r.palette.map(wanted)
    if (good.some(Boolean)) for (let i = 0; i < r.data.length; i++) {
      if (!good[r.data[i]]) continue
      const x = i % r.size.x, z = Math.floor(i / r.size.x) % r.size.z
      each(r.palette[r.data[i]], r.min.x + x, r.min.y + Math.floor(i / (r.size.x * r.size.z)), r.min.z + z, r)
    }
    if (y + high <= a.to.y) await tick()
  }
}
export const loaded = (a: Area) => [a.from, a.to, { ...a.from, z: a.to.z }, { ...a.to, z: a.from.z }].every((p) => world.loaded(p))

/** Goes somewhere. Out of a pit it dug in a gather area it makes itself steps, there and nowhere else. */
export async function walk(to: any, options: Parameters<typeof player.goTo>[1] = {}) {
  try {
    return await player.goTo(to, options)
  } catch (error) {
    const { at: me } = player.state()
    if (error.name !== 'NoPath' || !allowed(me, 'gather')) throw error
    const steps: Pos[] = []
    for (let x = me.x - 5; x <= me.x + 5; x++) for (let z = me.z - 5; z <= me.z + 5; z++) for (let y = me.y; y <= me.y + 8; y++) if (allowed({ x, y, z }, 'gather') && !world.is({ x, y, z }, ['air', 'cave_air'])) steps.push({ x, y, z })
    return player.goTo(to, { ...options, dig: steps }).catch((again) => {
      if (again.name !== 'NoPath') throw again
      return player.goTo(to, { ...options, dig: steps, place: FILLERS })
    })
  }
}

// ---------- stock ----------

/** Ones nobody got to in this run. */
const lost = new Set<string>()
let chests: Chest[] = []

/** Notes what is in the chest that is open. */
function note(at: Pos & { block?: string }) {
  const c = noteChest(at)
  if (!c) return
  const i = chests.findIndex((o) => key(o) === key(at))
  if (i < 0) chests.push(c)
  else chests[i] = c
}

/** The chests of the storage areas, as they are remembered; ones never opened have `seen` 0. */
export async function findChests() {
  const out = new Map<string, Chest>(), all = memory.get(), never = keepOut(), { dimension } = player.state()
  for (const a of areas('storage')) {
    if (!loaded(a)) {
      // The memory may have more than scripts opened: also what the player did, a friend's chest or a shulker box.
      for (const k in all) if (k.startsWith(`chest ${a.dimension} `) && inside(a, all[k]) && !never(all[k]) && /^(chest|trapped_chest|barrel)$/.test(all[k].block)) out.set(key(all[k]), all[k])
      continue
    }
    await scan(a, (state, x, y, z) => {
      const at = { x, y, z }
      if (out.has(key(at)) || never(at)) return
      const before = all[`chest ${dimension} ${key(at)}`] as Chest | undefined
      const block = state.split('[')[0]
      out.set(key(at), before?.block === block ? before : { ...at, block, size: 27, used: 0, items: {}, seen: 0 })
    }, (s) => /^(chest|trapped_chest)\[.*type=(left|single)/.test(s) || /^barrel\b/.test(s))
  }
  return chests = [...out.values()]
}
export const within = (name: string) => { const in_ = areas('storage', name); return (c: Pos) => !name || in_.some((a) => inside(a, c)) }
export const reachable = () => chests.filter((c) => !lost.has(key(c)))
/** How many of each are in the chests, or in those of one storage area. */
export const stock = (name = '') => plus(...reachable().filter(within(name)).map((c) => c.items))

/**
 * Goes to the places, the nearest first, opens each and does something with it. Returns those it could not open.
 *
 * What the server puts in the inventory while a menu closes it tells to that menu, and the client hears of it only with the
 * next one. So when the job has nothing of its own, what comes to light with a menu is the player's.
 */
export async function visit<T extends Pos>(places: T[], act: (at: T) => unknown) {
  const left = new Set(places), failed: T[] = [], tries = new Map<T, number>()
  while (left.size) {
    try {
      await walk([...left], { touch: true, seconds: 180 })
    } catch (error) {
      if (!LOST.includes(error.name)) throw error
      failed.push(...left)
      console.log(`no way to ${[...left].map(key).join(', ')}: ${error.name}: ${error.message}`)
      break
    }
    // All that can be reached from here, from one side to the other.
    const eye = eyes(), { yaw } = player.state()
    const turn = (p: Pos) => { const d = Math.atan2(-(p.x + 0.5 - eye.x), p.z + 0.5 - eye.z) * 180 / Math.PI - yaw; return ((d + 540) % 360) - 180 }
    let here = [...left].filter((p) => distance(middle(p), eye) < 4.6 && world.sees(p))
    if (!here.length) here = [...left].sort((a, b) => distance(middle(a), eye) - distance(middle(b), eye)).slice(0, 1)
    const right = here.filter((p) => turn(p) >= 0).length * 2 >= here.length
    here.sort((a, b) => right ? turn(a) - turn(b) : turn(b) - turn(a))
    for (const p of here) {
      const none = !!working && !working.dead() && !total(working.goods())
      try {
        try { await player.interact(p, { menu: true }) } finally { if (none) working!.leave() }
      } catch (error) {
        if (!LOST.includes(error.name)) throw error
        const n = (tries.get(p) ?? 0) + 1
        tries.set(p, n)
        if (n > 1) {
          failed.push(p)
          left.delete(p)
          console.log(`could not open ${key(p)}: ${error.name}: ${error.message}`)
        }
        continue
      }
      left.delete(p)
      try { await act(p) } finally { container.close() }
      await tick()
    }
  }
  return failed
}

/** Visits chests and notes what is in them. One that is changed counts as not seen until then, in case the script is stopped. */
export const noted = async (cs: Chest[], act?: (c: Chest) => unknown) => {
  const failed = await visit(cs, async (c) => {
    if (act) memory.set(chestKey(c), { ...c, seen: 0 })
    try { await act?.(c) } finally { note(c) }
  })
  await unreached(failed)
}

/** Leaves out what could not be got at in this run. When that is all there is, there is no use in going on. */
async function unreached(places: Pos[]) {
  if (!places.length) return
  for (const p of places) lost.add(key(p))
  const rest = reachable()
  try {
    if (!rest.length) throw fail('NoPath', '')
    await walk(rest, { touch: true, seconds: 180 })
  } catch (error) {
    if (error.name !== 'NoPath') throw error
    const { x, y, z } = player.state().at
    throw fail('NoWay', `there is no way to the storage areas from ${x} ${y} ${z}; bring me there and start again`)
  }
}

/** Looks into the chests that are not known, or were seen longer ago than some minutes. */
export async function survey(minutes = 30, show: (text: string) => void = () => {}) {
  await findChests()
  const old = reachable().filter((c) => c.seen <= now() - minutes * 60)
  let n = 0
  const step = () => show(`looking into chest ${++n} of ${old.length}`)
  await unreached(await visit(old, (c) => { step(); note(c) }))
  return old.length
}

/** What is in the inventory, without armor and the other hand. */
export function carried() {
  const out: Count = {}
  for (const i of inventory.items()) add(out, kind(i), i.count)
  return out
}

/** Moves things of one kind out of the open chest, and nothing that only has the same id. Returns how many. */
export async function takeKind(k: string, count: number) {
  let left = count
  while (left > 0) {
    const i = container.state()?.items.filter((i) => kind(i) === k).sort((a, b) => a.count - b.count)[0]
    const n = i ? await container.take(i.slot, Math.min(left, i.count)) : 0
    if (!n) break
    left -= n
  }
  return count - left
}
/** The same into it. */
export async function putKind(k: string, count: number) {
  let left = count
  while (left > 0) {
    const i = inventory.items().filter((i) => kind(i) === k).sort((a, b) => a.count - b.count)[0]
    if (!i) break
    const most = Math.min(left, i.count), had = carried()[k] ?? 0, told = await container.put(i.slot, most)
    // A server that answers late can have it tell less than went: to go on by that would put in the player's own.
    const n = Math.min(most, Math.max(told, had - (carried()[k] ?? 0)))
    if (!n) break
    left -= n
  }
  return count - left
}

/** Takes things out of the chests, as many as there are, and returns how many it got. */
export async function take(items: Count, from = '') {
  const left = { ...items }, got: Count = {}
  for (let round = 0; round < 3; round++) {
    const { stops: way } = stops(left, reachable().filter(within(from)), player.pos())
    if (!way.length) break
    await noted(way.map((s) => s.box as Chest), async (c) => {
      const there = container.state()?.items ?? []
      for (const id in left) {
        if (left[id] <= 0 || !there.some((i) => i.id === id)) continue
        const n = await takeKind(id, left[id])
        left[id] -= n
        add(got, id, n)
      }
    })
    if (total(left) <= 0) break
  }
  return got
}

const room = (c: Chest, id: string) => {
  const stack = Math.max(1, stackOf(id.split(' ')[0]))
  return (c.seen ? c.size - c.used : 0) * stack + (c.items[id] ? (stack - c.items[id] % stack) % stack : 0)
}

/** Puts things away: to their own kind first, else where there is room. Returns what did not fit anywhere. */
export async function put(items: Count, into = '') {
  const left = Object.fromEntries(Object.entries(items).filter(([, n]) => n > 0))
  for (let round = 0; round < 4 && total(left) > 0; round++) {
    const targets = new Map<Chest, Count>(), me = player.pos()
    const spare = new Map(reachable().filter(within(into)).map((c) => [c, c.size - c.used]))
    for (const id in left) {
      if (left[id] <= 0) continue
      const stack = Math.max(1, stackOf(id))
      const score = (c: Chest) => (c.items[id] ? 1000 : 0) + (targets.has(c) ? 100 : 0) - distance(c, me)
      let n = left[id]
      for (const c of [...spare.keys()].sort((a, b) => score(b) - score(a))) {
        const k = Math.min(n, spare.get(c)! * stack + Math.max(0, room(c, id) - (c.size - c.used) * stack))
        if (k <= 0) continue
        targets.set(c, { ...targets.get(c), [id]: k })
        spare.set(c, Math.max(0, spare.get(c)! - Math.ceil(k / stack)))
        if ((n -= k) <= 0) break
      }
    }
    if (!targets.size) break
    await noted([...targets.keys()], async (c) => {
      for (const id in targets.get(c)) left[id] -= await putKind(id, Math.min(left[id], targets.get(c)![id]))
    })
  }
  return Object.fromEntries(Object.entries(left).filter(([, n]) => n > 0))
}

// ---------- gathering ----------

const EARTH = ['dirt', 'coarse_dirt', 'rooted_dirt', 'mud', 'clay', 'sand', 'red_sand', 'gravel', 'soul_sand', 'soul_soil', 'snow_block', 'moss_block', 'pale_moss_block']
const ROCK = ['cobblestone', 'mossy_cobblestone', 'andesite', 'diorite', 'granite', 'tuff', 'calcite', 'dripstone_block', 'sandstone', 'red_sandstone', 'netherrack', 'basalt', 'smooth_basalt', 'blackstone',
  'end_stone', 'magma_block', 'terracotta', 'white_terracotta', 'orange_terracotta', 'yellow_terracotta', 'red_terracotta', 'brown_terracotta', 'light_gray_terracotta', 'crimson_nylium', 'warped_nylium', 'prismarine']
const PLANTS = ['pumpkin', 'cactus', 'sugar_cane', 'bamboo', 'dandelion', 'poppy', 'blue_orchid', 'allium', 'azure_bluet', 'red_tulip', 'orange_tulip', 'white_tulip', 'pink_tulip', 'oxeye_daisy', 'cornflower',
  'lily_of_the_valley', 'sunflower', 'lilac', 'rose_bush', 'peony', 'brown_mushroom', 'red_mushroom', 'shroomlight', 'nether_wart_block', 'warped_wart_block']
/** What to break for an item whose block has another name, how many one gives, and the least tool for it. */
const FROM: Record<string, { blocks: string[]; gives?: number; tool?: string }> = {
  dirt: { blocks: ['dirt', 'grass_block'] }, cobblestone: { blocks: ['stone', 'cobblestone'], tool: 'wooden_pickaxe' },
  cobbled_deepslate: { blocks: ['deepslate', 'cobbled_deepslate'], tool: 'wooden_pickaxe' }, clay_ball: { blocks: ['clay'], gives: 4 },
  coal: { blocks: ['coal_ore', 'deepslate_coal_ore'], tool: 'wooden_pickaxe' }, raw_iron: { blocks: ['iron_ore', 'deepslate_iron_ore'], tool: 'stone_pickaxe' },
  raw_copper: { blocks: ['copper_ore', 'deepslate_copper_ore'], gives: 3, tool: 'stone_pickaxe' }, raw_gold: { blocks: ['gold_ore', 'deepslate_gold_ore'], tool: 'iron_pickaxe' },
  redstone: { blocks: ['redstone_ore', 'deepslate_redstone_ore'], gives: 4, tool: 'iron_pickaxe' }, lapis_lazuli: { blocks: ['lapis_ore', 'deepslate_lapis_ore'], gives: 5, tool: 'stone_pickaxe' },
  diamond: { blocks: ['diamond_ore', 'deepslate_diamond_ore'], tool: 'iron_pickaxe' }, emerald: { blocks: ['emerald_ore', 'deepslate_emerald_ore'], tool: 'iron_pickaxe' },
  quartz: { blocks: ['nether_quartz_ore'], tool: 'wooden_pickaxe' }, obsidian: { blocks: ['obsidian'], tool: 'diamond_pickaxe' }, glowstone_dust: { blocks: ['glowstone'], gives: 2 },
  melon_slice: { blocks: ['melon'], gives: 3 }, wheat: { blocks: ['wheat[age=7]'] }, carrot: { blocks: ['carrots[age=7]'], gives: 2 }, potato: { blocks: ['potatoes[age=7]'], gives: 2 },
}
function digs(id: string): { blocks: string[]; gives?: number; tool?: string } | null {
  if (FROM[id]) return FROM[id]
  if (ROCK.includes(id)) return { blocks: [id], tool: 'wooden_pickaxe' }
  return EARTH.includes(id) || PLANTS.includes(id) || /^(?!stripped).*_(log|stem)$/.test(id) ? { blocks: [id] } : null
}
const isOre = (block: string) => /_ore$|^ancient_debris$/.test(block)
const better = (least: string) => { const [tier, type] = least.split('_'); return TIERS.slice(TIERS.indexOf(tier)).map((t) => `${t}_${type}`) }
/** How many blocks the tools carried still do; one about to break is spared. */
const lasts = (tools: string[]) => inventory.items().reduce((n, i) => n + (tools.includes(i.id) ? Math.max(0, (i.durability ?? 99) - 2) : 0), 0)
const TIERS = ['wooden', 'golden', 'stone', 'copper', 'iron', 'diamond', 'netherite']

/** How many of each block the gather areas have; ores only as far as they are in sight. */
let ground: Count = {}
async function surveyGround() {
  ground = {}
  for (const a of areas('gather')) {
    const name = `ground ${a.dimension} ${a.name}`
    if (!loaded(a)) {
      const before = memory.get(name)
      if (!before) await player.goTo({ x: Math.round((a.from.x + a.to.x) / 2), z: Math.round((a.from.z + a.to.z) / 2) }, { within: 12 }).catch(() => {})
      if (!loaded(a)) { ground = plus(ground, before ?? {}); continue }
    }
    const blocks: Count = {}
    await scan(a, (state) => add(blocks, state.split('[')[0], 1), (s) => !isOre(s.split('[')[0]) && !/^(cave_|void_)?air$/.test(s))
    const at = { x: Math.round((a.from.x + a.to.x) / 2), y: Math.round((a.from.y + a.to.y) / 2), z: Math.round((a.from.z + a.to.z) / 2) }
    for (const o of await world.find(['*_ore', 'ancient_debris'], { near: at, range: Math.ceil(distance(a.from, a.to) / 2), limit: 200 })) if (inside(a, o)) add(blocks, o.block, 1)
    memory.set(name, blocks)
    ground = plus(ground, blocks)
  }
}

/** Blocks to break for an item near the player: ones with a free side, so that they can be got at. */
function exposed(blocks: string[], skip: Set<string>) {
  const me = player.state().at, out: (Pos & { cost: number })[] = [], never = keepOut()
  const names = new Set(blocks.map((b) => b.split('[')[0])), tree = blocks.some((b) => /_(log|stem)$/.test(b))
  for (const a of areas('gather')) {
    // The part of the area around the player, or around its nearest point.
    const near = { x: Math.min(a.to.x, Math.max(a.from.x, me.x)), y: Math.min(a.to.y, Math.max(a.from.y, me.y)), z: Math.min(a.to.z, Math.max(a.from.z, me.z)) }
    for (const [wide, high] of [[14, 8], [40, 24]]) {
      const from = { x: Math.max(a.from.x, near.x - wide), y: Math.max(a.from.y, near.y - high), z: Math.max(a.from.z, near.z - wide) }
      const to = { x: Math.min(a.to.x, near.x + wide), y: Math.min(a.to.y, near.y + high), z: Math.min(a.to.z, near.z + wide) }
      const r = region({ x: from.x - 1, y: from.y - 1, z: from.z - 1 }, { x: to.x + 1, y: to.y + 1, z: to.z + 1 })
      const { x: sx, z: sz } = r.size, up = sx * sz, d = r.data
      const good = r.palette.map((s) => names.has(s.split('[')[0]) && blocks.some((b) => !b.includes('[') || b.slice(b.indexOf('[') + 1, -1).split(',').every((v) => s.includes(v))))
      const free = r.palette.map((s) => /^((cave_)?air|short_grass|tall_grass|snow|fern|.*_leaves|vine)\b/.test(s))
      if (!good.some(Boolean)) continue
      const before = out.length
      for (let y = from.y; y <= to.y; y++) for (let z = from.z; z <= to.z; z++) for (let x = from.x; x <= to.x; x++) {
        const i = ((y - r.min.y) * sz + z - r.min.z) * sx + x - r.min.x
        if (!good[d[i]] || !(free[d[i + 1]] || free[d[i - 1]] || free[d[i + sx]] || free[d[i - sx]] || free[d[i + up]] || free[d[i - up]])) continue
        const at = { x, y, z }
        if (skip.has(key(at)) || never(at)) continue
        // Layer by layer from the top, so that no holes are left; a tree from the bottom.
        out.push({ ...at, cost: Math.hypot(x - me.x, z - me.z) + (tree ? Math.abs(y - me.y) : (near.y + high - y) * 3) })
      }
      if (out.length > before) break
    }
  }
  return out.sort((a, b) => a.cost - b.cost).slice(0, 48)
}

/** Picks up what lies around in a gather area, also down in a hole. */
async function collect(id: string, range = 7) {
  const given = new Set<number>()
  const next = () => world.entities({ type: 'item', range }).find((e) => e.item!.id === id && !given.has(e.id))
  // What was broken just now takes a moment to appear.
  for (let drop = await arrived(next, 6); drop && inventory.free() > 0; drop = await arrived(next)) {
    given.add(drop.id)
    const { id: it } = drop
    await until(() => { const e = world.entities({ type: 'item', range: range + 4 }).find((e) => e.id === it); return !e || landed(e) }, 40)
    for (const near of [1, 0]) {
      try { await walk(drop, { within: near, seconds: 18 }) } catch (error) { if (!LOST.includes(error.name)) throw error; break }
      if (await until(() => !world.entity(drop!), 12)) break
    }
  }
}

/** Breaks blocks in the gather areas until there are so many more of an item. Returns how many it got. */
async function dig(id: string, count: number, show: (got: number) => void) {
  const { blocks } = digs(id)!, start = inventory.count(id), skip = new Set<string>()
  const got = () => inventory.count(id) - start
  // From the top down, so that it never stands in a hole; trees from below.
  const tree = /_(log|stem)$/.test(blocks[0])
  let layers = !tree
  for (let idle = 0; got() < count && inventory.free() > 1 && idle < 6;) {
    show(got())
    let near = exposed(blocks, skip)
    if (isOre(blocks[0])) near = near.filter((b) => world.sees(b))
    if (!near.length) break
    const had = got()
    if (layers) { const top = Math.max(...near.map((b) => b.y)); near = near.filter((b) => b.y >= top - 1) }
    try {
      await player.goTo(near, { touch: true, seconds: 120 }).catch((error) => {
        if (error.name !== 'NoPath') throw error
        return player.goTo(near, { touch: true, dig: '*_leaves', seconds: 120 }).catch((again) => {
          if (again.name !== 'NoPath') throw again
          return walk(near, { touch: true, seconds: 120 })
        })
      })
    } catch (error) {
      if (!LOST.includes(error.name)) throw error
      if (layers && error.name === 'NoPath') { layers = false; continue }
      near.forEach((b) => skip.add(key(b)))
      idle++
      continue
    }
    const eye = eyes(), { at: feet } = player.state()
    const under = (b: Pos) => b.x === feet.x && b.z === feet.z && b.y < feet.y
    if (!tree && near.some((b) => b.y >= feet.y - 1 && distance(middle(b), eye) < 4.7)) near = near.filter((b) => b.y >= feet.y - 1)
    let mined = 0
    for (const b of near.filter((b) => !under(b) && distance(middle(b), eye) < 4.7).concat(near.filter(under).slice(0, 1))) {
      if (got() + mined * (digs(id)!.gives ?? 1) >= count) break
      if (!world.sees(b)) continue
      try {
        await player.mine(b, { drop: true })
        mined++
      } catch (error) {
        if (error.name === 'NoTool') return got() // worn out
        if (!LOST.includes(error.name)) throw error
        skip.add(key(b))
      }
    }
    if (!mined) skip.add(key(near[0]))
    await collect(id)
    idle = got() > had ? 0 : idle + 1
  }
  return got()
}

// ---------- furnaces ----------

interface Oven extends Pos { block: string; id: string; count: number; since: number }
const OVENS = ['furnace']
const oven = (p: Pos) => `furnace ${player.state().dimension} ${key(p)}`
/** Furnaces that cook for a job. */
const cooking = (): Oven[] => { const all = memory.get(), { dimension } = player.state(); return Object.keys(all).filter((k) => k.startsWith(`furnace ${dimension} `)).map((k) => all[k]).filter((o) => !lost.has(key(o))) }
const lit = (p: Pos) => world.state(p).includes('lit=true')
/** Those of the job that were seen burning, by place and when they were filled. */
const glowed = new Set<string>()
/** By the clock, or as it went out: the server may run faster or slower than the clock. */
const done = (o: Oven) => {
  const k = `${key(o)} ${o.since}`
  if (now() >= o.since + o.count * 10 + 1) return true
  if (!world.loaded(o)) return false
  if (lit(o)) { glowed.add(k); return false }
  return glowed.has(k)
}
const inOvens = () => { const out: Count = {}; for (const o of cooking()) add(out, o.id, o.count); return out }

async function ovens(blocks = OVENS) {
  const out: (Pos & { block: string })[] = []
  for (const a of areas('storage')) if (loaded(a)) await scan(a, (s, x, y, z) => { if (allowed({ x, y, z }, 'storage')) out.push({ x, y, z, block: s.split('[')[0] }) }, (s) => blocks.includes(s.split('[')[0]))
  return out.filter((o) => !lost.has(key(o)))
}

/** When each furnace was looked into, in this run, and those that burned since. */
const lookedInto = new Map<string, number>(), burned = new Set<string>()
/** Furnaces that others filled, or the player by hand, and that may have something ready: ones that went out, or not seen for some minutes. */
export async function unattended(minutes: number) {
  const mine = new Set(cooking().map(key))
  return (await ovens(['furnace', 'blast_furnace', 'smoker'])).filter((o) => {
    const k = key(o)
    if (mine.has(k)) return false
    if (lit(o)) { burned.add(k); return false }
    return burned.has(k) || ticks() - (lookedInto.get(k) ?? -Infinity) > minutes * 1200
  })
}
/** Takes out what is cooked, and leaves what is not. Returns how much it got. */
export async function relieve(from: Pos[]) {
  let got = 0
  await unreached(await visit(from, async (o) => {
    lookedInto.set(key(o), ticks())
    burned.delete(key(o))
    if (container.state()!.items.some((i) => i.slot === 2)) got += await container.take(2)
  }))
  return got
}

/** Takes out what is ready. */
async function empty(from: Oven[]) {
  const failed = await visit(from, async (o) => {
    const at = container.state()!.items
    const ready = at.find((i) => i.slot === 2 && i.id === o.id)?.count ?? 0, raw = at.find((i) => i.slot === 0)?.count ?? 0
    const n = ready ? await container.take(o.id, ready) : 0
    if (raw || n < ready) memory.set(oven(o), { ...o, count: raw + ready - n, since: now() })
    else memory.set(oven(o))
  })
  for (const o of failed) if (world.loaded(o) && !world.is(o, 'furnace')) memory.set(oven(o))
  await unreached(failed)
}

const burns = (id: string) => FUELS[id] ?? (id.endsWith('_planks') ? 1.5 : 0)

/** Fills free furnaces with what a step cooks, as far as it is there. Returns how many things cook now. */
async function cook(step: Step, there: Count, free: Pos[], all: number, have: Count) {
  const fuel = Object.keys(step.uses).filter(burns).sort((a, b) => burns(b) - burns(a)).find((f) => there[f] > 0)
  // Something that is cooked and burnt, such as logs, can only be told apart by what it gives.
  const raw = Object.keys(step.uses).filter((id) => id !== fuel && !burns(id) && there[id] > 0)
  if (!fuel || !raw.length) return 0
  const id = raw[0], each = burns(fuel)
  // As many as a fuel cooks to the end: two planks do three.
  const unit = each === 1.5 ? 3 : each > 16 ? 8 : each
  // Not all of it into the one that happens to be free: the others are soon.
  const most = Math.min(Math.floor(64 / unit), Math.ceil(step.uses[id] / unit / all)) * unit
  let n = Math.min(step.uses[id], there[id], free.length * most, Math.max(1, inventory.free() - 2) * stackOf(id), Math.floor(there[fuel] * each))
  if (n <= 0) return 0
  // The same for each furnace, so that all are done together; what is over goes to the one with the least.
  const units = Math.floor(n / unit), used = Math.min(free.length, Math.ceil(n / unit)), parts: number[] = []
  for (let i = 0; i < used; i++) parts.push((Math.floor(units / used) + (i < units % used ? 1 : 0)) * unit)
  parts[used - 1] += n - units * unit
  let fuels = 0
  parts.splice(0, parts.length, ...parts.filter((part) => {
    const f = Math.ceil(part / each)
    if (fuels + f > there[fuel]) return false
    fuels += f
    return part > 0
  }))
  n = parts.reduce((a, b) => a + b, 0)
  await take({ [id]: n - (have[id] ?? 0), [fuel]: fuels - (have[fuel] ?? 0) })
  let cooks = 0
  const failed = await visit(free, async (o) => {
    if (!parts.length || container.state()!.items.some((i) => i.slot !== 1 || i.id !== fuel)) return
    // As many as `put` by name takes, so that no fuel goes in for what stays behind.
    const part = Math.min(parts.shift()!, inventory.count(id, { plain: true }))
    if (part <= 0) return
    const fire = await container.put(fuel, Math.ceil(part / each), { slot: 1 })
    if (!fire) return
    const mine = { x: o.x, y: o.y, z: o.z, block: 'furnace', id: step.id, count: part, since: now() }
    memory.set(oven(o), mine)
    const k = await container.put(id, part, { slot: 0 })
    if (k !== part) memory.set(oven(o), k ? { ...mine, count: k } : undefined)
    cooks += k
  })
  await unreached(failed)
  return cooks
}

// ---------- crafting ----------

/** Goes to a crafting table in a storage area, or puts one down there for a while. Returns how to clean up. */
async function workbench() {
  const [me, tables] = [player.state().at, [] as Pos[]]
  for (const a of areas('storage')) if (loaded(a)) await scan(a, (_, x, y, z) => { if (allowed({ x, y, z }, 'storage')) tables.push({ x, y, z }) }, (s) => s === 'crafting_table')
  const near = tables.filter((t) => !lost.has(key(t)))
  if (near.length) {
    try {
      await walk(near, { touch: true })
      return async () => {}
    } catch (error) {
      if (!LOST.includes(error.name)) throw error
      await unreached(near)
    }
  }
  if (!inventory.count('crafting_table')) await inventory.craft('crafting_table', 1)
  if (!(await putUp('crafting_table', 1))) throw fail('NoTable', 'there is no place for a crafting table in the storage areas')
  return () => takeDown('crafting_table')
}

/** Blocks that stand in a storage area only for a while. They are noted before they are put down, and until they are back. */
type Helper = Pos & { block: string }
const helperKey = () => `helpers ${player.state().dimension}`
const helpers = (): Helper[] => memory.get(helperKey(), []).filter((h: Helper) => h.block)
const keep = (all: Helper[]) => memory.set(helperKey(), all.length ? all : undefined)
const standing = (block?: string) => helpers().filter((h) => (!block || h.block === block) && world.is(h, h.block))

/** Free places on the floor of the storage areas where something is in nobody's way: at a wall, and away from doors and chests. */
async function spots() {
  const { at: me } = player.state(), out: (Pos & { cost: number })[] = []
  for (const a of areas('storage')) {
    if (!loaded(a)) continue
    const r = region({ x: a.from.x - 1, y: Math.max(a.from.y, me.y - 4) - 1, z: a.from.z - 1 }, { x: a.to.x + 1, y: Math.min(a.to.y, me.y + 4) + 2, z: a.to.z + 1 })
    const air = r.palette.map((s) => /^(cave_)?air$/.test(s)), solid = r.palette.map((s) => !/^(cave_|void_)?air$|water|lava|torch|carpet|button|sign|rail|_door|gate|grass$|flower|chest|barrel|furnace|table|hopper|slab|stairs|farmland|path/.test(s))
    const used = r.palette.map((s) => /chest|barrel|furnace|smoker|table|_door|gate|ladder|lever|button|hopper|anvil|_bed|shulker/.test(s))
    const { x: sx, z: sz } = r.size, up = sx * sz, d = r.data
    for (let y = 1; y < r.size.y - 2; y++) for (let z = 1; z < sz - 1; z++) for (let x = 1; x < sx - 1; x++) {
      const i = (y * sz + z) * sx + x
      if (!air[d[i]] || !air[d[i + up]] || !solid[d[i - up]]) continue
      const sides = [i + 1, i - 1, i + sx, i - sx], open = sides.filter((s) => air[d[s]] && air[d[s + up]]).length
      if (open < 1 || [...sides, ...sides.map((s) => s + up), i + 2 * up].some((s) => used[d[s]])) continue
      const at = { x: r.min.x + x, y: r.min.y + y, z: r.min.z + z }
      if (!inside(a, at) || !allowed(at, 'storage') || key(at) === key(me)) continue
      out.push({ ...at, cost: distance(at, me) + (open === 4 ? 6 : 0) })
    }
    await tick()
  }
  return out.sort((a, b) => a.cost - b.cost)
}

/** Puts blocks down in a storage area for a while. Returns how many. */
async function putUp(block: string, count: number) {
  const out: Pos[] = helpers()
  const before = out.length
  let failures = 0
  for (const { x, y, z } of await spots()) {
    if (out.length - before >= count || failures > 4 || !inventory.count(block)) break
    // One place stays free between two rows, so that nobody is shut in.
    if (out.some((o) => o.y === y && Math.abs(o.x - x) + Math.abs(o.z - z) === 2 && o.x !== x && o.z !== z)) continue
    const at = { x, y, z, block }
    try {
      await player.goTo([{ x, y, z, state: block }], { build: true, seconds: 30 })
      keep([...helpers(), at])
      await player.place(at, block)
      out.push(at)
    } catch (error) {
      if (!LOST.includes(error.name)) throw error
      failures++
    }
  }
  return out.length - before
}

/** Takes them away again, all or those of one kind. */
async function takeDown(block?: string) {
  for (const h of helpers()) {
    if (block && h.block !== block) continue
    if (world.is(h, h.block)) {
      await player.goTo(h, { touch: true })
      await player.mine(h, { drop: true })
      await tick(3)
      await world.settled(1200)
    }
    // With what was still in it.
    const mine = (e: Entity) => e.item!.id === h.block || burns(e.item!.id) > 0
    if (world.entities({ type: 'item', range: 32 }).some((e) => mine(e) && distance(e, h) < 5)) {
      await player.goTo(h, { within: 2 })
      await pickUp([h.block, ...Object.keys(FUELS), '*_planks'], 6)
    }
    keep(helpers().filter((o) => key(o) !== key(h)))
  }
}

// ---------- getting things ----------

/** `furnaces` is how many more may be put up while there is much to smelt. */
export interface Ways { craft?: boolean; smelt?: boolean; gather?: boolean; furnaces?: number }
const VALUABLE = /shulker_box$|bundle$|^(elytra|totem_of_undying|nether_star|dragon_egg|heavy_core|beacon|enchanted_)/
const recipes = new Map<string, Recipe[]>()
/** Ways that did not work in this run. */
const spent = new Set<string>()
/** How often crafting something failed since it last worked. */
const refused = new Map<string, number>()
/** Tries again what did not work before: for a job that goes on for hours, in which much changes. */
export function afresh() { spent.clear(); refused.clear(); lost.clear() }
/** What each thing becomes in a furnace. */
let cooks: Map<string, string> | null = null
function cooked(id: string) {
  if (!cooks) { cooks = new Map(); for (const r of inventory.recipes('*')) if (r.at === 'furnace') for (const raw of r.ingredients[0].any) if (!cooks.has(raw)) cooks.set(raw, r.id) }
  return cooks.get(id)
}

function sources(ways: Ways): Sources {
  return {
    recipes(id) {
      let all = recipes.get(id)
      if (!all) recipes.set(id, all = inventory.recipes(id).filter((r) => !r.at || r.at === 'crafting_table' || r.at === 'furnace'))
      return all.filter((r) => (r.at === 'furnace' ? ways.smelt : ways.craft && !spent.has(`crafting ${id}`)))
    },
    gather(id) {
      const from = ways.gather && !spent.has(`gather ${id}`) ? digs(id) : null
      if (!from) return null
      const n = from.blocks.reduce((sum, b) => sum + (ground[b.split('[')[0]] ?? 0), 0)
      return n ? { most: Math.floor(n * (from.gives ?? 1)), work: 3 } : null
    },
    natural: (id) => !!digs(id),
    usable: (id) => !VALUABLE.test(id) && (stackOf(id) > 1 || /^(water|milk|lava)_bucket$/.test(id)),
  }
}

export const minus = (a: Count, b: Count) => { const out: Count = {}; for (const id in a) if (a[id] > (b[id] ?? 0)) out[id] = a[id] - (b[id] ?? 0); return out }

/** Gets things until there are as many as needed, in the storage area `into`, or in any. What is carried counts. */
export class Getter {
  private job: Job
  private needs: () => Count
  private into: string
  private ways: Required<Ways>
  private away?: () => Promise<unknown>
  private spare: boolean
  /**
   * `away` puts away what the job carries, when that is not simply where there is room. `own: false` is for what has to be
   * in chests: what the player has on them does not count then.
   */
  constructor(job: Job, needs: () => Count, options: Ways & { into?: string; away?: () => Promise<unknown>; own?: boolean } = {}) {
    this.job = job
    this.needs = needs
    this.away = options.away
    this.spare = options.own ?? true
    this.into = options.into ?? ''
    this.ways = { craft: options.craft ?? true, smelt: options.smelt ?? true, gather: options.gather ?? true, furnaces: options.furnaces ?? 0 }
  }

  /** Looks around, and says what there is to do. */
  async look(minutes = 30): Promise<Plan> {
    for (let deaths = 0; ; deaths++) {
      try {
        await this.job.revive()
        return await this.around(minutes)
      } catch (error) {
        if (!this.job.dead() || deaths > 3) throw error
      }
    }
  }
  private async around(minutes: number) {
    this.job.show('looking around')
    if (!areas('storage').length) throw fail('NoArea', 'mark a storage area first, with the script Areas')
    await survey(minutes, (text) => this.job.show(text))
    if (this.into && !areas('storage', this.into).length) throw fail('NoArea', `there is no storage area "${this.into}"`)
    if (this.ways.gather) await surveyGround()
    return this.plan()
  }

  /** What is carried and may be used: of what the player had only what is needed itself, and that not to make other things. */
  private held() {
    const goods = this.job.goods(), needs = this.needs(), own = this.job.own(), out = { ...goods }
    if (this.spare) for (const id in own) if (needs[id]) add(out, id, Math.min(own[id], needs[id]))
    return out
  }
  have = () => plus(stock(), this.held(), inOvens())
  /** How to get what is needed, or something else that is asked about. */
  plan = (needs = this.needs()): Promise<Plan> => plan(needs, this.have(), sources(this.ways), () => tick())

  private progress(needs: Count) {
    const have = this.have()
    let all = 0, there = 0
    for (const id in needs) { all += needs[id]; there += Math.min(needs[id], have[id] ?? 0) }
    return all ? there / all : 1
  }
  private say = (text: string) => this.job.show(text, this.progress(this.needs()))

  /** Puts away what the job has got; what the player had stays with them. */
  private async store() {
    if (this.away) { this.say('putting things away'); await this.away(); return }
    const goods = this.job.goods(), needs = this.needs()
    const wanted: Count = {}, other: Count = {}
    for (const id in goods) (needs[id] ? wanted : other)[id] = goods[id]
    this.say('putting things away')
    const full = total(wanted) ? await put(wanted, this.into) : {}
    // Where it should go is full: anywhere is better than carrying it.
    const left = plus(total(full) && this.into ? await put(full) : full, total(other) ? await put(other) : {})
    if (total(left)) throw fail('NoRoom', `the chests have no room for ${list(left)}`)
  }

  /** Crafts what can be crafted from what is there, a load of it. False when that is nothing. */
  private async craft(p: Plan, needs: Count) {
    if (!this.ways.craft) return false
    const have = plus(stock(), this.held()), stack = stackOf
    const lacking = minus(minus(needs, have), inOvens())
    // What is cooked may have to be crafted first, and what it is cooked with.
    const cooked = plus(...p.steps.filter((s) => s.do === 'smelt').map((s) => s.uses)), over = minus(have, needs)
    for (const id in cooked) if (p.steps.some((s) => s.do === 'craft' && s.id === id)) add(lacking, id, Math.max(0, cooked[id] - (over[id] ?? 0)))
    if (!total(lacking)) return false
    const spare = minus(have, needs), from = sources({ craft: true })
    const free = inventory.free() + slots(minus(this.job.goods(), {}), stack) - 1
    let part: Plan | null = null
    const now_: Count = {}
    for (const id of Object.keys(lacking)) {
      for (let n = lacking[id]; n > 0;) {
        const next = await plan({ ...now_, [id]: n }, spare, from, () => tick())
        n -= next.short[id] ?? 0
        if (n <= 0) break
        const size = Math.max(slots(next.take, stack), slots({ ...now_, [id]: n }, stack) + 1)
        if (size > free) { n = Math.floor(n * Math.min(0.8, free / size)); continue }
        now_[id] = n
        part = next
        break
      }
    }
    if (!part?.steps.length) return false
    const tables = part.steps.some((s) => s.table)
    this.say(`crafting ${list(now_, 2)}`)
    await take(minus(part.take, this.job.goods()))
    await tick(3)
    const clean = tables ? await workbench() : null
    for (const s of part.steps) {
      try {
        await inventory.craft(s.id, s.count)
        refused.delete(s.id)
      } catch (error) {
        if (!LOST.includes(error.name)) throw error
        this.job.warn(`${words(s.id)} could not be crafted: ${error.message}`)
        // A server that lags comes round again, so an item is given up only when it fails time after time.
        const times = (refused.get(s.id) ?? 0) + 1
        refused.set(s.id, times)
        if (error.name === 'NoRecipe' || times > 3) spent.add(`crafting ${s.id}`)
        else await tick(40)
        break
      }
    }
    await clean?.()
    return true
  }

  private async smelt(p: Plan, needs: Count) {
    const steps = p.steps.filter((s) => s.do === 'smelt')
    if (!steps.length) return false
    const busy = new Set(cooking().map(key)), there = minus(plus(stock(), this.held()), needs)
    let all = await ovens()
    const more = Math.min(this.ways.furnaces - standing('furnace').length, Math.floor(steps.reduce((n, s) => n + s.count, 0) / 16) - all.length)
    if (more > 0 && (await this.furnaces(more, there))) all = await ovens()
    const free = all.filter((o) => !busy.has(key(o)))
    if (!free.length) return false
    for (const s of steps) {
      this.say(`smelting ${words(s.id)}`)
      if (await cook(s, there, free, all.length, this.job.goods())) return true
    }
    return false
  }

  /** Makes more furnaces and puts them up, when there is the stone for it. */
  private async furnaces(count: number, there: Count) {
    const p = await plan({ furnace: count }, there, sources({ craft: true })), n = count - (p.short.furnace ?? 0)
    if (n <= 0) return false
    this.say(`putting up ${n} more furnaces`)
    await take(minus(p.take, this.job.goods()))
    if (p.steps.length) {
      const clean = await workbench()
      await tick(3)
      for (const s of p.steps) await inventory.craft(s.id, s.count)
      await clean()
    }
    const up = await putUp('furnace', n)
    if (up < n) this.ways.furnaces = standing('furnace').length
    return up > 0
  }

  /** The tools that are needed for so many blocks, out of the chests or made. False when there is none at all. */
  private async tool(least: string, blocks = 1, gathers = '') {
    const good = better(least), needs = this.needs()
    // Some of what it gets anyway may go into the tool.
    delete needs[gathers]
    if (lasts(good) >= blocks) return true
    const there = stock()
    const best = ['iron', 'stone', 'diamond', 'copper', 'wooden', 'netherite'].map((t) => `${t}_${least.split('_')[1]}`).find((t) => good.includes(t) && there[t])
    if (best && total(await take({ [best]: 1 })) && lasts(good) >= blocks) return true
    const order = blocks >= 100 ? ['iron', 'stone', 'wooden'] : ['stone', 'iron', 'wooden']
    for (const id of order.map((t) => `${t}_${least.split('_')[1]}`).filter((t) => good.includes(t))) {
      const n = Math.min(id.startsWith('wooden') ? 1 : 4, Math.ceil((blocks - lasts(good)) / Math.max(1, (inventory.about(id).durability ?? 60) - 2)))
      const have = (this.have()[id] ?? 0) + n, before = lasts(good)
      if (await this.craft({ take: {}, steps: [], missing: {}, short: {} }, { ...needs, [id]: have }) && lasts(good) > before) return true
    }
    return lasts(good) > 0
  }

  private async gather(p: Plan) {
    const all = p.steps.filter((s) => s.do === 'gather')
    for (const s of all) {
      const way = digs(s.id)!
      if (way.tool && !(await this.tool(way.tool, s.count, s.id))) {
        this.job.warn(`${words(s.id)} needs a ${words(way.tool)}, and there is none and nothing to make one of`)
        spent.add(`gather ${s.id}`)
        return true
      }
      // Worth it for more than a few, but it also goes without.
      if (s.count >= 20 && EARTH.includes(s.id)) await this.tool('wooden_shovel', s.count)
      if (s.count >= 12 && /_(log|stem)$/.test(s.id)) await this.tool('wooden_axe', s.count)
      const count = Math.min(s.count, (inventory.free() - 2) * stackOf(s.id))
      if (count <= 0) return false
      const got = await dig(s.id, count, (n) => this.say(`gathering ${n} of ${s.count} ${words(s.id)}`))
      if (got < count && inventory.free() > 1 && (!got || !way.tool || lasts(better(way.tool)))) {
        spent.add(`gather ${s.id}`)
        this.job.warn(`found only ${got} of ${count} ${words(s.id)} that could be got at`)
      }
      return true
    }
    return false
  }

  /** Brings a load of what lies in other chests to where it should be. */
  private async bring(needs: Count) {
    if (!this.into) return false
    const there = stock(this.into), rest = minus(needs, plus(there, this.held())), elsewhere: Count = {}
    for (const c of reachable()) if (!within(this.into)(c)) for (const id in c.items) if (rest[id]) add(elsewhere, id, c.items[id])
    const some: Count = {}
    for (const id in elsewhere) some[id] = Math.min(rest[id], elsewhere[id])
    const part = load(some, inventory.free() - 1, stackOf)
    if (!total(part)) return false
    this.say(`bringing ${list(part, 2)}`)
    const before = reachable().filter(within(this.into))
    const away = reachable().filter((c) => !before.includes(c))
    const { stops: way } = stops(part, away, player.pos())
    let got = 0
    await noted(way.map((s) => s.box as Chest), async (c) => {
      for (const id in part) if (part[id] > 0 && c.items[id]) { const k = await container.take(id, part[id]); part[id] -= k; got += k }
    })
    return got > 0
  }

  private empty(ready: Oven[]) {
    this.say('emptying the furnaces')
    return empty(ready)
  }

  /**
   * Cooks things that nobody needs raw, when a furnace is free: eight at a time, which is what a piece of coal does.
   * 'fuel' when there is nothing to burn.
   */
  async cookUp(wanted: (id: string) => boolean): Promise<'went' | 'nothing' | 'fuel'> {
    const there = minus(plus(stock(), this.held()), this.needs())
    const raw = Object.keys(there).filter((id) => there[id] >= 8 && wanted(id) && cooked(id)).sort((a, b) => there[b] - there[a])
    if (!raw.length) return 'nothing'
    const busy = new Set(cooking().map(key)), all = await ovens()
    // One that others use is left alone for a while.
    const free = all.filter((o) => !busy.has(key(o)) && !lit(o) && !(ticks() < (taken.get(key(o)) ?? 0)))
    if (!free.length) return 'nothing'
    const fuel = ['coal', 'charcoal', 'dried_kelp_block', 'blaze_rod'].find((f) => there[f] > 0)
    if (!fuel) return 'fuel'
    for (const id of raw) {
      const count = Math.floor(there[id] / 8) * 8
      this.say(`filling the furnaces with ${words(id)}`)
      if (await cook({ do: 'smelt', id: cooked(id)!, count, uses: { [id]: count, [fuel]: Math.ceil(count / FUELS[fuel]) }, table: false }, there, free, all.length, this.job.goods())) return 'went'
    }
    for (const o of free) taken.set(key(o), ticks() + 6000)
    return 'nothing'
  }

  /**
   * Does the next thing that brings it nearer, a trip at most. 'waits' when only the furnaces are at work, and 'done' when
   * nothing more can be done; the plan then says what is missing.
   */
  async step(): Promise<{ did: 'trip' | 'waits' | 'done'; plan: Plan }> {
    const needs = this.needs(), p = await this.plan(), ready = cooking().filter(done), trip = { did: 'trip' as const, plan: p }
    const goods = this.job.goods(), full = inventory.free() < 8 && total(goods) > 0
    if (full) await this.store()
    else if (ready.length && (ready.length === cooking().length || ready.length > 3)) await this.empty(ready)
    else if (await this.craft(p, needs) || await this.smelt(p, needs) || await this.gather(p) || await this.bring(needs)) return trip
    else if (ready.length) await this.empty(ready)
    else if (cooking().length) return { did: 'waits', plan: p }
    else if (helpers().length) {
      if (standing('furnace').length && !(await this.tool('wooden_pickaxe'))) {
        this.job.warn('the extra furnaces stay, as there is nothing to make a pickaxe of')
        keep(helpers().filter((h) => h.block !== 'furnace'))
      }
      this.say('taking the furnaces down again')
      await takeDown()
    } else if (total(goods)) await this.store()
    else return { did: 'done', plan: p }
    return trip
  }

  /** Gets it all. Returns what is still missing. */
  async run(): Promise<Plan> {
    for (let failures = 0, deaths = 0; ;) {
      try {
        if (await this.job.revive() && ++deaths > 3) throw fail('Died', 'died again and again; make it safer there first')
        const { did, plan } = await this.step()
        if (did === 'done') return plan
        if (did === 'waits') {
          const [next_] = cooking().sort((a, b) => a.since + a.count * 10 - b.since - b.count * 10)
          this.say(`waiting for ${words(next_.id)} to be done`)
          await until(() => done(next_), 200)
          await tick()
        }
        failures = 0
      } catch (error) {
        if (this.job.dead()) continue
        if (!LOST.includes(error.name) || ++failures > 4) throw error
        this.job.warn(`${error.name}: ${error.message}`)
        container.close()
        await tick(20)
      }
    }
  }
}
/** Furnaces that were found in use, and until when they are left alone. */
const taken = new Map<string, number>()
/** Whether something this job cooks is ready. */
export const anyReady = () => cooking().some(done)

// ---------- jobs ----------

export interface JobRecord { script: string; args: Record<string, any>; state: 'running' | 'done' | 'failed'; note: string; progress: number; began: number; changed: number; 
  /** What of the things carried is the player's; all that comes on top is the job's. */
  own: Count
  /** Armor and what is in the other hand. */
  worn: { slot: number; kind: string; count: number }[]
  /** Where the character died, until it has been back there. */
  died?: Pos & { dimension: string }
  /** It waits with empty hands, so all that is carried is the player's. */
  rests?: boolean
}

/** The job of this script, if it has one. */
let working: Job | null = null
/** A job that goes on where it was when it is started again with the same options. */
export class Job {
  readonly script: string
  private record: JobRecord
  private saved = 0
  /** What of the player's is gone for now: the most that was seen of it, and since when. */
  private short: Record<string, { most: number; since: number }> = {}
  /** Whether it goes on with one that was stopped, with the same options. */
  readonly resumed: boolean

  constructor(script: string) {
    this.script = script
    working = this
    const before = memory.get(`job ${script}`) as JobRecord | undefined
    const same = before && before.state === 'running' && JSON.stringify(before.args) === JSON.stringify(args)
    // Stopped or failed a moment ago, it still knows what is whose. Later on, all that is carried is the player's.
    const { own, worn, died } = before && before.state !== 'done' && !before.rests && now() - before.changed < 1800 ? before : { own: carried(), worn: this.wears(), died: undefined }
    this.resumed = !!same
    this.record = { script, args, state: 'running', note: '', progress: 0, began: same ? before.began : now(), changed: now(), own, worn, died }
    on('death', (at) => {
      this.record.died = { ...at, dimension: player.state().dimension }
      if (this.saved) this.save()
    })
    every(10, () => this.watch(carried()))
  }

  /**
   * What the player ate, or the job used up of theirs, is no longer theirs once it has stayed gone for 2 s with no menu
   * open. A reading can lag behind for a moment, and what is once taken off theirs is the job's to plant or store.
   */
  private watch(have: Count) {
    if (this.dead()) { this.short = {}; return }
    const { own } = this.record, menu = !!container.state()
    for (const id in own) {
      const now = have[id] ?? 0
      if (menu || now >= own[id]) { delete this.short[id]; continue }
      const short = this.short[id] ??= { most: now, since: ticks() }
      short.most = Math.max(short.most, now)
      if (ticks() - short.since < 40) continue
      own[id] = short.most
      delete this.short[id]
    }
  }

  /** What is carried beyond the player's own is theirs too now. Nothing is taken off theirs: see `watch`. */
  private claim() {
    const have = carried(), { own } = this.record
    for (const id in have) if (have[id] > (own[id] ?? 0)) own[id] = have[id]
  }

  private wears = () => inventory.worn().map((i) => ({ slot: i.slot, kind: kind(i), count: i.count }))

  private save() {
    this.goods()
    this.record.changed = now()
    memory.set(`job ${this.script}`, this.record)
    this.saved = ticks()
  }
  /** From here on it counts as begun: before, it is only a plan. */
  begin() { this.save() }

  show(text: string, progress = this.record.progress) {
    ui.status(text, progress)
    this.record.note = text
    this.record.progress = progress
    if (this.saved && ticks() - this.saved > 100) this.save()
  }
  private warned = new Set<string>()
  warn(text: string) {
    if (this.warned.has(text)) return
    this.warned.add(text)
    console.warn(text)
  }

  /** What the job has got and carries now. */
  goods() {
    const have = carried()
    this.watch(have)
    if (!this.dead()) this.record.worn = this.wears()
    return minus(have, this.record.own)
  }

  own = () => this.record.own
  /** All that is carried now is the player's. */
  leave() { if (!this.dead()) this.claim() }
  /** While it rests the player goes on, and what they pick up is theirs. */
  rests(yes: boolean) {
    this.claim()
    this.record.rests = yes
    this.save()
  }

  /** Whether it died and was not back there yet. */
  dead = () => !!this.record.died || player.state().dead

  /** After a death: comes back, and fetches its things. False when there was none. */
  async revive() {
    if (!this.dead()) return false
    const at = this.record.died ?? { ...player.pos(), dimension: player.state().dimension }
    this.record.died = at
    this.show('died; going back for the things')
    await tick(20)
    if (player.state().dead) player.respawn()
    await until(() => !player.state().dead, 200)
    await tick(20)
    try {
      if (player.state().dimension !== at.dimension) throw fail('NoPath', '')
      await player.goTo(at, { within: 3, seconds: 240 })
      // Some can't be picked up at once, and some lie where another was in the way.
      for (let i = 0; i < 3; i++) {
        await pickUp('*', 10)
        if (!world.entities({ type: 'item', range: 10 }).length) break
        await tick(15)
      }
    } catch (error) {
      if (!LOST.includes(error.name)) throw error
      this.warn(`could not get back to ${Math.round(at.x)} ${Math.round(at.y)} ${Math.round(at.z)}, where the things are`)
    }
    // What was worn goes on again; where that does not work it is still the player's.
    const { worn, own } = this.record
    for (const w of worn) {
      const there = inventory.items().find((i) => kind(i) === w.kind)
      if (!there) continue
      try { if (w.slot === 40) inventory.swap(there.slot, 40); else inventory.wear(there.slot) } catch { /* stays where it is */ }
      await tick(3)
      const n = Math.min(w.count, minus(carried(), own)[w.kind] ?? 0)
      if (n) add(own, w.kind, n)
    }
    delete this.record.died
    if (this.saved) this.save()
    return true
  }

  end(state: 'done' | 'failed', note: string) {
    this.record.state = state
    this.show(note, state === 'done' ? 1 : this.record.progress)
    this.save()
  }
}

/** Fights and eats for a job, unless the player runs it already. Returns how to stop it. */
export function guard() {
  const there = scripts.list().find((s) => s.name === 'guard'), runs = there?.state === 'running' || there?.state === 'waiting'
  // One that still runs from a job that was stopped is the job's, too.
  if (!there || runs && !memory.get('guard of a job')) return () => {}
  if (!runs) scripts.run('guard')
  memory.set('guard of a job', true)
  return () => { scripts.stop('guard'); memory.set('guard of a job') }
}

/** Says what a plan does, a line for each kind of step. */
export function describe(p: Plan) {
  const by = (d: Step['do']) => Object.fromEntries(p.steps.filter((s) => s.do === d).map((s) => [s.id, s.count]))
  const lines: string[] = []
  if (total(p.take)) lines.push(`From the chests: ${list(p.take)}`)
  for (const [d, text] of [['gather', 'Gather'], ['buy', 'Buy'], ['smelt', 'Smelt'], ['craft', 'Craft']] as const) if (total(by(d))) lines.push(`${text}: ${list(by(d))}`)
  if (total(p.missing)) lines.push(`Missing: ${list(p.missing, 12)}`)
  return lines
}
