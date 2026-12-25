// A small stand-in for the game, with what the jobs use of it: blocks, chests, furnaces, an inventory and time. Walking
// is only a matter of distance here, so it tests what jobs decide, not how they move. A run can be cut off at any tick,
// as when the player stops a script or the game is closed.
import { registerHooks } from 'node:module'
import type { Recipe } from '../../main/resources/psychomode/scripts/plan.ts'

type Pos = { x: number; y: number; z: number }
type Stack = { id: string; count: number; durability?: number; name?: string; kept?: string }
interface Box { type: string; size: number; slots: (Stack | null)[]; fire: number; heat: number }

// Each run of a script gets its libraries anew, as in the game.
registerHooks({
  resolve(specifier, context, next) {
    const run = context.parentURL?.match(/\?run=\d+$/)?.[0]
    const found = next(specifier, context)
    return run && found.url.startsWith('file:') && !found.url.includes('?') ? { ...found, url: found.url + run } : found
  },
})
const SCRIPTS = new URL('../../main/resources/psychomode/scripts/', import.meta.url)
let runs = 0

const wood = ['oak', 'birch']
const r = (id: string, count: number, how: 'crafting' | 'smelting', ...takes: [string | string[], number][]): Recipe =>
  ({ id, count, at: how === 'smelting' ? 'furnace' : takes.reduce((n, t) => n + t[1], 0) > 4 || takes.some((t) => t[1] === 3) ? 'crafting_table' : null, ingredients: takes.map(([any, count]) => ({ any: [any].flat(), count })) })
const planks = wood.map((w) => `${w}_planks`), logs = wood.map((w) => `${w}_log`)
export const RECIPES: Recipe[] = [
  ...wood.flatMap((w) => [r(`${w}_planks`, 4, 'crafting', [`${w}_log`, 1]), r(`${w}_stairs`, 4, 'crafting', [`${w}_planks`, 6]), r(`${w}_door`, 3, 'crafting', [`${w}_planks`, 6])]),
  r('stick', 4, 'crafting', [planks, 2]), r('chest', 1, 'crafting', [planks, 8]), r('crafting_table', 1, 'crafting', [planks, 4]), r('furnace', 1, 'crafting', ['cobblestone', 8]),
  r('iron_ingot', 9, 'crafting', ['iron_block', 1]), r('iron_ingot', 1, 'crafting', ['iron_nugget', 9]), r('iron_ingot', 1, 'smelting', [['raw_iron', 'iron_ore'], 1]),
  r('iron_block', 1, 'crafting', ['iron_ingot', 9]), r('iron_nugget', 9, 'crafting', ['iron_ingot', 1]), r('iron_nugget', 1, 'smelting', [['iron_pickaxe', 'iron_sword'], 1]),
  r('hopper', 1, 'crafting', ['iron_ingot', 5], ['chest', 1]), r('lantern', 1, 'crafting', ['iron_nugget', 8], ['torch', 1]), r('torch', 4, 'crafting', [['coal', 'charcoal'], 1], ['stick', 1]),
  r('coal', 9, 'crafting', ['coal_block', 1]), r('coal_block', 1, 'crafting', ['coal', 9]), r('charcoal', 1, 'smelting', [logs, 1]),
  r('glass', 1, 'smelting', ['sand', 1]), r('glass_pane', 16, 'crafting', ['glass', 6]), r('stone', 1, 'smelting', ['cobblestone', 1]), r('smooth_stone', 1, 'smelting', ['stone', 1]),
  r('stone_slab', 6, 'crafting', ['stone', 3]), r('stone_pickaxe', 1, 'crafting', ['cobblestone', 3], ['stick', 2]), r('wooden_pickaxe', 1, 'crafting', [planks, 3], ['stick', 2]),
  r('stone_shovel', 1, 'crafting', ['cobblestone', 1], ['stick', 2]), r('wooden_shovel', 1, 'crafting', [planks, 1], ['stick', 2]), r('wooden_axe', 1, 'crafting', [planks, 3], ['stick', 2]), r('stone_axe', 1, 'crafting', ['cobblestone', 3], ['stick', 2]),
  r('cooked_beef', 1, 'smelting', ['beef', 1]), r('cooked_porkchop', 1, 'smelting', ['porkchop', 1]), r('bread', 1, 'crafting', ['wheat', 3]),
  r('white_bed', 1, 'crafting', ['white_wool', 3], [planks, 3]), r('white_wool', 1, 'crafting', ['string', 4]), r('observer', 1, 'crafting', ['cobblestone', 6], ['redstone', 2], ['quartz', 1]),
]
const ITEMS = new Set(RECIPES.flatMap((x) => [x.id, ...x.ingredients.flatMap((i) => i.any)]).concat(['bread', 'dirt', 'emerald', 'iron_axe', 'iron_shovel', 'gravel', 'egg', 'diamond', 'wheat_seeds', 'rotten_flesh', 'cooked_beef', 'wheat', 'carrot']))
export const stackSize = (id: string) => !ITEMS.has(id) ? 0 : /_(pickaxe|sword|axe|shovel|bed)$/.test(id) ? 1 : id === 'egg' ? 16 : 64
const LASTS: Record<string, number> = { wooden_pickaxe: 59, stone_pickaxe: 131, iron_pickaxe: 250, wooden_shovel: 59, stone_shovel: 131, wooden_axe: 59, stone_axe: 131, iron_axe: 250 }
const DROPS: Record<string, string> = { stone: 'cobblestone', grass_block: 'dirt', coal_ore: 'coal' }
/** What grows, the item that plants it and what it gives when it is ripe; before that only the first. */
const CROPS: Record<string, [string, Record<string, number>]> = { wheat: ['wheat_seeds', { wheat: 1, wheat_seeds: 2 }], carrots: ['carrot', { carrot: 3 }] }
const FUEL: Record<string, number> = { coal: 1600, charcoal: 1600, coal_block: 16000, ...Object.fromEntries([...planks, ...logs].map((p) => [p, 300])) }

/** What goTo can be told; another option is an error, as in the game. */
const GO = ['within', 'touch', 'build', 'exact', 'sprint', 'dig', 'place', 'avoid', 'seconds']
const key = (p: Pos) => `${p.x} ${p.y} ${p.z}`
const cell = (x: number, y: number, z: number) => ((x + 512) * 1024 + z + 512) * 256 + y + 64
const far = (a: Pos, b: Pos) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const whole = (p: Pos) => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) })
const error = (name: string, message = name) => Object.assign(new Error(message), { name })
const matches = (names: string | string[], id: string) => [names].flat().some((n) => n.includes('*') ? new RegExp(`^${n.replaceAll('*', '.*')}$`).test(id) : n.split('[')[0] === id)

export class Game {
  time = 0
  /** Ticks at which the run is cut off. */
  cut = Infinity
  /** Tick at which the character dies, and where it comes back. */
  dies = Infinity
  spawn: Pos = { x: 10.5, y: 1, z: 8.5 }
  dead = false
  private mourners: ((at: Pos) => void)[] = []
  /** New options for the script, once something is so, as an agent sends them. */
  order: { when: () => boolean; to: Record<string, any> } | null = null
  private listeners: ((to: Record<string, any>) => void)[] = []
  /** By a number for each place, as they are looked at a lot. */
  blocks = new Map<number, string>()
  boxes = new Map<string, Box>()
  inventory: (Stack | null)[] = Array(41).fill(null)
  memory: Record<string, any> = {}
  me: Pos = { x: 0.5, y: 1, z: 0.5 }
  drops: (Pos & { id: number; item: Stack })[] = []
  /** Whether what is picked up is counted only a tick after it has left the ground, as it can be in the game. */
  countsLate = false
  /** Once, the first time `when` holds, the inventory is read without this item: a reading that lags behind. */
  flicker: { id: string; when: () => boolean } | null = null
  private timers: { every: number; from: number; fn: () => unknown }[] = []
  private picked = { at: -1, items: {} as Record<string, number> }
  /** What the server put in the inventory while a menu closed: the client hears of it with the next menu. */
  unseen: Record<string, number> = {}
  log: string[] = []
  status = ''
  /** How many crafts fail, and with what. */
  late = 0
  lateness = 'Refused'
  /** How many takes out of a slot tell one less than the server moved, and how many puts into one it undoes. */
  short = 0
  refused = 0
  /** How many puts of a slot move the things and tell that nothing went, as when the answer comes late. */
  silent = 0
  /** What a chest does not give up, as when another has taken it in the meantime. */
  stays = ''
  /** What a script gave back by `result`. */
  result: any
  /** What can be got at only under water. */
  wet: (p: Pos) => boolean = () => false
  /** Where no light of the sky gets to, and where no way leads. */
  dark: (p: Pos) => boolean = () => false
  closed: (p: Pos) => boolean = () => false
  /** What the player was asked, and which answer they give. */
  asked: string[] = []
  answer = 0
  walked = 0
  opened = 0
  /** What scripts told the agent. */
  told: string[] = []
  /** Which menus were opened, by place. */
  visited = new Set<string>()
  /** How often a way was looked for. */
  searches = 0
  /** How often it was allowed to dig its way through the ground. */
  dug = 0
  /** Nothing but what is remembered can be known of the world. */
  away = false
  /** Where something was broken or put down. */
  touched = new Set<string>()
  private open: Box | null = null
  private next = 1
  private cutOff: () => void = () => {}
  private walls = Infinity

  // ---------- setting up ----------

  set(x: number, y: number, z: number, block: string) { this.blocks.set(cell(x, y, z), block) }
  fill(a: Pos, b: Pos, block: string) { for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) for (let z = a.z; z <= b.z; z++) this.set(x, y, z, block) }
  box(x: number, y: number, z: number, block: string, items: Record<string, number> = {}) {
    const type = block.split('[')[0]
    this.set(x, y, z, block)
    const b: Box = { type, size: type === 'furnace' ? 3 : block.includes('type=left') ? 54 : 27, slots: [], fire: 0, heat: 0 }
    b.slots = Array(b.size).fill(null)
    for (const [id, n] of Object.entries(items)) this.into(b.slots, id, n)
    this.boxes.set(key({ x, y, z }), b)
    return b
  }
  give(id: string, n: number) { return this.into(this.inventory, id, n, 36) }
  private into(slots: (Stack | null)[], id: string, n: number, end = slots.length, mark: Pick<Stack, 'name' | 'kept'> = {}) {
    const most = stackSize(id)
    for (let i = 0; i < end && n > 0; i++) { const s = slots[i]; if (s?.id === id && s.kept === mark.kept && s.name === mark.name && s.count < most) { const k = Math.min(n, most - s.count); s.count += k; n -= k } }
    for (let i = 0; i < end && n > 0; i++) if (!slots[i]) { const k = Math.min(n, most); slots[i] = { id, count: k, ...mark, ...(LASTS[id] && { durability: LASTS[id] }) }; n -= k }
    return n
  }
  /** With `plain`, only what has no `kept`: what crafting and furnaces take. */
  private outOf(slots: (Stack | null)[], id: string, n: number, end = slots.length, plain = false) {
    let got = 0
    for (let i = 0; i < end && got < n; i++) { const s = slots[i]; if (s?.id !== id || plain && s.kept) continue; const k = Math.min(n - got, s.count); got += k; if (!(s.count -= k)) slots[i] = null }
    return got
  }
  count(id: string | string[], slots = this.inventory.slice(0, 36)) { return slots.reduce((n, s) => n + (s && matches(id, s.id) ? s.count : 0), 0) }
  /** Moves stacks of an item as they are, and returns how many went. */
  private move(from: (Stack | null)[], to: (Stack | null)[], id: string, n: number, end = to.length) {
    let went = 0
    for (let i = 0; i < from.length && went < n; i++) {
      const s = from[i]
      if (s?.id !== id) continue
      const k = Math.min(n - went, s.count), got = k - this.into(to, id, k, end, { ...(s.name && { name: s.name }), ...(s.kept && { kept: s.kept }) })
      went += got
      if (!(s.count -= got)) from[i] = null
    }
    return went
  }
  private usable(id: string | string[]) { return this.inventory.slice(0, 36).reduce((n, s) => n + (s && matches(id, s.id) && !s.kept ? s.count : 0), 0) }
  /** Carries a stack that somebody has named. */
  named(id: string, n: number, name = 'mine') { this.inventory[this.inventory.findIndex((s) => !s)] = { id, count: n, name, kept: 'named' } }
  /** Everything there is, wherever it is. */
  all() {
    const out: Record<string, number> = {}
    for (const s of [...this.inventory, ...[...this.boxes.values()].flatMap((b) => b.slots), ...this.drops.map((d) => d.item)]) if (s) out[s.id] = (out[s.id] ?? 0) + s.count
    return out
  }
  stored() {
    const out: Record<string, number> = {}
    for (const b of this.boxes.values()) if (b.type !== 'furnace') for (const s of b.slots) if (s) out[s.id] = (out[s.id] ?? 0) + s.count
    return out
  }

  // ---------- time ----------

  private pass(ticks: number) {
    for (let i = 0; i < ticks; i++) {
      this.time++
      for (const t of this.timers) if ((this.time - t.from) % t.every === 0) t.fn()
      for (const b of this.boxes.values()) if (b.type === 'furnace') this.cook(b)
      if (this.time >= this.dies) this.die()
      if (this.order?.when()) {
        const { to } = this.order
        this.order = null
        queueMicrotask(() => this.listeners.forEach((f) => f(to)))
      }
      if (this.time >= this.cut) return this.cutOff()
    }
  }
  /** Lets everything that was planted get ripe. */
  grow() { for (const [k, b] of this.blocks) if (CROPS[b.split('[')[0]]) this.blocks.set(k, `${b.split('[')[0]}[age=7]`) }
  private die() {
    this.dies = Infinity
    this.dead = true
    this.open = null
    this.log.push(`${String(this.time).padStart(6)} *** dies`)
    this.inventory.forEach((s, i) => { if (s) this.drops.push({ ...whole(this.me), id: this.next++, item: s }); this.inventory[i] = null })
    for (const f of this.mourners) f({ ...this.me })
  }
  private cook(b: Box) {
    if (b.fire > 0) b.fire--
    const [raw, fuel, out] = b.slots, recipe = raw && RECIPES.find((x) => x.at === 'furnace' && x.ingredients[0].any.includes(raw.id))
    if (!recipe || out && (out.id !== recipe.id || out.count >= 64)) { b.heat = 0; return }
    if (!b.fire) {
      if (!fuel || !FUEL[fuel.id]) { b.heat = 0; return }
      b.fire = FUEL[fuel.id]
      if (!--fuel.count) b.slots[1] = null
    }
    if (++b.heat < 200) return
    b.heat = 0
    if (!--raw!.count) b.slots[0] = null
    if (out) out.count++
    else b.slots[2] = { id: recipe.id, count: 1 }
  }
  /** Something that takes time; when the run is cut off it never comes back. */
  private async takes<T>(ticks: number, fn: () => T, idle = false): Promise<T> {
    if (this.time >= this.cut) return new Promise(() => {})
    this.pass(ticks)
    if (this.dead && !idle && this.time < this.cut) throw error('Died')
    if (this.time >= this.cut) return new Promise(() => {})
    if (this.time > this.walls) throw new Error(`still not done after ${this.time} ticks: ${this.status}`)
    await null
    return fn()
  }

  // ---------- the world ----------

  at(p: Pos) { return this.look(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) }
  private look(x: number, y: number, z: number) { return this.blocks.get(cell(x, y, z)) ?? (y < 0 ? 'bedrock' : 'air') }
  private free = (p: Pos) => this.at(p) === 'air' || this.at(p).split('[')[0] in CROPS
  private exposed(p: Pos) { return [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([x, y, z]) => this.free({ x: p.x + x, y: p.y + y, z: p.z + z })) }
  private stand(to: Pos, reach: number) {
    let best: Pos | null = null, least = Infinity
    const c = whole(to), n = Math.ceil(reach)
    for (let x = c.x - n; x <= c.x + n; x++) for (let y = c.y - n; y <= c.y + n; y++) for (let z = c.z - n; z <= c.z + n; z++) {
      const p = { x, y, z }
      if (far(p, c) > reach || !this.free(p) || !this.free({ x, y: y + 1, z }) || this.free({ x, y: y - 1, z })) continue
      const d = far({ x: x + 0.5, y, z: z + 0.5 }, this.me)
      if (d < least) { least = d; best = { x: x + 0.5, y, z: z + 0.5 } }
    }
    return best && { at: best, far: least }
  }
  private near(p: Pos, reach = 5.2) { return far({ x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 }, { ...this.me, y: this.me.y + 1.6 }) <= reach }
  private collect() {
    this.drops = this.drops.filter((d) => {
      if (far(d, this.me) > 2.2) return true
      const before = d.item.count
      d.item.count = this.give(d.item.id, before)
      if (this.picked.at !== this.time) this.picked = { at: this.time, items: {} }
      this.picked.items[d.item.id] = (this.picked.items[d.item.id] ?? 0) + before - d.item.count
      return d.item.count > 0
    })
  }

  private globals(args: Record<string, any>) {
    const game = this
    const stackOut = (s: Stack | null, slot: number) => s ? [{ ...s, slot }] : []
    const place = async (at: Pos, block: string) => game.takes(4, () => {
      const id = block.split('[')[0], p = whole(at)
      if (!game.near(p)) throw error('Unreachable')
      const crop = CROPS[id]
      if (game.at(p) !== 'air' || (crop ? game.at({ ...p, y: p.y - 1 }) !== 'farmland' : key(whole(game.me)) === key(p))) throw error('Refused')
      if (!game.outOf(game.inventory, crop?.[0] ?? id, 1, 36)) throw error('NoItem')
      if (id === 'furnace' || id === 'chest') game.box(p.x, p.y, p.z, id === 'chest' ? 'chest[type=single]' : id)
      else game.set(p.x, p.y, p.z, crop ? `${id}[age=0]` : id)
      game.touched.add(key(p))
      return true
    })
    return {
      args,
      result: (value: any) => { game.result = value },
      ticks: () => game.time,
      every: (n: number, fn: () => unknown) => { const t = { every: n, from: game.time, fn }; game.timers.push(t); return () => { game.timers = game.timers.filter((x) => x !== t) } },
      tick: (n = 1) => game.takes(n, () => { if (!game.dead) game.collect(); return game.time }, true),
      until: async (test: () => any, n = Infinity) => { const from = game.time; while (true) { const v = await test(); if (v) return v; if (game.time - from >= n) return null; await game.takes(1, () => 0, true) } },
      on: (event: string, f: (value: any) => void) => { if (event === 'death') game.mourners.push(f); if (event === 'retarget') game.listeners.push(f); return () => {} },
      region: (a: Pos, b: Pos) => {
        const size = { x: b.x - a.x + 1, y: b.y - a.y + 1, z: b.z - a.z + 1 }, palette: string[] = [], index = new Map<string, number>(), data = new Int32Array(size.x * size.y * size.z)
        for (let y = 0, i = 0; y < size.y; y++) for (let z = 0; z < size.z; z++) for (let x = 0; x < size.x; x++, i++) {
          const s = game.look(a.x + x, a.y + y, a.z + z)
          let n = index.get(s)
          if (n === undefined) { index.set(s, n = palette.length); palette.push(s) }
          data[i] = n
        }
        return { min: a, size, palette, data }
      },
      memory: {
        get: (k?: string, other?: any) => structuredClone(k === undefined ? game.memory : game.memory[k] ?? other),
        set: (k: string, v?: any) => { if (game.time >= game.cut) return; if (v === undefined) delete game.memory[k]; else game.memory[k] = JSON.parse(JSON.stringify(v)) },
      },
      player: {
        state: () => ({ ...game.me, at: whole(game.me), yaw: 0, pitch: 0, health: 20, food: 20, dead: game.dead, dimension: 'overworld', sneaking: false }),
        pos: () => ({ ...game.me }),
        target: () => null,
        respawn: () => { game.dead = false; game.me = { ...game.spawn } },
        goTo: async (to: any, o: any = {}) => {
          for (const k in o) if (!GO.includes(k)) throw new TypeError(`player.goTo: there is no option "${k}"`)
          const all = [to].flat().map((t: any) => t.y === undefined ? { ...t, y: 1 } : t)
          game.searches++
          if (o.dig?.includes?.('dirt')) game.dug++
          const found = all.filter((t: Pos) => !game.closed(t)).map((t: Pos) => game.stand(t, o.within ?? (o.touch || o.build ? 3 : 1.5))).filter((s: any) => !!s).sort((a: any, b: any) => a.far - b.far)[0] as { at: Pos; far: number } | undefined
          if (!found && o.dig?.includes?.('dirt') && all.length) {
            // A shaft down to the nearest.
            const t = whole(all.sort((a: Pos, b: Pos) => far(a, game.me) - far(b, game.me))[0])
            return game.takes(60, () => { for (let y = t.y + 1; !game.free({ ...t, y }); y++) game.set(t.x, y, t.z, 'air'); game.me = { x: t.x + 0.5, y: t.y + 1, z: t.z + 0.5 }; game.collect(); return { ...game.me, placed: [], mined: 1, built: 0 } })
          }
          if (!found) return game.takes(5, () => { throw error('NoPath') })
          return game.takes(Math.ceil(found.far / 0.25), () => { game.walked += found.far; game.me = found.at; game.collect(); return { ...found.at, placed: [], mined: 0, built: 0 } })
        },
        interact: (at: Pos) => game.takes(6, () => {
          const b = game.boxes.get(key(whole(at)))
          if (!game.near(at)) throw error('Unreachable')
          if (!b) throw error('NoMenu')
          game.open = b
          game.opened++
          for (const id in game.unseen) game.give(id, game.unseen[id])
          game.unseen = {}
          game.visited.add(key(whole(at)))
          return true
        }),
        mine: (at: Pos, o: { drop?: boolean } = {}) => game.takes(10, () => {
          const p = whole(at), state = game.at(p), id = state.split('[')[0], b = game.boxes.get(key(p)), tool = /stone|furnace|_ore$/.test(id) && game.inventory.find((s) => s?.id.endsWith('_pickaxe') && s.durability! > 2), hard = /stone|furnace|_ore$/.test(id) && !tool
          if (!game.near(p)) throw error('Unreachable')
          if (hard && o.drop) throw error('NoTool')
          if (tool) tool.durability!--
          game.set(p.x, p.y, p.z, 'air')
          game.touched.add(key(p))
          game.boxes.delete(key(p))
          // What drops falls down.
          let floor = p.y
          while (floor > 0 && game.free({ ...p, y: floor - 1 })) floor--
          const crop = CROPS[id], gives = crop ? Object.entries(state.includes('age=7') ? crop[1] : { [crop[0]]: 1 }).map(([id, count]) => ({ id, count })) : [hard ? null : { id: DROPS[id] ?? id, count: 1 }]
          for (const s of [...gives, ...(b?.slots ?? [])]) if (s) game.drops.push({ ...p, y: floor, id: game.next++, item: s })
          return id
        }),
        place,
        build: async (cells: (Pos & { state: string })[]) => {
          let placed = 0
          for (const c of cells) try { await place(c, c.state); placed++ } catch (e: any) { if (!['Unreachable', 'Refused', 'NoItem'].includes(e.name)) throw e }
          return { placed, left: cells.length - placed, total: cells.length, missing: [], refused: [] }
        },
        look: () => game.takes(3, () => true),
        eat: () => game.takes(1, () => false),
      },
      inventory: {
        items: () => {
          const gone = game.flicker?.when() ? game.flicker.id : ''
          if (gone) game.flicker = null
          return game.inventory.slice(0, 36).flatMap(stackOut).filter((s) => s.id !== gone)
        },
        worn: () => game.inventory.flatMap((s, i) => i < 36 ? [] : stackOut(s, i)),
        count: (id: string | string[], o: { plain?: boolean } = {}) => (o.plain ? game.usable(id) : game.count(id)) - (game.countsLate && game.picked.at === game.time ? Object.entries(game.picked.items).reduce((n, [i, k]) => n + (matches(id, i) ? k : 0), 0) : 0),
        free: () => game.inventory.slice(0, 36).filter((s) => !s).length,
        about: (id: string) => { if (!stackSize(id)) throw error('Error', `no item ${id}`); return { id, stack: stackSize(id), durability: LASTS[id], tags: [], ...(/^(bread|cooked_beef|rotten_flesh)$/.test(id) && { food: 5 }), ...(/planks|_log|stone$|glass|dirt|gravel|stairs/.test(id) && { block: id }) } },
        recipes: (id: string) => RECIPES.filter((x) => id === '*' || x.id === id),
        craft: (id: string, count = 1) => game.takes(3, () => { if (game.late > 0) { game.late--; throw error(game.lateness) } return game.craft(id, count) }).then((n) => game.takes(Math.ceil(n / 64) * 4, () => n)),
      },
      container: {
        state: () => game.open && { type: game.open.type, title: '', size: game.open.size, burning: game.open.fire > 0, items: game.open.slots.flatMap(stackOut) },
        close: () => { game.open = null },
        take: (what: string | number, n = Infinity) => {
          if (!game.open) throw error('NoMenu')
          const b = game.open
          if (typeof what === 'number') return game.takes(1, () => {
            const s = b.slots[what]
            if (!s || s.id === game.stays) return 0
            const k = Math.min(n, s.count), got = k - game.into(game.inventory, s.id, k, 36, { ...(s.name && { name: s.name }), ...(s.kept && { kept: s.kept }) })
            if (!(s.count -= got)) b.slots[what] = null
            return game.short > 0 && got ? (game.short--, got - 1) : got
          })
          const id = what
          return game.takes(Math.max(1, Math.ceil(Math.min(n, 6400) / 64)), () => id === game.stays ? 0 : game.move(b.slots, game.inventory, id, n, 36))
        },
        put: (what: string | number, n = Infinity, o: { slot?: number } = {}) => {
          if (!game.open) throw error('NoMenu')
          const b = game.open
          if (typeof what === 'number') return game.takes(1, () => {
            const s = game.inventory[what]
            if (!s) return 0
            const k = Math.min(n, s.count), got = k - game.into(b.slots, s.id, k, b.slots.length, { ...(s.name && { name: s.name }), ...(s.kept && { kept: s.kept }) })
            if (!(s.count -= got)) game.inventory[what] = null
            if (game.silent > 0 && got) { game.silent--; return 0 }
            return got
          })
          const id = what
          return game.takes(Math.max(1, Math.ceil(Math.min(n, 6400) / 64)), () => {
            const burns = b.type === 'furnace', k = Math.min(n, burns ? game.usable(id) : game.count(id))
            if (k <= 0) return 0
            if (o.slot === undefined && !burns) return game.move(game.inventory, b.slots, id, k)
            if (o.slot === undefined) { const left = game.into(b.slots, id, k); return game.outOf(game.inventory, id, k - left, 36, true) }
            if (game.refused > 0) { game.refused--; return Math.min(k, 64) }
            const s = b.slots[o.slot], fits = !s ? stackSize(id) : s.id === id ? stackSize(id) - s.count : 0, m = Math.min(k, fits)
            if (m > 0) { if (s) s.count += m; else b.slots[o.slot] = { id, count: m } }
            return game.outOf(game.inventory, id, m, 36, true)
          })
        },
      },
      world: {
        block: (p: Pos) => game.at(p).split('[')[0],
        state: (p: Pos) => { const b = game.boxes.get(key(whole(p))); return b?.type === 'furnace' ? `furnace[lit=${b.fire > 0}]` : game.at(p) },
        is: (p: Pos, names: string | string[]) => matches(names, game.at(p).split('[')[0]),
        loaded: () => !game.away,
        light: (p: Pos) => ({ block: 0, sky: game.dark(whole(p)) ? 0 : 15 }),
        sees: (p: Pos) => game.exposed(whole(p)),
        find: async (names: string | string[], o: any = {}) => {
          const out: any[] = [], from = whole(o.near ?? game.me)
          for (const [c, state] of game.blocks) {
            const xz = Math.floor(c / 256), p = { x: Math.floor(xz / 1024) - 512, y: c % 256 - 64, z: xz % 1024 - 512 }, block = state.split('[')[0]
            if (matches(names, block) && far(p, from) <= (o.range ?? 48) && (!o.open || game.exposed(p))) out.push({ ...p, block, state, distance: far(p, from), ...(o.open && { sky: game.dark(p) ? 0 : 15, dry: !game.wet(p) }) })
          }
          return out.sort((a, b) => a.distance - b.distance).slice(0, o.limit ?? 16)
        },
        entities: () => game.drops.filter((d) => far(d, game.me) < 32).map((d) => ({ ...d, type: 'item', uuid: `${d.id}`, motion: { x: 0, y: 0, z: 0 }, distance: far(d, game.me) })).sort((a, b) => a.distance - b.distance),
        settled: async () => true,
        entity: (e: { id: number }) => game.drops.find((d) => d.id === e.id) ?? null,
      },
      places: {
        allows: (p: Pos, use: string) => {
          const c = whole(p), here = (game.memory.areas ?? []).filter((a: any) => c.x >= a.from.x && c.x <= a.to.x && c.y >= a.from.y && c.y <= a.to.y && c.z >= a.from.z && c.z <= a.to.z).map((a: any) => a.use)
          return here.includes(use) && !here.includes('keep out')
        },
      },
      agent: { tell: (text: string) => { game.told.push(text) } },
      schematic: { files: () => [], placements: () => [] },
      scripts: { list: () => [], run: () => '', stop: () => true },
      ui: { status: (s: string) => { if (s !== game.status) game.log.push(`${String(game.time).padStart(6)} ${s}`); game.status = s }, toast: () => {}, message: () => {}, clear: () => {}, highlight: () => {}, ask: async (q: string, answers: string[]) => { game.asked.push(q); return answers[game.answer] } },
    }
  }

  private beside(block: string) {
    const { x, y, z } = whole(this.me)
    for (let a = x - 5; a <= x + 5; a++) for (let b = y - 3; b <= y + 5; b++) for (let c = z - 5; c <= z + 5; c++) if (this.look(a, b, c) === block && this.near({ x: a, y: b, z: c })) return true
    return false
  }
  private craft(id: string, count: number) {
    let made = 0
    while (made < count) {
      const all = RECIPES.filter((x) => x.id === id && x.at !== 'furnace')
      const can = all.find((x) => {
        const left: Record<string, number> = {}
        return x.ingredients.every((i) => { let need = i.count; for (const a of i.any) { const k = Math.min(need, this.usable(a) - (left[a] ?? 0)); left[a] = (left[a] ?? 0) + k; need -= k } return need <= 0 })
      })
      if (!can) {
        if (made) return made
        throw error(all.length ? 'NoItem' : 'NoRecipe', `not enough to craft ${id}`)
      }
      if (can.at && !this.beside('crafting_table')) throw error('NoTable')
      for (const i of can.ingredients) { let need = i.count; for (const a of i.any) need -= this.outOf(this.inventory, a, need, 36, true) }
      const left = this.give(id, can.count)
      if (left) this.drops.push({ ...whole(this.me), id: this.next++, item: { id, count: left } })
      made += can.count
    }
    return made
  }

  /** Runs a script to its end, or until it is cut off after so many ticks. False when it was. */
  async run(script: string, args: Record<string, any>, ticks = Infinity) {
    this.open = null
    this.mourners = []
    this.timers = []
    this.cut = this.time + ticks
    this.walls = this.time + 40_000
    this.log.push(`------ ${script}`)
    const real = Date.now, begun = 1_700_000_000_000
    Date.now = () => begun + this.time * 50
    Object.assign(globalThis, this.globals(args))
    const quiet = { log: console.log, warn: console.warn }
    console.log = (...all) => { this.log.push(all.join(' ')) }
    console.warn = (...all) => { this.log.push(`! ${all.join(' ')}`) }
    try {
      const off = new Promise<false>((done) => { this.cutOff = () => done(false) })
      return await Promise.race([import(`${new URL(script, SCRIPTS)}?run=${++runs}`).then(() => true as const), off])
    } finally {
      this.cut = Math.min(this.cut, ticks === Infinity ? Infinity : this.time)
      Date.now = real
      Object.assign(console, quiet)
    }
  }
}

/** Numbers that look random and are the same each time. */
export function dice(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
