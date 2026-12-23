// @library
// Works out how to get things from what there is: what to take, gather, buy, smelt and craft, in which order, and what is
// missing. It never asks the game anything, so it also runs outside of it; base.ts gives it the recipes and the stock.

export type Count = Record<string, number>
/** `at` is the block it is made at: none, a crafting_table or a furnace; others are not used. */
export interface Recipe {
  id: string; count: number; at: string | null
  ingredients: { any: string[]; count: number }[]
}
export interface Sources {
  recipes(id: string): Recipe[]
  /** How many could be gathered at most, and how much work one is; null when it can't be. */
  gather?(id: string): { most: number; work: number } | null
  /** What a villager takes for it, how many he gives for that, and how often; null when none sells it. */
  buy?(id: string): { cost: Count; count: number; most: number } | null
  /** Found in nature: when it is missing it is the thing to bring, whatever recipe there is for it. */
  natural?(id: string): boolean
  /** Whether it may be used up to make something else; tools and full boxes may not. */
  usable?(id: string): boolean
}
export interface Step { do: 'gather' | 'buy' | 'smelt' | 'craft'; id: string; count: number; uses: Count; table: boolean }
/** `take` comes out of what there is, `missing` is what nothing gives, `short` which of the needs are not met for it. */
export interface Plan { take: Count; steps: Step[]; missing: Count; short: Count }

/** How many things of 200 ticks each a fuel cooks. */
export const FUELS: Count = { coal: 8, charcoal: 8, coal_block: 80, dried_kelp_block: 20, blaze_rod: 12 }
/** What else burns when there is none of these, three for two things: also to make the first charcoal. */
const WOOD = ['oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak', 'mangrove', 'cherry', 'pale_oak', 'poplar', 'bamboo'].map((w) => `${w}_planks`)

const MISSING = 1000, NEVER = 1e9
const smelts = (r: Recipe) => r.at === 'furnace', crafts = (r: Recipe) => !r.at || r.at === 'crafting_table'
const add = (to: Count, id: string, n: number) => { if (n) to[id] = (to[id] ?? 0) + n }
export const total = (c: Count) => Object.values(c).reduce((a, b) => a + b, 0)

/** A recipe from one kind of thing, back from which there is another: blocks and ingots. */
function packing(r: Recipe, recipes: (id: string) => Recipe[]) {
  return r.ingredients.length === 1 && r.ingredients[0].any.some((y) => recipes(y).some((back) => crafts(back) && back.ingredients.length === 1 && back.ingredients[0].any.includes(r.id)))
}

/** Whether a player asked for it would bring the thing itself, and not what it is made of. */
function basic(id: string, s: Sources) {
  if (s.natural?.(id) || id.endsWith('_wool') || id === 'leather') return true
  const all = s.recipes(id)
  return all.some(smelts) || !all.some((r) => crafts(r) && !(r.ingredients[0]?.count === 1 && packing(r, s.recipes)))
}

interface State { have: Count; made: Count; gathered: Count; bought: Count; take: Count; missing: Count; steps: Step[] }
const copy = (s: State): State => ({ have: { ...s.have }, made: { ...s.made }, gathered: { ...s.gathered }, bought: { ...s.bought }, take: { ...s.take }, missing: { ...s.missing }, steps: s.steps.slice() })

/** A way to get an item: `takes` has the numbers of the items that will do, and how many of them. */
interface Way { cost: number; count: number; takes: { any: number[]; count: number }[]; smelts: boolean; recipe?: Recipe }
interface Node { id: string; ways: Way[]; users: number[]; lack: number; dig: ReturnType<NonNullable<Sources['gather']>>; offer: ReturnType<NonNullable<Sources['buy']>> }

class Solver {
  state: State
  private s: Sources
  private nodes: Node[] = []
  private index = new Map<string, number>()
  /** What one more costs: out of the stock where there is some, and when it has to be got. */
  private prices: number[] = []
  private makes: number[] = []
  private stale = true

  constructor(have: Count, s: Sources) {
    this.s = s
    this.state = { have: { ...have }, made: {}, gathered: {}, bought: {}, take: {}, missing: {}, steps: [] }
    for (const id of ['coal', 'charcoal', ...WOOD]) this.node(id)
    this.link()
  }

  private there = (id: string) => (this.state.have[id] ?? 0) + (this.state.made[id] ?? 0)

  // ---------- what everything is made of ----------

  private fresh: number[] = []
  private node(id: string) {
    let i = this.index.get(id)
    if (i !== undefined) return i
    i = this.nodes.length
    this.index.set(id, i)
    this.nodes.push({ id, ways: [], users: [], lack: basic(id, this.s) ? MISSING : MISSING * 1e4, dig: this.s.gather?.(id) ?? null, offer: this.s.buy?.(id) ?? null })
    this.fresh.push(i)
    return i
  }

  /** Follows new items down to the last thing they could be made of. */
  private link() {
    while (this.fresh.length) {
      const i = this.fresh.pop()!, node = this.nodes[i]
      const way = (cost: number, count: number, takes: { any: string[]; count: number }[], burns: boolean, recipe?: Recipe) => {
        const own = takes.map((t) => ({ any: t.any.filter((a) => a !== node.id && (this.s.usable?.(a) ?? true)).map((a) => this.node(a)), count: t.count }))
        if (own.some((t) => !t.any.length)) return
        node.ways.push({ cost, count, takes: own, smelts: burns, recipe })
        for (const t of own) for (const a of t.any) if (!this.nodes[a].users.includes(i)) this.nodes[a].users.push(i)
        if (burns) for (const f of ['coal', 'charcoal', ...WOOD]) { const { users } = this.nodes[this.index.get(f)!]; if (!users.includes(i)) users.push(i) }
      }
      for (const r of this.s.recipes(node.id)) if (smelts(r) || crafts(r)) way(smelts(r) ? 1 : 0.05, r.count, r.ingredients, smelts(r), r)
      if (node.offer) way(5 * node.offer.count, node.offer.count, Object.entries(node.offer.cost).map(([c, count]) => ({ any: [c], count })), false)
      this.stale = true
    }
  }

  // ---------- prices ----------

  private left(node: Node) { return node.dig ? node.dig.most - (this.state.gathered[node.id] ?? 0) : 0 }
  private offers(node: Node) { return node.offer ? node.offer.most - (this.state.bought[node.id] ?? 0) : 0 }

  private least(any: number[], banned: number[], prices = this.prices) {
    let least = NEVER, best = -1
    for (const a of any) if (prices[a] < least && !banned.includes(a)) { least = prices[a]; best = a }
    return { cost: least, best }
  }
  private sum(any: number[], banned: number[]) {
    let n = 0
    for (const a of any) if (!banned.includes(a)) n += this.there(this.nodes[a].id)
    return n
  }
  /**
   * What so many of any of these cost. When the stock is not enough, all of them count as made: with a part of them for
   * nothing, ingots from nuggets from ingots would get cheaper with every round.
   */
  private worth(any: number[], count: number, banned: number[]) {
    return count * this.least(any, banned, count === 1 || this.sum(any, banned) >= count ? this.prices : this.makes).cost
  }
  /** The cheapest thing to burn, and how many things one cooks. */
  private burn(banned: number[]) {
    const coals = [this.index.get('coal')!, this.index.get('charcoal')!], woods = WOOD.map((w) => this.index.get(w)!)
    const coal = this.least(coals, banned).cost / 8, wood = this.least(woods, banned).cost / 1.5
    return coal <= wood ? { any: coals, each: 8, cost: coal } : { any: woods, each: 1.5, cost: wood }
  }

  /** The cheapest way to one more of it when there is none; without one it is to be brought, or gathered. */
  private route(i: number, banned: number[]) {
    const node = this.nodes[i], dig = this.left(node) > 0
    let cost = dig ? Math.min(node.dig!.work, node.lack) : node.lack, best: Way | null = null
    for (const way of node.ways) {
      if (!way.recipe && this.offers(node) <= 0) continue
      let c = way.cost
      for (const t of way.takes) {
        c += this.worth(t.any, t.count, banned)
        if (c >= cost * way.count) break
      }
      if (c >= cost * way.count) continue
      if (way.smelts) c += way.count * this.burn(banned.includes(i) ? banned : [...banned, i]).cost
      if (c < cost * way.count) { cost = c / way.count; best = way }
    }
    return { cost, way: best, dig: dig && !best }
  }

  /** What one of each costs in work, by going over what a price changes until nothing gets cheaper. */
  private refresh() {
    if (!this.stale) return
    this.stale = false
    const { nodes } = this, n = nodes.length
    const queue: number[] = [], waits: boolean[] = []
    for (let i = 0; i < n; i++) {
      const there = this.there(nodes[i].id)
      this.prices[i] = there > 0 ? 0.01 + 0.01 / (1 + there) : NEVER
      this.makes[i] = NEVER
      waits[i] = true
      queue.push(i)
    }
    for (let k = 0; k < queue.length && k < n * 50; k++) {
      const i = queue[k]
      waits[i] = false
      const { cost } = this.route(i, [])
      if (cost >= this.makes[i] - 1e-6) continue
      this.makes[i] = cost
      if (this.there(nodes[i].id) <= 0) this.prices[i] = cost
      for (const u of nodes[i].users) if (!waits[u]) { waits[u] = true; queue.push(u) }
    }
  }

  // ---------- getting ----------

  /** Uses up so many of any of these, getting them first where there are not enough. */
  private obtain(any: number[], n: number, uses: Count, banned: number[]) {
    while (n > 0) {
      this.refresh()
      let { best } = this.least(any, banned)
      if (best < 0) {
        const { id } = this.nodes[any[0]]
        add(this.state.missing, id, n)
        add(uses, id, n)
        return
      }
      const { id } = this.nodes[best]
      const k = this.there(id) > 0 ? this.use(id, n) : this.get(best, n, banned)
      add(uses, id, k)
      n -= k
    }
  }

  /** What was made too much goes first. */
  private use(id: string, n: number) {
    const { made, have, take } = this.state
    const a = Math.min(n, made[id] ?? 0)
    if (a) made[id] -= a
    const b = Math.min(n - a, have[id] ?? 0)
    if (b) { have[id] -= b; add(take, id, b) }
    if (!this.there(id)) this.stale = true
    return a + b
  }

  /** Gets up to n of something there is none of, as many as one way gives. */
  private get(i: number, n: number, banned: number[]) {
    const { state } = this, node = this.nodes[i], { id } = node
    const { way, dig } = this.route(i, banned)
    if (dig) {
      const k = Math.min(n, this.left(node))
      add(state.gathered, id, k)
      if (this.left(node) <= 0) this.stale = true
      state.steps.push({ do: 'gather', id, count: k, uses: {}, table: false })
      return k
    }
    if (!way) { add(state.missing, id, n); return n }
    let sets = Math.ceil(n / way.count)
    // Only as many as what is there is enough for; the rest may be cheaper another way.
    const enough = Math.min(...way.takes.map((t) => Math.floor(this.sum(t.any, banned) / t.count)))
    if (enough > 0) sets = Math.min(sets, enough)
    const uses: Count = {}, inner = [...banned, i]
    if (!way.recipe) {
      sets = Math.min(sets, this.offers(node))
      add(state.bought, id, sets)
      if (this.offers(node) <= 0) this.stale = true
    }
    for (const t of way.takes) this.obtain(t.any, t.count * sets, uses, inner)
    if (way.smelts) this.fuel(sets, uses, inner)
    const made = sets * way.count, { recipe } = way
    state.steps.push({ do: !recipe ? 'buy' : way.smelts ? 'smelt' : 'craft', id, count: made, uses, table: recipe?.at === 'crafting_table' })
    if (made <= n) return made
    add(state.made, id, made - n)
    this.stale = true
    return n
  }

  private fuel(items: number, uses: Count, banned: number[]) {
    // Bigger fuels only where they are used up.
    for (const [id, each] of Object.entries(FUELS).sort((a, b) => b[1] - a[1])) {
      const k = Math.min(Math.floor(items / each), this.there(id))
      if (k < 1) continue
      add(uses, id, this.use(id, k))
      items -= k * each
    }
    if (items <= 0) return
    this.refresh()
    const { any, each } = this.burn(banned)
    this.obtain(any, Math.ceil(items / each), uses, banned)
  }

  /** Gets n of a thing that is needed itself; what is missing for it is left out of the state, but returned. */
  need(id: string, n: number) {
    const i = this.node(id)
    this.link()
    const before = copy(this.state), lacked = total(before.missing)
    const attempt = (n: number) => {
      this.state = copy(before)
      this.stale = true
      this.obtain([i], n, {}, [])
      return total(this.state.missing) <= lacked
    }
    if (attempt(n)) return { got: n, missing: {} }
    const missing: Count = {}
    for (const m in this.state.missing) add(missing, m, this.state.missing[m] - (before.missing[m] ?? 0))
    let lo = 0, hi = n, best = before
    // Mostly not even one can be made.
    for (let mid = 1; hi - lo > 1; mid = (lo + hi) >> 1) {
      if (attempt(mid)) { lo = mid; best = this.state } else hi = mid
    }
    this.state = best
    this.stale = true
    return { got: lo, missing }
  }
}

/** Steps that make the same are one, and each comes after those that make what it uses. */
export function order(steps: Step[]) {
  const all = new Map<string, Step>()
  for (const s of steps) {
    const key = `${s.do} ${s.id}`, one = all.get(key)
    if (!one) { all.set(key, { ...s, uses: { ...s.uses } }); continue }
    one.count += s.count
    for (const id in s.uses) add(one.uses, id, s.uses[id])
  }
  const out: Step[] = [], seen = new Set<Step>()
  const visit = (s: Step) => {
    if (seen.has(s)) return
    seen.add(s)
    for (const o of all.values()) if (o !== s && s.uses[o.id]) visit(o)
    out.push(s)
  }
  for (const s of all.values()) if (s.do === 'gather') visit(s)
  for (const s of all.values()) visit(s)
  return out
}

/** How to get what is needed. `pause` is called now and then, as big lists take a while. */
export async function plan(needs: Count, have: Count, sources: Sources, pause: () => unknown = () => {}): Promise<Plan> {
  const solver = new Solver(have, sources)
  const rest: Count = {}
  // What is there of the things themselves is not used up for others.
  for (const [id, n] of Object.entries(needs)) {
    const { have, take } = solver.state
    const k = Math.min(n, have[id] ?? 0)
    if (k) { have[id] -= k; add(take, id, k) }
    if (n > k) rest[id] = n - k
  }
  const missing: Count = {}, short: Count = {}
  for (const [id, n] of Object.entries(rest)) {
    const { got, missing: lacks } = solver.need(id, n)
    for (const m in lacks) add(missing, m, lacks[m])
    if (got < n) short[id] = n - got
    await pause()
  }
  return { take: solver.state.take, steps: order(solver.state.steps), missing, short }
}

// ---------- loads and stops ----------

/** Slots that items take, each kind for itself. */
export const slots = (items: Count, stack: (id: string) => number) => Object.entries(items).reduce((sum, [id, n]) => sum + Math.ceil(n / Math.max(1, stack(id))), 0)

/** As much of the items, in their order, as goes in so many slots. */
export function load(items: Count, room: number, stack: (id: string) => number) {
  const out: Count = {}
  for (const [id, n] of Object.entries(items)) {
    if (room <= 0) break
    const k = Math.min(n, room * stack(id))
    if (k <= 0) continue
    out[id] = k
    room -= Math.ceil(k / stack(id))
  }
  return out
}

interface Place { x: number; y: number; z: number }
export interface Box extends Place { items: Count }

/** The chests to go to for these items: few of them, and near ones rather than far ones. */
export function stops(items: Count, boxes: Box[], from: Place) {
  const left = { ...items }, out: { box: Box; take: Count }[] = []
  const rest = new Set(boxes)
  let at = from
  while (true) {
    let best: Box | null = null, most = 0
    for (const b of rest) {
      let worth = 0
      for (const id in left) if (left[id] > 0 && b.items[id] > 0) worth += b.items[id] >= left[id] ? 2 : 1
      worth /= 6 + Math.hypot(b.x - at.x, (b.y - at.y) * 2, b.z - at.z)
      if (worth > most) { most = worth; best = b }
    }
    if (!best) return { stops: out, left: Object.fromEntries(Object.entries(left).filter(([, n]) => n > 0)) }
    const take: Count = {}
    for (const id in left) {
      const k = Math.min(left[id], best.items[id] ?? 0)
      if (k > 0) { take[id] = k; left[id] -= k }
    }
    out.push({ box: best, take })
    rest.delete(best)
    at = best
  }
}
