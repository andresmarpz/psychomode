// @library
// Works out what belongs in which chest by rules, and the way to go to get it there. It never asks the game anything, so
// it also runs outside of it; organise.ts gives it the chests.
import { type Count } from './plan.ts'

// ---------- groups ----------

/** What the game knows of an item, as inventory.about gives it. */
export interface About { food?: number; block?: string; worn?: string; tags: string[] }

const COLOR = '(white|orange|magenta|light_blue|yellow|lime|pink|gray|light_gray|cyan|purple|blue|brown|green|red|black)'
/** The first that fits is the group of an item; the last two are what is left. */
export const GROUPS: Record<string, (id: string, a: About) => boolean> = {
  books: (id) => /(^|_)book$|^writable_book$/.test(id),
  potions: (id) => /potion$|^(tipped_arrow|experience_bottle|glass_bottle|dragon_breath|brewing_stand|nether_wart|blaze_powder|fermented_spider_eye|glistering_melon_slice|ghast_tear|magma_cream)$/.test(id),
  armor: (id) => /_(helmet|chestplate|leggings|boots|horse_armor|nautilus_armor|harness)$|^(elytra|wolf_armor)$|_smithing_template$/.test(id),
  weapons: (id) => /_(sword|spear)$|^(bow|crossbow|trident|mace|shield|arrow|spectral_arrow|wind_charge)$/.test(id),
  tools: (id) => /_(pickaxe|axe|shovel|hoe|bucket)$|^(bucket|shears|flint_and_steel|fishing_rod|compass|recovery_compass|clock|spyglass|brush|lead|name_tag|saddle|map|filled_map|torch|soul_torch|ender_eye|ender_pearl|firework_rocket|totem_of_undying)$/.test(id),
  ores: (id) => /_ore$|^raw_|_(ingot|nugget)$|^(coal|charcoal|diamond|emerald|lapis_lazuli|redstone|quartz|amethyst_shard|ancient_debris|netherite_scrap|flint|glowstone_dust|resin_clump)$|^(coal|iron|gold|copper|diamond|emerald|lapis|redstone|netherite)_block$/.test(id),
  redstone: (id) => /(^|_)(rail|button|pressure_plate|piston|minecart|sculk_sensor|lightning_rod|redstone_lamp|copper_bulb)$|^(redstone_torch|repeater|comparator|observer|hopper|dropper|dispenser|lever|daylight_detector|target|tripwire_hook|note_block|tnt|crafter|trapped_chest|slime_block|honey_block|string|sculk_shrieker)$/.test(id),
  food: (id, a) => (a.food ?? 0) > 0 && !/^(rotten_flesh|spider_eye|poisonous_potato|pufferfish|chorus_fruit|suspicious_stew)$/.test(id) || id === 'cake',
  farm: (id, a) => /_(seeds|sapling|propagule|fungus|egg)$|^(wheat|sugar_cane|bamboo|bone_meal|cactus|cocoa_beans|hay_block|egg|kelp|sugar|honeycomb|pumpkin|melon|torchflower|pitcher_pod|sea_pickle|composter|bee_nest|beehive)$/.test(id),
  plants: (id, a) => a.tags.some((t) => /(^|:)(flowers|small_flowers|leaves)$/.test(t)) || /_(leaves|roots|mushroom|coral|coral_fan|tulip|bush|vines|carpet_moss)$|^(short_grass|tall_grass|fern|large_fern|vine|lily_pad|seagrass|dead_bush|moss_carpet|moss_block|glow_lichen|azalea|spore_blossom|hanging_roots|big_dripleaf|small_dripleaf)$/.test(id),
  wood: (id) => /_(log|wood|stem|hyphae|planks)$|^(stick|bamboo_block|stripped_bamboo_block|bamboo_mosaic)$/.test(id),
  colors: (id) => new RegExp(`^${COLOR}_(wool|carpet|dye|bed|banner|candle)$|^candle$`).test(id),
  drops: (id) => /^(bone|gunpowder|spider_eye|rotten_flesh|slime_ball|blaze_rod|breeze_rod|phantom_membrane|leather|rabbit_hide|rabbit_foot|feather|ink_sac|glow_ink_sac|shulker_shell|prismarine_shard|prismarine_crystals|nautilus_shell|turtle_scute|armadillo_scute|echo_shard|poisonous_potato|pufferfish)$|_head$|_skull$/.test(id),
  utility: (id) => /(^|_)(chest|shulker_box|sign|lantern|anvil)$|^(barrel|crafting_table|furnace|blast_furnace|smoker|cartography_table|fletching_table|smithing_table|grindstone|loom|stonecutter|lectern|enchanting_table|cauldron|ladder|scaffolding|item_frame|glow_item_frame|painting|armor_stand|flower_pot|campfire|soul_campfire|bell|jukebox|lodestone|respawn_anchor|end_crystal|bundle|beacon|conduit|end_rod|chain)$/.test(id),
  blocks: (_, a) => !!a.block,
  things: () => true,
}
export const group = (id: string, a: About) => Object.keys(GROUPS).find((g) => GROUPS[g](id, a))!

// ---------- rules ----------

/** `what` as it was written; with an amount only so many go there, and the rest by the rules after it. */
export interface Rule { what: string; where: string; amount?: number; stacks?: boolean; rest: boolean }

/** "ores: mine; 2 stacks food: 10 64 -20; blocks, wood: near crafting_table; rest: overflow" */
export function parseRules(text: string): Rule[] {
  return text.split(/[;\n]+/).map((r) => r.trim()).filter(Boolean).map((r) => {
    const at = r.indexOf(':')
    if (at < 1 || !r.slice(at + 1).trim()) throw new Error(`"${r}" should be what, a colon and where, such as "ores: mine"`)
    const [, n, unit, what] = r.slice(0, at).trim().toLowerCase().match(/^(?:(\d+)\s+(?:(stacks?|items?)\s+)?(?:of\s+)?)?(.+)$/)!
    const rest = /^(rest|the rest|everything|everything else|\*)$/.test(what)
    return { what: rest ? 'rest' : what, where: r.slice(at + 1).trim(), rest, ...(n && { amount: +n, stacks: !!unit?.startsWith('stack') }) }
  })
}

/** Whether a kind is meant: a group, an id with * for anything, or an id and what makes it special, "enchanted_book mending". */
export function matcher(what: string, about: (id: string) => About | null) {
  const tests = what.split(',').map((w) => w.trim()).filter(Boolean).map((w) => {
    const [first, ...more] = w.replace(/^building blocks$/, 'blocks').replace(/^minecraft:/, '').split(/\s+/)
    const g = [first, `${first}s`].find((n) => n in GROUPS)
    if (g && !more.length) return (kind: string) => { const id = kind.split(' ')[0]; return group(id, about(id) ?? { tags: [] }) === g }
    if (/^cooked food$/.test(w)) return (kind: string) => /^(cooked_\w+|baked_potato|bread)$/.test(kind)
    // "iron ingots" is one item, and so is "iron"; "enchanted_book mending" is a certain one.
    const joined = [first, ...more].join('_'), whole = [joined, joined.replace(/s$/, ''), joined.replace(/es$/, ''), `${joined}_ingot`].find((n) => !n.includes('*') && about(n))
    const [id, special] = whole ? [whole, []] : [first, more]
    if (!id.includes('*') && !about(id)) throw new Error(`"${w}" is no item and no group; groups are ${Object.keys(GROUPS).join(', ')}`)
    const like = new RegExp(`^${id.replaceAll('*', '.*')}$`)
    return (kind: string) => { const [k, ...rest] = kind.split(' '); return like.test(k) && special.every((s) => rest.includes(s)) }
  })
  return (kind: string) => tests.some((t) => t(kind))
}

// ---------- layout ----------

export interface Spot { key: string; x: number; y: number; z: number; size: number; items: Count }
/** A rule with the chests it means, the best first. */
export interface Placing { test: (kind: string) => boolean; spots: string[]; amount?: number; stacks?: boolean; rest?: boolean }
export interface Layout {
  target: Record<string, Count>
  /** What has a rule, but no room there; it lies elsewhere. */
  astray: Count
}
interface Sizes { stack: (kind: string) => number; group: (kind: string) => string }

const add = (to: Count, id: string, n: number) => { if (n) to[id] = (to[id] ?? 0) + n }
const sum = (all: Count[]) => { const out: Count = {}; for (const c of all) for (const k in c) add(out, k, c[k]); return out }

/**
 * What should be in each chest. Everything there is has a place in it, so nothing is ever left over. A kind stays
 * together where one chest holds it, and where most of it is already. For the result itself it gives the same again.
 */
export function layout(spots: Spot[], loose: Count, rules: Placing[], sizes: Sizes, one = false): Layout {
  const { stack } = sizes, by = new Map(spots.map((s) => [s.key, s]))
  const all = sum([loose, ...spots.map((s) => s.items)]), left: Count = { ...all }
  const target: Record<string, Count> = Object.fromEntries(spots.map((s) => [s.key, {}])), free = new Map(spots.map((s) => [s.key, s.size]))
  const slots = (kind: string, n: number) => Math.ceil(n / stack(kind))
  // Big ones first, then by name: it must not depend on where they are now.
  const kinds = Object.keys(all).sort((a, b) => slots(b, all[b]) - slots(a, all[a]) || (a < b ? -1 : 1))
  /** Chests that hold one kind only. */
  const single = new Map<string, string>()

  const room = (key: string, kind: string, alone: boolean, any = false) => {
    const has = target[key][kind] ?? 0, other = Object.keys(target[key]).some((k) => k !== kind)
    if (alone && other || !any && single.has(key) && single.get(key) !== kind) return 0
    return free.get(key)! * stack(kind) + slots(kind, has) * stack(kind) - has
  }
  const give = (key: string, kind: string, n: number, alone: boolean) => {
    const has = target[key][kind] ?? 0
    free.set(key, free.get(key)! - slots(kind, has + n) + slots(kind, has))
    target[key][kind] = has + n
    if (alone) single.set(key, kind)
    left[kind] -= n
  }
  /** Finds places for so many in these chests. Returns how many had none. */
  const settle = (kind: string, n: number, keys: string[], alone: boolean, any = false, stay = true) => {
    while (n > 0) {
      let best = '', most: number[] | null = null
      keys.forEach((key, i) => {
        const r = room(key, kind, alone, any)
        if (r <= 0) return
        const like = Object.keys(target[key]).filter((k) => sizes.group(k) === sizes.group(kind)).length
        const score = [r >= n ? 1 : 0, r >= n ? 0 : r, stay ? Math.max(0, (by.get(key)!.items[kind] ?? 0) - (target[key][kind] ?? 0)) : 0, like, -i]
        if (!most || score.some((s, j) => s > most![j] && score.slice(0, j).every((o, m) => o === most![m]))) { most = score; best = key }
      })
      if (!best) break
      const r = room(best, kind, alone, any)
      // Whole stacks, so that a kind in two chests takes no more room than in one.
      const k = r >= n ? n : r
      give(best, kind, k, alone)
      n -= k
    }
    return n
  }

  const astray: Count = {}, ruled = new Set<string>()
  // With one kind for each chest, those for the rest are kept for what gets none.
  const spare = new Set(one ? rules.filter((r) => r.rest).flatMap((r) => r.spots) : [])
  for (const rule of rules) {
    const own = rule.rest || rule.amount !== undefined ? [] : rule.spots.filter((s) => !spare.has(s)), into = own.length ? own : rule.spots
    let most = rule.amount ?? Infinity
    for (const kind of kinds) {
      if (left[kind] <= 0 || !(rule.rest || rule.test(kind))) continue
      ruled.add(kind)
      const n = Math.min(left[kind], rule.stacks ? most * stack(kind) : most)
      if (n <= 0) break
      const put = n - settle(kind, n, into, one && !rule.rest && rule.amount === undefined, false, rule.amount === undefined)
      most -= rule.stacks ? slots(kind, put) : put
    }
  }
  // Things without a rule stay where they are, unless the chest is for something else.
  const claimed = new Set(rules.flatMap((r) => r.spots)), others = spots.filter((s) => !claimed.has(s.key)).map((s) => s.key)
  for (const kind of kinds) {
    for (const key of others) {
      const n = Math.min(left[kind], by.get(key)!.items[kind] ?? 0, room(key, kind, false))
      if (n > 0) give(key, kind, n, false)
    }
  }
  for (const kind of kinds) if (left[kind] > 0) {
    const n = settle(kind, left[kind], others, false)
    if (n <= 0) continue
    if (ruled.has(kind)) add(astray, kind, n)
    // No room where it belongs: anywhere, rather than nowhere.
    settle(kind, n, spots.map((s) => s.key), false, true)
  }
  return { target, astray }
}

// ---------- the way ----------

export interface Stop { key: string; take: Count; put: Count }
interface Place { x: number; y: number; z: number }

/**
 * The chests to go to one after the other, and what to take and put at each: things first come out, then go in, so that it
 * also works when all are full. `room` is how many slots may be carried. A stop at a time, as there may be many.
 */
export function* routing(spots: Spot[], target: Record<string, Count>, carried: Count, room: number, from: Place, stack: (kind: string) => number): Generator<Stop, boolean> {
  const now = new Map(spots.map((s) => [s.key, { ...s.items }])), hand = { ...carried }
  const slots = (c: Count) => Object.keys(c).reduce((n, k) => n + Math.ceil(c[k] / stack(k)), 0)
  const visit = (s: Spot, dry: boolean): { take: Count; put: Count; worth: number } => {
    const has = dry ? { ...now.get(s.key)! } : now.get(s.key)!, mine = dry ? { ...hand } : hand, want = target[s.key] ?? {}
    const take: Count = {}, put: Count = {}
    let worth = 0
    const move = (a: Count, b: Count, note: Count, k: string, n: number) => { a[k] -= n; if (a[k] <= 0) delete a[k]; add(b, k, n); add(note, k, n) }
    const puts = () => {
      let blocked = false
      for (const k of Object.keys(mine)) {
        const lacks = Math.min(mine[k], (want[k] ?? 0) - (has[k] ?? 0))
        if (lacks <= 0) continue
        const fits = (s.size - slots(has)) * stack(k) + Math.ceil((has[k] ?? 0) / stack(k)) * stack(k) - (has[k] ?? 0)
        const n = Math.min(lacks, fits)
        if (n < lacks) blocked = true
        if (n > 0) { move(mine, has, put, k, n); worth += 1 + n / stack(k) }
      }
      return blocked
    }
    /** One stack of what does not belong here. */
    const takes = (limit: number) => {
      for (const k of Object.keys(has)) {
        const over = has[k] - (want[k] ?? 0)
        if (over <= 0) continue
        // Down to the edge of a stack first, so that a slot gets free.
        const n = Math.min(over, stack(k), has[k] % stack(k) || stack(k)), after = { ...mine }
        add(after, k, n)
        if (slots(after) > limit) continue
        move(has, mine, take, k, n)
        worth += n / stack(k)
        return true
      }
      return false
    }
    while (puts() && takes(room));
    // One slot stays free, to change things when a chest is full.
    while (takes(room - 1));
    puts()
    return { take, put, worth }
  }
  let at = from
  const rest = () => spots.some((s) => Object.keys({ ...now.get(s.key), ...target[s.key] }).some((k) => (now.get(s.key)![k] ?? 0) !== (target[s.key]?.[k] ?? 0)))
  for (let i = 0; i < spots.length * 40 && rest(); i++) {
    let best: Spot | null = null, most = 0
    for (const s of spots) {
      const { worth } = visit(s, true), value = worth / (5 + Math.hypot(s.x - at.x, (s.y - at.y) * 2, s.z - at.z))
      if (value > most) { most = value; best = s }
    }
    if (!best) break
    const { take, put } = visit(best, false)
    yield { key: best.key, take, put }
    at = best
  }
  return !rest()
}
/** All of it at once. `done` is false when something does not get where it should. */
export function route(...how: Parameters<typeof routing>) {
  const stops: Stop[] = [], way = routing(...how)
  for (;;) { const { value, done } = way.next(); if (done) return { stops, done: value as boolean }; stops.push(value as Stop) }
}
