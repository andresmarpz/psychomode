// @library
// Bigger steps made of the game's functions, for the scripts that come with the mod. What it exports may change with every
// version, and updates replace it while it is unchanged: for a script of your own, copy what you need.

export const FILLERS = ['dirt', 'cobblestone', 'cobbled_deepslate', 'netherrack', 'andesite', 'diorite', 'granite', 'tuff']

export const distance = (a: Pos, b: Pos) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** Goes to a block that has a menu and opens it. */
export async function open(at: Pos) {
  await player.goTo(at, { touch: true })
  await player.interact(at, { menu: true })
  return container.state()!
}

// ---------- areas ----------

export type Use = 'storage' | 'gather' | 'farm' | 'build' | 'trade' | 'keep out'
/** A place the player has marked with the script Areas, for a use. */
export interface Area { name: string; use: Use; dimension: string; from: Pos; to: Pos }

export const inside = (a: { from: Pos; to: Pos }, p: Pos) => p.x >= a.from.x && p.x <= a.to.x && p.y >= a.from.y && p.y <= a.to.y && p.z >= a.from.z && p.z <= a.to.z
let known: Area[] = [], knownAt = -100
/** The areas of this dimension, or those for a use. */
export function areas(use?: Use, name?: string) {
  if (ticks() - knownAt > 10) {
    const { dimension } = player.state()
    known = memory.get('areas', []).filter((a: Area) => a.dimension === dimension)
    knownAt = ticks()
  }
  return known.filter((a) => (!use || a.use === use) && (!name || a.name.toLowerCase() === name.toLowerCase()))
}
export const keepOut = () => { const out = areas('keep out'); return (p: Pos) => out.some((a) => inside(a, p)) }
/** Whether a place is in an area for this use, and in none to keep out of. */
export const allowed = (p: Pos, use: Exclude<Use, 'keep out'>) => places.allows(p, use)

/**
 * What stands only where somebody has built. Torches are left out, as caves are full of them, and so is mossy
 * cobblestone, which lies about in forests.
 */
const MADE = new RegExp('^(' + [
  '.*_(planks|stairs|slab|wall|fence|fence_gate|door|trapdoor|button|pressure_plate|sign|bed|wool|carpet|concrete|banner|shulker_box|glass|glass_pane|candle|chest|rail|bars|chain|lantern|shelf|bricks|tiles|anvil|cauldron|glazed_terracotta)',
  '(cut|chiseled|polished|stripped|waxed|potted|smooth_(stone|sandstone|red_sandstone|quartz))(_.*)?', '(iron|gold|diamond|emerald|lapis|redstone|netherite|coal|copper|quartz)_block',
  'cobblestone|bricks|glass|chest|barrel|ladder|lantern|rail|farmland|dirt_path|hay_block|bookshelf|crafting_table|furnace|smoker|blast_furnace|smithing_table|cartography_table|fletching_table|stonecutter|grindstone|loom|lectern|composter|cauldron|anvil|hopper|dropper|dispenser|crafter|observer|piston|sticky_piston|lever|redstone_wire|repeater|comparator|redstone_lamp|enchanting_table|brewing_stand|beacon|bell|beehive|campfire|scaffolding|flower_pot|jukebox|note_block|target|armor_stand|end_rod|sea_lantern',
].join('|') + ')$')
const made = (state: string) => { const [id, properties] = state.split('['); return MADE.test(id) || id.endsWith('_leaves') && !!properties?.includes('persistent=true') }
const states = new Map<string, boolean>()
/** Whether something that was built is this near a block, or is the block itself. What is made of plain earth and stone only is not told apart. */
export function looksBuilt(at: Pos, near = 4) {
  return region({ x: at.x - near, y: at.y - near, z: at.z - near }, { x: at.x + near, y: at.y + near, z: at.z + near }).palette.some((s) => {
    let is = states.get(s)
    if (is === undefined) states.set(s, is = made(s))
    return is
  })
}

/** What digging its way may go through: what lies in the ground, and leaves that grew. */
const GROUND = ['dirt', 'grass_block', 'coarse_dirt', 'rooted_dirt', 'podzol', 'mycelium', 'mud', 'clay', 'sand', 'red_sand', 'gravel', 'stone', 'granite', 'diorite', 'andesite', 'tuff', 'calcite', 'deepslate', 'dripstone_block', 'sandstone', 'red_sandstone',
  'terracotta', 'netherrack', 'basalt', 'smooth_basalt', 'blackstone', 'soul_sand', 'soul_soil', 'end_stone', 'snow', 'snow_block', 'moss_block', '*_ore', '*_leaves[persistent=false]']

// ---------- blocks ----------

const heights = new Map<number, { y: number; at: number }>()
/**
 * Whether a dropped item lies still, to be asked again each tick. It is slow at the top of its hop too, and there is no
 * way to a place in the air: so it has to have something under it, or to be as high as a tick ago.
 */
export function landed(e: Entity) {
  const before = heights.get(e.id), now = ticks()
  if (before?.at !== now) heights.set(e.id, { y: e.y, at: now })
  return Math.abs(e.motion.y) < 0.1 && (!world.is({ x: Math.floor(e.x), y: Math.floor(e.y - 0.3), z: Math.floor(e.z) }, ['air', 'cave_air']) || !!before && before.at < now && before.y === e.y)
}

/**
 * Waits for what comes from the server, such as what a block drops, and gives it as `look` does: for some ticks, and as long
 * as the server has not answered, but for under water. Null when there is nothing.
 */
export async function arrived<T>(look: () => T, wait = 0): Promise<T | null> {
  const found = await until(look, wait)
  if (found) return found as T
  // Under water a server breaks many blocks later than the game here shows it, and the air runs out meanwhile.
  if (under()) return null
  await world.settled(1200)
  return look() || null
}

/**
 * Walks over what lies on the ground nearby. What was mined just now takes a moment to appear, longer when the server is late. `given` has the drops it
 * leaves alone, as it has been after them: keep it from one call to the next to try each only once.
 */
export async function pickUp(items: Names = '*', range = 8, given = new Set<number>()) {
  const wanted = (e: Entity) => matches(items, e.item!.id)
  const around = () => world.entities({ type: 'item', range }).filter((e) => !given.has(e.id) && wanted(e))
  // What leaves the ground can be in the inventory only a tick later. It may also have been taken by somebody else.
  const counted = (before: number) => until(() => inventory.count(items) > before, 3)
  for (let wait = 8; inventory.free() > 0 && await arrived(() => around().length, wait); wait = 0) {
    const before = inventory.count(items)
    // One that still falls is left until it lies.
    const drop = await until(() => { const all = around(); return !all.length || all.filter(landed)[0] }, 40)
    if (!drop) return
    if (drop === true) {
      await counted(before)
      continue
    }
    given.add(drop.id)
    try {
      // It may have rolled on while it was too new to be picked up: then right onto it.
      for (const within of [1, 0]) {
        await player.goTo(drop, { within, seconds: 18 })
        if (!(await until(() => !world.entity(drop), 12))) continue
        await counted(before)
        break
      }
    } catch { /* out of reach: leave it */ }
  }
}

/**
 * Lets an agent change the options of a script while it runs, with its tool `send` and the type `retarget`. What the
 * character does then is broken off and fails with "Replaced": ask `changed()` before you take that for an error.
 * `take()` gives what is new since the last time; `options` has it already.
 */
export function orders(options: Record<string, any>) {
  let fresh: Record<string, any> | null = null
  on('retarget', (to) => {
    Object.assign(options, to)
    fresh = { ...fresh, ...to }
    // A newer action takes the place of the older ones. This one has nothing to do; as it may dig, it takes the hands too,
    // and bedrock is what nobody can dig.
    player.goTo(player.pos(), { within: 2, dig: 'bedrock' }).catch(() => {})
  })
  return {
    changed: () => fresh !== null,
    take() {
      const to = fresh ?? {}
      fresh = null
      return to
    },
  }
}

/** What blocks give that is called otherwise than the block. */
const GIVES: Record<string, string> = {
  stone: 'cobblestone', deepslate: 'cobbled_deepslate', grass_block: 'dirt', podzol: 'dirt', mycelium: 'dirt', dirt_path: 'dirt', farmland: 'dirt', clay: 'clay_ball', glowstone: 'glowstone_dust', melon: 'melon_slice', snow: 'snowball', snow_block: 'snowball',
  coal_ore: 'coal', iron_ore: 'raw_iron', copper_ore: 'raw_copper', gold_ore: 'raw_gold', redstone_ore: 'redstone', lapis_ore: 'lapis_lazuli', diamond_ore: 'diamond', emerald_ore: 'emerald', nether_quartz_ore: 'quartz', nether_gold_ore: 'gold_nugget',
  carrots: 'carrot', potatoes: 'potato', beetroots: 'beetroot', cocoa: 'cocoa_beans', sweet_berry_bush: 'sweet_berries', cobweb: 'string', bookshelf: 'book',
}
/** The items that blocks give, with or without silk touch; not what they give only now and then, as gravel does flint. */
export function gives(blocks: Names): string[] {
  const names = [blocks].flat().map((b) => b.split('[')[0]), out = new Set(names)
  for (const b in GIVES) if (matches(names, b) || matches(names, `deepslate_${b}`)) out.add(GIVES[b])
  return [...out]
}

const WET = ['water', 'seagrass', 'tall_seagrass', 'kelp', 'kelp_plant', 'bubble_column']
/** Whether the head is under water. */
const under = () => { const p = player.pos(); return world.is({ x: Math.floor(p.x), y: Math.floor(p.y + 1.62), z: Math.floor(p.z) }, WET) }
/** Swims up when the head is under water, and takes a breath. Gives false when there is no way up. */
export async function breathe() {
  // Under a ceiling and in a waterfall holding jump gets nowhere.
  for (let i = 0, top = player.pos().y, still = 0; still < 8 && i < 100 && under(); i++) {
    await player.press('jump', 5)
    const { y } = player.pos()
    still = y > top + 0.1 ? 0 : still + 1
    top = Math.max(top, y)
  }
  for (let i = 0; i < 20 && !under() && player.state().inWater && player.state().air < 280; i++) await player.press('jump', 5)
  return !under()
}

/** Why gathering ended with fewer than asked for. */
export type Short = 'nothing found' | 'no way there' | 'looks built' | 'inventory full'

/**
 * Mines blocks nearby until so many of the item they give are in the inventory, or `stop` gives true. Returns how many
 * there are.
 * gather('*_log', 16)   gather('stone', 64)   gather('gravel', 8, { item: 'flint' })
 *
 * `onShort` hears why, when it ends with fewer and was not stopped. `onSnag` hears of each thing that went wrong: a
 * block that was left and why, from where, or a drop that was not picked up.
 *
 * What lies open under the sky comes first, then what a cave leaves open, and buried blocks only with `dig`. What can be
 * got at only under water comes last, with a breath in between.
 *
 * In areas for gathering it takes all, in others nothing. Elsewhere it leaves what looks built, unless `builds` is true
 * or a function that says so; that one is asked once, when there is nothing else, with how many blocks it is about.
 */
export async function gather(blocks: Names, count: number, options: { item?: Names; range?: number; dig?: boolean; builds?: boolean | ((blocks: number) => unknown); onProgress?: (have: number, doing?: string) => void; onShort?: (why: Short) => void; onSnag?: (what: string) => void; stop?: () => boolean } = {}) {
  const item = options.item ?? gives(blocks)
  const snag = (b: Pos, why: string) => {
    const me = player.pos()
    options.onSnag?.(`the block at ${b.x} ${b.y} ${b.z}: ${why}, from ${me.x.toFixed(1)} ${me.y.toFixed(1)} ${me.z.toFixed(1)}`)
  }
  const skip = new Set<string>()
  const key = (p: Pos) => `${p.x} ${p.y} ${p.z}`
  const looks = new Map<string, boolean>()
  let builds = options.builds === true, asked = false, spared = 0, nowhere = 0, trouble = 0
  /** The way can't be told yet to leave the ground of an area alone, so with one to keep out of this near it does not dig. */
  const digs = () => { const me = player.pos(), r = options.range ?? 48; return !!options.dig && !areas('keep out').some((a) => inside({ from: { x: a.from.x - r, y: a.from.y - r, z: a.from.z - r }, to: { x: a.to.x + r, y: a.to.y + r, z: a.to.z + r } }, me)) }
  let why: Short = 'nothing found', vain = 0, again = true
  const given = new Set<number>()
  const tree = [blocks].flat().some((b) => /log|stem|wood|leaves|\*$/.test(b))
  /** Whether it may take a block; those that look built are counted. */
  let looked = 0
  const may = async (b: Pos) => {
    if (skip.has(key(b))) return false
    const uses = areas().filter((a) => inside(a, b)).map((a) => a.use)
    if (uses.includes('keep out') || uses.length && !uses.includes('gather')) return false
    if (uses.length || builds) return true
    let built = looks.get(key(b))
    if (built === undefined) {
      looks.set(key(b), built = looksBuilt(b))
      if (++looked % 32 === 0) await tick()
    }
    if (built) spared++
    return !built
  }
  const some = async (all: Pos[]) => { const out: Pos[] = []; for (const b of all) if (await may(b) && out.push(b) === 64) break; return out }
  /** Which to go for. Looking for a way to what nobody can get at takes seconds, so the best chances come first. */
  const next = async () => {
    let wet: Pos[] = []
    const range = options.range ?? 48
    // Who is in a cave takes what is there.
    const above = world.light(player.pos()).sky > 0
    // When the nearest ones are all to be left alone, it looks further.
    for (let limit = 512; ; limit *= 8) {
      spared = 0
      const open = await world.find(blocks, { range, limit, open: true })
      const all = open.filter((b) => b.dry)
      const out = await some(above ? all.filter((b) => b.sky! > 0 && !(digs() && b.distance > 24)) : all)
      if (out.length) return out
      if (open.length < limit || limit > 4000) {
        wet = open.filter((b) => !b.dry)
        const dark = digs() ? [] : await some(all.filter((b) => above && !b.sky))
        if (dark.length) return dark
        if (!digs()) return some(wet)
        break
      }
    }
    spared = 0
    const last = new Set(wet.map(key))
    const buried = await some((await world.find(blocks, { range, limit: 4096 })).filter((b) => !last.has(key(b))))
    return buried.length ? buried : some(wet)
  }
  while (inventory.count(item) < count && !options.stop?.()) {
    await breathe()
    options.onProgress?.(inventory.count(item), 'looking around')
    const found = await next()
    if (options.stop?.()) break
    if (!found.length && again) {
      // What was put down just now has not reached the game here yet.
      again = false
      await tick(10)
      continue
    }
    again = false
    if (!found.length) {
      await pickUp(item, 16)
      if (!spared || asked || options.stop?.() || typeof options.builds !== 'function' || inventory.count(item) >= count) {
        if (spared) why = 'looks built'
        else if (nowhere) why = 'no way there'
        break
      }
      asked = true
      builds = !!(await options.builds(spared))
      if (!builds) { why = 'looks built'; break }
      continue
    }
    options.onProgress?.(inventory.count(item))
    try {
      // Leaves are broken only when there is no other way, such as down from a tree.
      await player.goTo(found, { touch: true }).catch((error) => {
        const { at: b } = player.state()
        if (error.name !== 'NoPath' || !digs() && !tree && !world.is({ ...b, y: b.y - 1 }, '*_leaves')) throw error
        return player.goTo(found, { touch: true, dig: digs() ? GROUND : '*_leaves[persistent=false]' })
      })
    } catch (error) {
      if (options.stop?.()) break
      if (!['NoPath', 'Stuck', 'Unsafe', 'Unreachable', 'Timeout'].includes(error.name)) throw error
      snag(found[0], error.message)
      // Something on the way did not go as planned: from here there may be another one.
      if (error.name !== 'NoPath' && ++trouble % 3) { await tick(5); continue }
      found.forEach((b) => skip.add(key(b)))
      // The rest is most likely behind the same walls.
      if (++nowhere === 4) { why = 'no way there'; await pickUp(item, 16); break }
      continue
    }
    // Everything within reach from here, nearest first.
    const eye = { ...player.pos(), y: player.pos().y + 1.6 }
    const had = inventory.count(item)
    let mined = 0, said = false
    for (const b of found.filter((b) => distance({ x: b.x + 0.5, y: b.y + 0.5, z: b.z + 0.5 }, eye) < 4.6)) {
      if (inventory.count(item) + mined >= count || options.stop?.()) break
      // Half of the air is for the way up.
      if (under() && (player.state().air < 150 || !player.state().onGround)) break
      if (!world.sees(b)) continue
      try {
        await player.mine(b, { drop: true })
        mined++
      } catch (error) {
        // What it has mined is still picked up.
        if (options.stop?.()) break
        if (error.name === 'NoTool') throw error
        if (!['Unreachable', 'Unsafe'].includes(error.name)) throw error
        snag(b, error.message)
        said = true
      }
    }
    if (mined) nowhere = trouble = 0
    else {
      const first = found[0], far = distance({ x: first.x + 0.5, y: first.y + 0.5, z: first.z + 0.5 }, eye)
      if (!said) snag(first, far >= 4.6 ? `${far.toFixed(1)} blocks from the eyes` : !world.sees(first) ? 'not in sight' : 'not tried')
      skip.add(key(first))
    }
    await tick(4)
    await pickUp('*', 6, given)
    // What it mines here gets lost, down a cliff or in water: on to another place.
    if (!mined || inventory.count(item) > had) vain = 0
    else if (++vain === 2) {
      vain = 0
      const me = player.pos()
      found.filter((b) => distance(b, me) < 7).forEach((b) => skip.add(key(b)))
    }
    // More would only lie around.
    if (mined && !inventory.free() && inventory.count(item) <= had) { why = 'inventory full'; break }
  }
  if (inventory.count(item) < count && !options.stop?.()) {
    const left = world.entities({ type: 'item', range: 24 }).find((e) => matches(item, e.item!.id))
    if (left) options.onSnag?.(`${left.item!.id} still lies at ${left.x.toFixed(1)} ${left.y.toFixed(1)} ${left.z.toFixed(1)}`)
    options.onShort?.(why)
  }
  return inventory.count(item)
}

/** Whether a source comes back when it is taken: it has two others beside it, and a floor. */
function endless(w: Pos) {
  const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([x, z]) => world.is({ x: w.x + x, y: w.y, z: w.z + z }, 'water[level=0]'))
  return beside.length > 1 && !world.is({ ...w, y: w.y - 1 }, ['air', 'water'])
}

/**
 * Fills empty buckets with water nearby, until there are so many. `keep` tells which water to leave alone, unless it
 * comes back by itself.
 */
export async function fillBuckets(count: number, keep: (p: Pos) => boolean = () => false) {
  const skip = new Set<string>()
  while (inventory.count('water_bucket') < count && inventory.count('bucket')) {
    const water = (await world.find('water[level=0]', { range: 48, limit: 200 })).filter((w) => (!keep(w) || endless(w)) && !skip.has(`${w.x} ${w.y} ${w.z}`) && !world.is({ ...w, y: w.y + 1 }, 'water'))
    if (!water.length) break
    const had = inventory.count('water_bucket')
    try {
      await player.goTo(water, { touch: true })
      const seen = water.find((w) => world.sees(w))
      if (seen) await player.interact(seen, { item: 'bucket' })
      if (seen && await until(() => inventory.count('water_bucket') > had, 10)) continue
    } catch (error) {
      if (!['NoPath', 'Stuck', 'Unreachable', 'Unsafe'].includes(error.name)) throw error
      if (error.name === 'NoPath') break
    }
    skip.add(`${water[0].x} ${water[0].y} ${water[0].z}`)
  }
  return inventory.count('water_bucket')
}

// ---------- chests ----------

export const CHESTS = ['chest', 'trapped_chest', 'barrel']
/** What goes wrong on the way to one of many blocks, when the next may do. */
const ELSEWHERE = ['NoPath', 'Unreachable', 'NoMenu', 'Stuck', 'Unsafe', 'Timeout']
const place = (p: Pos) => `${p.x} ${p.y} ${p.z}`

/** Calls into the game cost far more than a look into a map. */
const sizes = new Map<string, number>()
const stackIn = (id: string) => { try { return inventory.about(id).stack } catch { return 0 } }
/** How many of an item go in a slot; 0 when there is no such item. */
export function stackOf(id: string) {
  let n = sizes.get(id)
  if (n === undefined) sizes.set(id, n = stackIn(id))
  return n
}

/**
 * A chest as it was seen last, at `seen` in seconds since 1970, or 0 when that is not known any more. `items` go by kind:
 * the id, with what makes one special behind it.
 */
export interface Chest extends Pos { block: string; size: number; used: number; items: Record<string, number>; seen: number
  /** Slots of the kinds that take more than their number says, such as maps of different places. */
  odd?: Record<string, number>
}

/** What a stack counts as: "enchanted_book mending 1", or just the id. */
export function kind(i: Item): string {
  const special = [i.name && `"${i.name}"`, i.potion, i.contents?.length && `with ${i.contents.map((c) => `${c.count} ${kind(c)}`).sort().join(', ')}`, ...Object.entries(i.enchantments ?? {}).sort().map(([e, l]) => `${e} ${l}`)].filter(Boolean)
  return special.length ? `${i.id} ${special.join(' ')}` : i.id
}

/** What the memory of the world calls a chest. All scripts share what they have seen in them. */
export const chestKey = (p: Pos) => `chest ${player.state().dimension} ${place(p)}`
/** A chest as any script saw it last, or null when none has looked, or was stopped while it moved things. */
export const knownChest = (p: Pos): Chest | null => { const c = memory.get(chestKey(p)); return c?.seen ? c : null }

/** Notes what is in the chest that is open. */
export function noteChest(at: Pos & { block?: string }): Chest | null {
  const s = container.state()
  if (!s) return null
  const items: Record<string, number> = {}, taken: Record<string, number> = {}, odd: Record<string, number> = {}
  for (const i of s.items) { const k = kind(i); items[k] = (items[k] ?? 0) + i.count; taken[k] = (taken[k] ?? 0) + 1 }
  for (const k in taken) if (taken[k] > Math.ceil(items[k] / Math.max(1, stackOf(k.split(' ')[0])))) odd[k] = taken[k]
  const c: Chest = { x: at.x, y: at.y, z: at.z, block: at.block ?? world.block(at), size: s.size, used: s.items.length, items, seen: Math.floor(Date.now() / 1000), ...(Object.keys(odd).length && { odd }) }
  memory.set(chestKey(at), c)
  return c
}

/** The ids of what was in a chest the last time, or null. */
const held = (c: Pos) => { const known = knownChest(c); return known && Object.keys(known.items).map((k) => k.split(' ')[0]) }

/** The chests of the storage areas nearby, nearest first; a double one once. Others are not the player's to open. */
export async function chests(range = 24, near?: Pos) {
  if (!areas('storage').length) throw failure('NoArea', 'mark a storage area first, with the script Areas')
  return (await world.find(CHESTS, { range, limit: 4000, near })).filter((c) => !c.state.includes('type=right') && allowed(c, 'storage'))
}

/** Opens chests one after another and runs fn with what is in each, until it gives false. Ones it can't get to are left out. */
export async function eachChest(all: Pos[], fn: (inside: NonNullable<ReturnType<typeof container.state>>, at: Pos) => unknown) {
  for (const chest of all) {
    let more: unknown
    try {
      const inside = await open(chest)
      // Until it is noted again nobody relies on it, in case the script is stopped while it moves things.
      const now = noteChest(chest)
      if (now) memory.set(chestKey(chest), { ...now, seen: 0 })
      try { more = await fn(inside, chest) } finally { noteChest(chest) }
    } catch (error) {
      if (!ELSEWHERE.includes(error.name)) throw error
    }
    container.close()
    await tick(2)
    if (more === false) break
  }
}

/** Looks into all chests nearby. Returns how much there is of each item, and in which chests. */
export async function survey(range = 24, near?: Pos) {
  const found: Record<string, { count: number; chests: Pos[] }> = {}
  await eachChest(await chests(range, near), (inside, at) => {
    for (const i of inside.items) {
      const f = found[i.id] ??= { count: 0, chests: [] }
      f.count += i.count
      if (!f.chests.includes(at)) f.chests.push(at)
    }
  })
  return found
}

/** Takes items from chests nearby, until the inventory has so many of each. Returns what is still missing. */
export async function fetch(items: Record<string, number>, range = 24, near?: Pos) {
  const lacking = () => Object.fromEntries(Object.entries(items).map(([id, n]) => [id, n - inventory.count(id)] as const).filter(([, n]) => n > 0))
  if (!Object.keys(lacking()).length) return {}
  // Ones that had something of it the last time come first.
  const promising = (c: Pos) => held(c)?.some((id) => id in lacking()) ?? true
  const all = await chests(range, near)
  await eachChest([...all.filter(promising), ...all.filter((c) => !promising(c))], async (inside) => {
    for (const [id, n] of Object.entries(lacking())) if (inside.items.some((i) => i.id === id)) await container.take(id, n)
    return Object.keys(lacking()).length > 0 && inventory.free() > 1
  })
  return lacking()
}

/**
 * Puts items into chests nearby: with their like where there is some, else where there is room. `keep` says how many of
 * an item stay in the inventory. Returns what no chest had room for.
 */
export async function stash(items: Names = '*', options: { keep?: Record<string, number>; range?: number; near?: Pos } = {}) {
  const spare = () => {
    const out: Record<string, number> = {}
    for (const i of inventory.items()) if (matches(items, i.id)) out[i.id] = (out[i.id] ?? 0) + i.count
    for (const id in out) if ((out[id] -= options.keep?.[id] ?? 0) <= 0) delete out[id]
    return out
  }
  const known = (c: Pos) => held(c)?.some((id) => id in spare()) ?? false
  const all = await chests(options.range, options.near)
  const roomy: Pos[] = []
  const put = async (fits: (id: string) => boolean) => {
    for (const [id, n] of Object.entries(spare())) if (fits(id)) await container.put(id, n)
    return Object.keys(spare()).length > 0
  }
  await eachChest([...all.filter(known), ...all.filter((c) => !known(c))], async (inside, at) => {
    const more = await put((id) => inside.items.some((i) => i.id === id))
    if (container.state()!.items.length < inside.size) roomy.push(at)
    return more
  })
  if (Object.keys(spare()).length) await eachChest(roomy, () => put(() => true))
  return spare()
}

/** Whether an item's name is one of these, with "*" for anything. */
export function matches(names: Names, id: string) {
  return [names].flat().some((n) => n === id || n.includes('*') && new RegExp(`^${n.replaceAll('*', '.*')}$`).test(id))
}

// ---------- making things ----------

export const failure = (name: string, message: string) => Object.assign(new Error(message), { name })

/** Blocks to work at nearby, the nearest first, but none in areas to keep out of. */
async function workplaces(block: string, range = 16, most = 8) {
  const never = keepOut()
  return (await world.find(block, { range, limit: 100 })).filter((b) => !never(b)).slice(0, most)
}

/**
 * Goes to a block such as a crafting_table or furnace nearby, or puts an own one down, and makes that first if it has to.
 * `done` takes an own one away again.
 */
export async function station(block: string, range = 16): Promise<{ at: Pos; done: () => Promise<void> }> {
  for (const near of await workplaces(block, range, 3)) {
    try {
      await player.goTo(near, { touch: true })
      return { at: near, done: async () => {} }
    } catch (error) {
      if (!ELSEWHERE.includes(error.name)) throw error
    }
  }
  if (!inventory.count(block) && !(await make(block))) throw failure('NoItem', `no ${block} here, and nothing to make one of`)
  const { at: feet } = player.state(), never = keepOut()
  let why = ''
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const at = { x: feet.x + dx, y: feet.y, z: feet.z + dz }
    if (never(at) || !world.is(at, ['air', 'short_grass', 'tall_grass', 'snow']) || world.is({ ...at, y: at.y - 1 }, ['air', 'water', 'lava'])) continue
    try {
      await player.place(at, block)
    } catch (error) {
      // Where placing is not there at all, say that and not that there is no room.
      if (error.name === 'NotThere') throw error
      why = `: ${error.message}`
      continue
    }
    return {
      at,
      done: async () => {
        // Without a pickaxe nothing of a furnace would be left, so it stays.
        await player.goTo(at, { touch: true })
        // It was mined from as far as the hand goes, and what drops hops on from there.
        await player.mine(at, { drop: true }).then(() => pickUp(block), (error) => { if (error.name !== 'NoTool') throw error })
      },
    }
  }
  throw failure('Refused', `no place for a ${block} here${why}`)
}

/** How many items one of a fuel cooks, the usual ones first. */
const FUELS: [string, number][] = [['coal', 8], ['charcoal', 8], ['coal_block', 80], ['dried_kelp_block', 20], ['blaze_rod', 12], ['*_planks', 1.5], ['*_log', 1.5], ['stick', 0.5]]

/**
 * Cooks items in the furnaces nearby, or an own one, and waits for them. Returns how many came out.
 * smelt('raw_iron', 32)   smelt('sand', 64, { fuel: 'charcoal' })
 */
export async function smelt(item: string, count: number, options: { fuel?: string; range?: number; onProgress?: (done: number) => void } = {}) {
  const left = Math.min(count, inventory.count(item, { plain: true }))
  if (!left) throw failure('NoItem', inventory.count(item) ? `only named ${item} left, which is not cooked` : `no ${item} to cook`)
  const near = (await workplaces('furnace', options.range)).slice(0, Math.ceil(left / 16))
  const own = near.length ? null : await station('furnace', options.range)
  try {
    return await cook(item, left, own ? [own.at] : near, options)
  } finally {
    await own?.done()
  }
}

async function cook(item: string, count: number, furnaces: Pos[], options: { fuel?: string; onProgress?: (done: number) => void } = {}) {
  const fuels = FUELS.filter(([id]) => (options.fuel ? id === options.fuel : !matches(id, item)))
  // What take and put tell is what the client saw, and the server may have moved something else. So the inventory and the
  // furnaces are looked at instead of keeping count.
  const start: Record<string, number> = {}, burnt: Record<string, number> = {}
  for (const i of inventory.items()) start[i.id] ??= inventory.count(i.id)
  const change = (id: string) => inventory.count(id) + (burnt[id] ?? 0) - (start[id] ?? 0)
  let result = ''
  const done = () => result ? Math.max(0, change(result)) : 0
  /** What is still to go into a furnace. */
  // What is named or otherwise somebody's stays out of the furnaces, so it is not waited for.
  const waiting = () => Math.max(0, Math.min(inventory.count(item, { plain: true }), count + change(item)))
  /** What each holds of it, cooked or not, as it was seen last. */
  const due = new Map<Pos, number>(furnaces.map((f) => [f, 0]))
  const slot = (n: number) => container.state()?.items.find((i) => i.slot === n)
  const held = () => (slot(0)?.id === item ? slot(0)!.count : 0) + (slot(2)?.count ?? 0)
  const fuel = () => fuels.find(([id]) => inventory.count(id, { plain: true }) > 0)
  let burning = false, tried = false
  /** One turn at a furnace: takes what is ready, and gives it what it lacks. Things of others stay in it. */
  const tend = async (at: Pos) => {
    if (!container.state()) await open(at)
    // Empty: whatever went in is out again. Looked at twice, in case the server is late.
    if (due.get(at) && !held()) {
      await until(held, 5)
      if (!held()) due.set(at, 0)
    }
    if (slot(2) && due.get(at)! > 0) {
      result ||= slot(2)!.id
      await container.take(2)
      options.onProgress?.(done())
    }
    const inside = slot(0), left = waiting()
    if (left > 0 && !slot(2) && (due.get(at) ? !inside || inside.id === item : !inside)) {
      // As much as whole pieces of fuel cook, so that none burns for nothing.
      const each = Math.max(1, fuel()?.[1] ?? 1)
      const share = Math.min(left, 64 - (inside?.count ?? 0), Math.ceil(count / furnaces.length / each) * each)
      if (share > 0) {
        tried = true
        if (await container.put(item, share, { slot: 0 })) due.set(at, 1)
      }
    }
    if (!due.get(at)) return
    due.set(at, held())
    if (!slot(0)) {
      // All is cooked; what is left of the fuel may be needed elsewhere.
      if (!waiting() && slot(1)) {
        const { id } = slot(1)!
        burnt[id] = (burnt[id] ?? 0) - await container.take(1)
      }
    } else if (!slot(1) && !container.state()!.burning) {
      const [id, each] = fuel() ?? []
      if (id) {
        const n = await container.put(id, Math.ceil(slot(0)!.count / each!), { slot: 1 })
        burnt[id] = (burnt[id] ?? 0) + n
        if (n) await tick(3)
      }
    }
    burning ||= container.state()!.burning! || !!slot(1)
  }
  const back = async () => {
    for (const f of furnaces) if (due.get(f)) { if (!container.state()) await open(f); if (slot(0)?.id === item) await container.take(0); container.close(); await tick(2) }
  }
  try {
    let before = '', since = ticks(), cold = 0
    while (waiting() > 0 || [...due.values()].some((n) => n > 0)) {
      burning = tried = false
      for (const f of furnaces) {
        if (!waiting() && !due.get(f)) continue
        await tend(f)
        if (furnaces.length > 1) { container.close(); await tick(2) }
      }
      const longest = Math.max(...due.values()), now = `${done()} ${waiting()} ${[...due.values()]}`
      if (!longest && !waiting()) break
      if (!longest && !tried) throw failure('NoItem', `others use the furnaces here, with ${count - done()} ${item} left`)
      if (now !== before) { before = now; since = ticks() }
      cold = burning || fuel() ? 0 : cold + 1
      if (cold > 1) {
        // Nothing goes on any more: back with what is not cooked.
        await back()
        const theirs = fuels.some(([id]) => inventory.count(id) > 0)
        throw failure('NoItem', `${theirs ? 'only named fuel left, ' : ''}nothing to burn for ${count - done()} ${item}`)
      }
      // One piece takes 200 ticks, so by now something had to change.
      if (ticks() - since > 1000) {
        await back()
        throw failure('Timeout', `the furnaces do not go on, with ${count - done()} ${item} left`)
      }
      await tick(longest ? Math.min(furnaces.length > 1 ? 400 : 100, longest * 200) + 5 : 20)
    }
  } finally {
    container.close()
    await tick(2)
  }
  return done()
}

/**
 * Makes so many more of an item, and first what it is made of, at tables and furnaces nearby or own ones. False when
 * something is missing: inventory.plan({ [item]: count }).missing says what.
 */
export async function make(item: string, count = 1, options: { range?: number } = {}): Promise<boolean> {
  const goal = inventory.count(item) + count
  const own = new Map<string, { at: Pos; done: () => Promise<void> }>()
  /** Has a block to work at, or gives false when there is none and it can't be made. */
  const at = async (block: string) => {
    if (own.has(block)) return true
    if (!inventory.count(block) && !(await workplaces(block, options.range, 1)).length && !(await make(block, 1, options))) return false
    own.set(block, await station(block, options.range))
    return true
  }
  try {
    for (let i = 0; i < 200; i++) {
      const left = goal - inventory.count(item)
      if (left <= 0) return true
      const have: Record<string, number> = {}
      // Only what can be crafted with and cooked: a plan must not count on a named stack.
      for (const { id } of inventory.items()) if (id !== item) have[id] = inventory.count(id, { plain: true })
      // Planned again after each step, as a table or furnace on the way takes something too.
      const { steps: [step], missing } = inventory.plan({ [item]: left }, { have })
      if (Object.keys(missing).length || !step) return false
      if (step.at && !own.has(step.at)) {
        if (!(await at(step.at))) return false
      } else if (step.at === 'furnace') {
        const [input] = Object.keys(step.uses)
        const furnace = own.get('furnace')!.at
        const more = (await workplaces('furnace', options.range)).filter((f) => place(f) !== place(furnace))
        await cook(input, step.uses[input], [furnace, ...more].slice(0, Math.ceil(step.uses[input] / 16)))
      } else {
        if (step.at) await player.goTo(own.get(step.at)!.at, { touch: true })
        await inventory.craft(step.id, step.count)
      }
    }
    return false
  } finally {
    for (const s of own.values()) await s.done()
  }
}

// ---------- taking away ----------

/** What a fluid, air or plant leaves free. */
export const FREE = ['air', 'cave_air', 'water', 'lava', 'short_grass', 'tall_grass', 'snow', 'fern']
export const middle = (p: Pos) => ({ x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 })
export const eyes = () => { const { x, y, z } = player.pos(); return { x, y: y + 1.62, z } }

/**
 * Mines blocks from the top down, such as scaffolding, and with them the pillar it stands on. What it puts down to climb
 * it takes away too. `reach` goes to one of some blocks and gives false when it can't. Returns how many it could not get
 * at.
 */
export async function clear(blocks: Pos[], reach?: (to: Pos[]) => Promise<unknown>) {
  const failed = (error: any) => { if (![...ELSEWHERE, 'Refused', 'Replaced'].includes(error.name)) throw error }
  const left = new Map(blocks.map((b) => [place(b), b]))
  // It still tells of places that are empty by now: what it puts there to climb is to go again.
  const before = new Set(player.scaffolding().filter((b) => !left.has(place(b)) && !world.is(b, FREE)).map(place))
  const mined = new Set(FILLERS)
  reach ??= (to) => player.goTo(to, { touch: true, dig: [...left.values()], place: true }).catch(failed)
  /** What the last walk ended in front of. */
  let aim: Pos | undefined
  /** What could not be taken, and the cell it stood in: not again from there. `world.sees` looks through glass. */
  const refused = new Map<string, string>()
  /** What it found no way to, until something else has come away. */
  const hard = new Set<string>()
  /** Something has come away since, so there may be a way now. */
  let stale = false
  /** It went to a lower block, as there is no way to any top: that one gives blocks to climb with. */
  let low = false
  for (let failures = 0, fewest = Infinity, idle = 0, rounds = 0; failures < 4 && idle < 8 && rounds < 60 + 4 * blocks.length; idle++, rounds++) {
    for (const [k, b] of left) if (world.is(b, FREE)) left.delete(k)
    if (left.size < fewest) { idle = failures = 0; stale = hard.size > 0 }
    fewest = Math.min(fewest, left.size)
    if (!left.size) break
    const { at } = player.state()
    const eye = eyes()
    const under = (b: Pos) => b.x === at.x && b.z === at.z && b.y < at.y
    let y = at.y - 1
    const on = left.has(place({ ...at, y }))
    // A few at a time, so that what is beside can be reached on the way down.
    while (on && y > at.y - 3 && left.has(place({ ...at, y: y - 1 }))) y--
    /** On the end of a bridge there is nothing under it to come down on. */
    const floats = on && world.is({ ...at, y: y - 1 }, FREE)
    // Back along the bridge, with what it walks on last.
    const back = floats ? wayBack(at, left) : []
    const walked = new Set(back.map((c) => place({ ...c, y: c.y - 1 })))
    const close = [...left.values()].filter((b) => !under(b) && !walked.has(place(b)) && (aim && place(b) === place(aim) || distance(middle(b), eye) < 4.7 && world.sees(b))).sort((a, b) => b.y - a.y || distance(middle(a), eye) - distance(middle(b), eye))
    aim = undefined
    // Not the foot of a pillar whose top is out of reach: that would be left in the air.
    const taken = new Set<string>(), foot = low || failures > 0
    low = false
    const near = close.filter((b) => {
      if (refused.get(place(b)) === place(at)) return false
      const above = place({ ...b, y: b.y + 1 })
      if (!foot && left.has(above) && !taken.has(above)) return false
      return taken.add(place(b))
    })
    if (near.length) {
      for (const b of near) await player.mine(b).then((id) => { mined.add(id) }, (error) => { failed(error); refused.set(place(b), place(at)) })
      // To climb with, before the rest of it is too high up.
      if (foot) await pickUp([...mined])
      continue
    }
    if (back.length > 1) {
      try {
        // As far as it can still reach the block it stood on.
        await player.goTo(back[Math.min(3, back.length - 1)])
        continue
      } catch (error) { failed(error) }
    }
    if (on && !floats) {
      try {
        await player.goTo({ x: at.x, y, z: at.z }, { dig: [...left.values()].filter(under), seconds: 30 })
        continue
      } catch (error) { failed(error) }
    }
    const others = [...left.values()].filter((b) => !floats || !under(b))
    const heaps = tops(others, 1).filter((heap) => !heap.some((b) => hard.has(place(b))))
    if (!heaps.length && stale) { hard.clear(); stale = false; continue }
    const to = heaps.length ? nearest(heaps, eye) : failures ? others : tops(others, 3).flat()
    const got: any = await (to.length ? reach(to) : aside(at, left).catch(failed))
    aim = got?.aim
    low = !!got && !heaps.length
    // Still at the same place, in front of what it can't take from there.
    if (aim && refused.get(place(aim)) === place(player.state().at)) await aside(at, left).catch(failed)
    if (!got && heaps.length) {
      for (const b of to) hard.add(place(b))
      // Each heap is looked at once, however many there are.
      idle--
    } else if (!got) {
      failures++
      hard.clear()
      // What fell down may be what it takes to climb.
      await pickUp([...mined])
    }
    // More to take away is not a step back.
    for (const b of player.scaffolding()) if (!before.has(place(b)) && !left.has(place(b)) && !world.is(b, FREE)) { left.set(place(b), b); fewest = left.size }
  }
  return left.size
}

/** The upper layers of each heap of them, those of the same heap together. */
function tops(blocks: Pos[], layers: number) {
  const open = new Map(blocks.map((b) => [place(b), b])), out: Pos[][] = []
  for (const first of blocks) {
    if (!open.delete(place(first))) continue
    const heap = [first]
    for (const b of heap) for (let i = 0; i < 27; i++) {
      const k = place({ x: b.x + i % 3 - 1, y: b.y + Math.floor(i / 3) % 3 - 1, z: b.z + Math.floor(i / 9) - 1 }), beside = open.get(k)
      if (beside && open.delete(k)) heap.push(beside)
    }
    const top = Math.max(...heap.map((b) => b.y))
    out.push(heap.filter((b) => b.y > top - layers))
  }
  return out
}

/** The one that is nearest over the ground: a tall pillar here comes before a low one over there. */
const nearest = (heaps: Pos[][], from: Pos) => {
  const far = (heap: Pos[]) => Math.min(...heap.map((b) => Math.hypot(b.x + 0.5 - from.x, b.z + 0.5 - from.z) + Math.max(0, from.y - 1.6 - b.y)))
  return heaps.reduce((a, b) => far(b) < far(a) ? b : a)
}

const stands = (p: Pos) => !world.is({ ...p, y: p.y - 1 }, FREE) && world.is(p, FREE) && world.is({ ...p, y: p.y + 1 }, FREE)

/** The cells from here to the nearest floor that stays, over blocks that are to go; empty when none leads there. */
function wayBack(at: Pos, going: Map<string, Pos>) {
  const from = new Map<string, Pos | null>([[place(at), null]]), next = [at]
  for (const c of next) {
    if (!going.has(place({ ...c, y: c.y - 1 }))) {
      const way: Pos[] = []
      for (let w: Pos | null = c; w; w = from.get(place(w)) ?? null) way.unshift(w)
      return way
    }
    if (next.length > 400) break
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const dy of [0, -1, 1]) {
      const to = { x: c.x + dx, y: c.y + dy, z: c.z + dz }
      if (from.has(place(to)) || !stands(to)) continue
      from.set(place(to), c)
      next.push(to)
    }
  }
  return []
}

/** Off a block that is to go, onto one near it that stays. */
async function aside(at: Pos, going: Map<string, Pos>) {
  const to: Pos[] = []
  for (let x = at.x - 4; x <= at.x + 4; x++) for (let y = at.y - 12; y <= at.y + 2; y++) for (let z = at.z - 4; z <= at.z + 4; z++) {
    if ((x !== at.x || z !== at.z) && !going.has(place({ x, y: y - 1, z })) && stands({ x, y, z })) to.push({ x, y, z })
  }
  return to.length ? await player.goTo(to, { place: FILLERS }) : undefined
}

// ---------- everyday life ----------

const METALS = ['netherite', 'diamond', 'iron', 'chainmail', 'copper', 'golden', 'leather']

/** Puts on the best armor there is. Returns what it put on. */
export function dress() {
  const put: string[] = []
  const rank = (id: string) => { const n = METALS.findIndex((m) => id.startsWith(m)); return n < 0 ? 5.5 : n }
  for (const [slot, piece] of [[39, 'helmet'], [38, 'chestplate'], [37, 'leggings'], [36, 'boots']] as const) {
    const worn = inventory.worn().find((i) => i.slot === slot)
    const [best] = inventory.items().filter((i) => i.id.endsWith(`_${piece}`)).sort((a, b) => rank(a.id) - rank(b.id))
    if (!best || worn && (worn.id === 'elytra' || rank(worn.id) <= rank(best.id))) continue
    inventory.wear(best.slot)
    put.push(best.id)
  }
  return put
}

/** Sleeps in a bed nearby until the morning. False when there is none, or nobody can sleep now. */
export async function rest(range = 32) {
  const [bed] = await world.find('*_bed', { range, limit: 1 })
  if (!bed) return false
  // Nobody can sleep in a bed that is more than 3 blocks away, though it can be seen and touched from there.
  await player.goTo(bed, { within: 2 })
  await player.goTo(bed, { touch: true })
  await player.interact(bed)
  if (!(await until(() => player.state().sleeping, 20))) return false
  await until(() => !player.state().sleeping, 12000)
  return true
}

/** Fishes in water within sight until something was caught so often. Returns how often. */
export async function fish(times: number, onCatch?: (caught: number) => void) {
  const near = async () => (await world.find('water[level=0]', { range: 12, limit: 200, visible: true })).filter((w) => w.distance > 3 && world.is({ ...w, y: w.y + 1 }, 'air'))
  let caught = 0
  for (let failures = 0; caught < times && failures < 5;) {
    const [water] = await near()
    if (!water) throw failure('NoPath', 'no water to fish in from here')
    player.hold('fishing_rod')
    // The float flies in a curve, so it is aimed above.
    await player.look({ x: water.x + 0.5, y: water.y + 1 + water.distance * 0.15, z: water.z + 0.5 })
    await player.use()
    if (!(await until(() => player.state().fishing?.water, 40))) {
      failures++
      if (player.state().fishing) await player.use()
      await tick(10)
      continue
    }
    const bite = await until(() => { const f = player.state().fishing; return !f || f.bite }, 1200)
    if (player.state().fishing) await player.use()
    if (bite) { caught++; failures = 0; onCatch?.(caught) } else failures++
    await tick(12)
  }
  return caught
}

/**
 * Steers what it rides, a boat or a horse, straight to a place, without looking for a way around things. False when it
 * gets stuck or falls off.
 */
export async function ride(to: { x: number; z: number }, options: { within?: number; seconds?: number } = {}) {
  let best = Infinity, since = 0
  for (let i = 0; i < (options.seconds ?? 300) * 20; i++) {
    const { x, z, riding } = player.state()
    if (!riding) return false
    const left = Math.hypot(to.x + 0.5 - x, to.z + 0.5 - z)
    if (left <= (options.within ?? 3)) return true
    if (left < best - 0.5) { best = left; since = i }
    if (i - since > 100) return false
    const wanted = (Math.atan2(to.z + 0.5 - z, to.x + 0.5 - x) * 180) / Math.PI - 90
    const boat = /boat|raft/.test(riding.type)
    const off = ((wanted - (boat ? riding.yaw! : player.state().yaw)) % 360 + 540) % 360 - 180
    if (!boat) {
      if (Math.abs(off) > 3) player.look({ yaw: wanted, pitch: 10 }).catch(() => {})
      await player.press('forward')
      continue
    }
    const keys = [Math.abs(off) < 60 ? 'forward' : '', off > 4 ? 'right' : off < -4 ? 'left' : ''].filter(Boolean)
    await player.press(keys.length ? keys : ['forward'])
  }
  return false
}

/**
 * Flies to a place with an elytra, high over what is in between, and lands there. Firework rockets in the inventory keep
 * it up; without them it glides as far as it gets. False when it came down more than `within` blocks away.
 */
export async function fly(to: { x: number; z: number }, options: { height?: number; within?: number; seconds?: number } = {}) {
  if (!inventory.worn().some((i) => i.slot === 38 && i.id === 'elytra')) inventory.wear('elytra')
  const left = () => { const { x, z } = player.pos(); return Math.hypot(to.x + 0.5 - x, to.z + 0.5 - z) }
  for (let i = 0; i < 3 && !player.state().gliding; i++) {
    if (player.state().onGround) await player.press('jump', 2)
    await until(() => player.state().motion.y < -0.05, 20)
    await player.press('jump', 2)
    await until(() => player.state().gliding, 5)
  }
  if (!player.state().gliding) throw failure('Refused', 'no room to take off here')
  const cruise = player.pos().y + (options.height ?? 40)
  let rocket = -100, landing = false
  for (let i = 0; i < (options.seconds ?? 600) * 20; i++) {
    const { x, y, z, gliding, motion } = player.state()
    if (!gliding) break
    const far = left()
    const ground = world.height(Math.floor(x), Math.floor(z))
    const down = y - (far < 100 ? world.height(to.x, to.z) : ground)
    const angle = (Math.atan2(down, far) * 180) / Math.PI
    // From here on it is downhill all the way.
    landing ||= angle > 14 && far < 200
    const ahead = { x: x + motion.x * 25, y: y + motion.y * 10, z: z + motion.z * 25 }
    const blocked = !landing && world.ray({ x, y, z }, ahead)
    const pitch = blocked ? -50 : !landing ? (y < cruise - 4 ? -35 : 3) : y - ground < 4 ? 0 : Math.min(angle, 40)
    // Too high above it to go straight down: around it in a circle.
    const turn = landing && angle > 45 && y - ground > 8 ? 80 : 0
    player.look({ yaw: (Math.atan2(to.z + 0.5 - z, to.x + 0.5 - x) * 180) / Math.PI - 90 + turn, pitch }).catch(() => {})
    if (!landing && i - rocket > 25 && (y < cruise - 4 || Math.hypot(motion.x, motion.z) < 0.8) && inventory.count('firework_rocket')) {
      rocket = i
      player.hold('firework_rocket')
      await player.use()
    }
    await tick()
  }
  return left() <= (options.within ?? 16)
}
