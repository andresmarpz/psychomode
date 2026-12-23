// @name Trading hall
// @description Gets a librarian for each of these books: changes the lecterns of those who have not traded yet, and keeps whoever has one by a trade. Builds stalls too, and gets villagers into them.
// @param books text "" Such as "mending max 20, sharpness 5, unbreaking 3"; without a level it is the highest. Empty to only fill stalls
// @param price number 64 The most emeralds for a book that has no price of its own
// @param area text "" Only this trade area; empty for all
// @param stalls number 0 Build stalls until there are so many, where the area has room; villagers of the area without a job walk in by themselves
// @param block text "" What to build stalls of; empty for what there is most of
// @param breed boolean true Feed two villagers until there is one for each stall
// @param rolls number 5000 Gives up after so many
// @param go choice(ask|show|yes) ask Ask before it begins, only show the plan, or just do it
// @param guard boolean true Fight and eat meanwhile
import { distance, pickUp } from './lib.ts'
import { Getter, Job, LOST, allowed, areas, carried, fail, guard, inside, key, list, plus, put, scan, stock, survey, take, walk, words } from './base.ts'
import { type Count } from './plan.ts'
import { BACK, TO, findRow, footprint, heldBy, meets, parseWants, rolls, row, say, type Offer, type Row, type Side, type Stall, type Want } from './trades.ts'

const wants = parseWants(args.books, args.price)
if (!wants.length && !args.stalls) throw new Error('say which books, such as "mending max 20, sharpness 5"')
const { dimension } = player.state()
const own = () => areas('trade', args.area)
if (!own().length) throw fail('NoArea', args.area ? `there is no trade area "${args.area}"` : 'mark the hall as a trade area first, with the script Areas')
const here = (p: Pos) => allowed(p, 'trade') && own().some((a) => inside(a, { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) }))
const job = new Job('hall')

// ---------- what is known of villagers ----------

/** A villager as he was seen last. One who has traded keeps his job and his offers. */
interface Known extends Pos { uuid: string; offers: Offer[]; kept: boolean; seen: number }
const PREFIX = `villager ${dimension} `
const known = (): Known[] => { const all = memory.get(); return Object.keys(all).filter((k) => k.startsWith(PREFIX)).map((k) => all[k]) }
const kept = () => known().filter((k) => k.kept)
const holder = (w: Want) => heldBy(w, kept())
const unmet = () => wants.filter((w) => !holder(w))
const everyone = () => world.entities({ type: 'villager', range: 96 }).filter(here)
const villagers = () => everyone().filter((v) => !v.baby)
const block = (v: Pos) => ({ x: Math.floor(v.x), y: Math.floor(v.y + 0.1), z: Math.floor(v.z) })

function noteOffers(v: Entity): { offers: Offer[]; kept: boolean } | null {
  const s = container.state()
  if (!s?.trades?.length) return null
  const slim = (i: Item | null) => i && { id: i.id, count: i.count, ...(i.enchantments && { enchantments: i.enchantments }) }
  const offers = s.trades.map((t) => ({ index: t.index, cost: slim(t.cost)!, cost2: slim(t.cost2), result: slim(t.result)!, soldOut: t.soldOut })), kept = (s.xp ?? 0) > 0 || (s.level ?? 1) > 1
  const k: Known = { uuid: v.uuid, x: Math.floor(v.x), y: Math.floor(v.y), z: Math.floor(v.z), offers, kept, seen: Math.floor(Date.now() / 1000) }
  memory.set(PREFIX + v.uuid, kept ? k : undefined)
  return { offers, kept }
}

// ---------- stalls ----------

const FREE = ['air', 'cave_air', '*torch', '*carpet', '*rail', '*button', 'light', 'short_grass', 'tall_grass', 'fern', 'snow']
const ROWS = `stalls ${dimension}`
type Own = Stall & { open: Side }
/** The stalls this job has built, or began to. */
const rows = (): Row[] => memory.get(ROWS, []).filter((r: Row) => here(r.at))
const stalls = (): Own[] => rows().flatMap((r) => row(r).map((s) => ({ ...s, open: r.open })))
const holds = (s: Stall, v: Entity) => key(block(v)) === key(s.cell)
const isOpen = (s: Stall) => /open=true/.test(world.state(s.gate) ?? '')
const isBuilt = (s: Stall) => world.is(s.gate, '*_fence_gate') && s.walls.every((w) => !world.is(w, FREE))
const vacant = () => { const all = villagers(); return stalls().filter((s) => !all.some((v) => holds(s, v))) }
/** Villagers that walk around freely and could work in a stall. */
function loose() {
  const own_ = stalls(), others = new Set(stations.filter((s) => !own_.some((o) => key(o.lectern) === key(s.lectern))).map((s) => s.who)), held = new Set(kept().map((k) => k.uuid))
  return villagers().filter((v) => ['none', 'librarian'].includes(v.profession!) && !others.has(v.uuid) && !held.has(v.uuid) && !own_.some((s) => holds(s, v)))
}
const little = () => everyone().filter((v) => v.baby)

/** Finds room for so many more stalls. */
async function choose(count: number): Promise<Row[]> {
  const out: Row[] = [], kept_ = new Set<string>()
  const middle_ = (all: Pos[]) => ({ x: all.reduce((n, p) => n + p.x, 0) / all.length, y: all.reduce((n, p) => n + p.y, 0) / all.length, z: all.reduce((n, p) => n + p.z, 0) / all.length })
  const closed = new Set<string>()
  const keepOpen = (r: Row) => {
    for (const s of row(r)) for (const p of [...s.walls, s.cell, s.gate, s.lectern, s.torch]) closed.add(key(p))
    for (const p of footprint(r).free) if (!closed.has(key(p))) kept_.add(key(p))
  }
  rows().forEach(keepOpen)
  for (const { lectern: l } of stations) for (let x = l.x - 3; x <= l.x + 3; x++) for (let z = l.z - 3; z <= l.z + 3; z++) for (let y = l.y; y < l.y + 3; y++) kept_.add(key({ x, y, z }))
  const people = loose()
  for (const a of own()) {
    const kinds = new Map<string, 'free' | 'floor'>()
    await scan({ from: { ...a.from, y: a.from.y - 1 }, to: a.to }, (state, x, y, z) => { kinds.set(key({ x, y, z }), /^(cave_)?air$|^(short_grass|tall_grass|fern|snow)\b/.test(state) ? 'free' : 'floor') }, (s) => !/water|lava|torch|carpet|button|sign|rail|_door|gate|flower|chest|barrel|furnace|table|hopper|slab|stairs|farmland|path|fence|_wall|_bed|lectern|pane|leaves|ladder|cactus|fire|magma/.test(s))
    while (out.reduce((n, r) => n + r.count, 0) < count) {
      const near = people.length ? middle_(people) : middle_([a.from, a.to])
      const r = await findRow(a, count - out.reduce((n, o) => n + o.count, 0), near, (x, y, z) => { const k = key({ x, y, z }); return closed.has(k) ? 'other' : here({ x, y, z }) ? kinds.get(k) ?? 'other' : y < a.from.y ? kinds.get(k) ?? 'other' : 'other' }, kept_, () => tick())
      if (!r) break
      out.push(r)
      keepOpen(r)
    }
  }
  return out
}

const SOLID = /(^|_)(planks|cobblestone|stone|bricks|cobbled_deepslate|deepslate|andesite|diorite|granite|tuff|calcite|sandstone|terracotta|concrete|wool|blackstone|dirt)$/
/** What there is most of, for walls, and the gate that goes with the wood there is. */
function materials() {
  const all = plus(stock(), carried()), most = (test: (id: string) => boolean, worth = (id: string) => all[id]) => Object.keys(all).filter(test).sort((a, b) => worth(b) - worth(a))[0]
  const wood = (id: string) => (all[id] ?? 0) + 4 * (all[id.replace('_planks', '_log')] ?? 0)
  const gate = most((id) => id.endsWith('_fence_gate'))
  const planks = [...new Set(Object.keys(all).map((id) => id.replace(/_(log|planks)$/, '_planks')).filter((id) => id.endsWith('_planks')))].sort((a, b) => wood(b) - wood(a))[0] ?? 'oak_planks'
  return { wall: args.block.trim().replace(/^minecraft:/, '').replace(/ /g, '_') || most((id) => SOLID.test(id)) || 'cobblestone', gate: gate && all[gate] >= args.stalls ? gate : planks.replace('_planks', '_fence_gate') }
}
/** What is not there yet, in an order in which it can be placed. */
function toBuild(of: Own[], { wall, gate } = materials()) {
  const out = new Map<string, Pos & { block: string }>()
  for (const s of of) {
    for (const w of s.walls) if (world.is(w, FREE)) out.set(key(w), { ...w, block: wall })
    if (!world.is(s.gate, '*_fence_gate')) out.set(key(s.gate), { ...s.gate, block: `${gate}[facing=${BACK[s.open]}]` })
    if (world.is(s.torch, FREE) && !world.is(s.torch, '*torch')) out.set(key(s.torch), { ...s.torch, block: 'torch' })
  }
  return [...out.values()]
}
const count = (all: { block: string }[]) => { const out: Count = {}; for (const b of all) { const id = b.block.split('[')[0]; out[id] = (out[id] ?? 0) + 1 } return out }

/** Builds what is missing of the stalls. What stood there before a stop stays. */
async function raise() {
  const kind = materials(), blocks = toBuild(stalls(), kind), need = blocks.length
  if (!need) return
  job.show(`getting ${list(count(blocks), 3)}`)
  const missing = await supply(plus(count(blocks), { [kind.wall]: 2 }), true)
  delete missing.torch
  if (Object.keys(missing).length) throw fail('NoItem', `${list(missing)} for the stalls are not there, and could not be made`)
  for (let failures = 0; ;) {
    const rest = blocks.filter((b) => world.is(b, FREE) && !world.is(b, '*torch') && inventory.count(b.block.split('[')[0]))
    if (!rest.length) break
    job.show(`building stalls, ${need - rest.length} of ${need} blocks`, (need - rest.length) / need)
    let running = true
    const building = player.build(rest, { patience: 30 }).finally(() => { running = false })
    building.catch(() => {})
    try {
      while (running) {
        const left = rest.filter((b) => world.is(b, FREE) && !world.is(b, '*torch')), me = player.pos()
        job.show(`building stalls, ${need - left.length} of ${need} blocks`, (need - left.length) / need)
        const next = left.find((b) => Math.hypot(b.x + 0.5 - me.x, b.y - me.y - 1, b.z + 0.5 - me.z) > 3.2) ?? left[0]
        if (next) await walk([next], { build: true, minutes: 1 }).catch((error) => { if (!LOST.includes(error.name)) throw error })
        await tick(3)
      }
      await building
    } catch (error) { if (!LOST.includes(error.name)) throw error }
    if (blocks.filter((b) => world.is(b, FREE) && !world.is(b, '*torch')).length >= rest.length && ++failures > 3) throw fail('Stuck', `${rest.length} blocks of the stalls can't be placed, the first at ${key(rest[0])}`)
  }
}

async function turn(s: Own) {
  const before = isOpen(s)
  if (!world.sees(s.gate) || distance(s.gate, player.pos()) > 3.5) await walk(s.gate, { see: true })
  await player.interact(s.gate)
  await until(() => isOpen(s) !== before, 10)
}
/** Walks against him until he is in his stall, and shuts the gate. */
async function push(s: Own, v: Entity) {
  const [fx, fz] = TO[s.open], now = () => everyone().find((o) => o.uuid === v.uuid)
  const from_ = (p: Pos) => ({ front: (p.x - s.cell.x - 0.5) * fx + (p.z - s.cell.z - 0.5) * fz, side: Math.abs((p.x - s.cell.x - 0.5) * fz + (p.z - s.cell.z - 0.5) * fx) })
  await walk({ x: s.gate.x + 2 * fx, y: s.gate.y, z: s.gate.z + 2 * fz }, { exact: true, minutes: 0.3 })
  const into = { x: s.cell.x + 0.5, y: s.cell.y + 1.2, z: s.cell.z + 0.5 }
  for (let i = 0; i < 30; i++) {
    const v_ = now()
    if (!v_ || from_(v_).side > 0.9 || from_(v_).front > 3) return
    if (from_(v_).front < 0.35) break
    await player.look(into)
    await player.press('forward', 2)
  }
  for (let i = 0; i < 12 && from_(player.pos()).front < 1.85; i++) await player.press('back', 1)
  const v_ = now()
  if (v_ && holds(s, v_)) await turn(s)
}

let waiting = '', opened = 0, stuck = false
/** What there is to do to fill the stalls; null when they are full, or when it has to wait. */
function tend(): (() => Promise<void>) | null {
  waiting = ''
  const all = villagers(), mine = stalls()
  for (const s of mine) {
    const inside_ = all.find((v) => holds(s, v))
    if (!inside_) continue
    if (isOpen(s)) return () => turn(s)
    if (!world.is(s.stopper, FREE)) return async () => {
      const id = world.state(s.stopper)!.split('[')[0]
      await walk(s.stopper, { see: true })
      await player.mine(s.stopper)
      await tick(4)
      await pickUp(id, 5)
      opened = ticks()
    }
  }
  const empty = vacant(), people = loose()
  if (!empty.length || stuck) return null
  const feeding = breed(empty.length, people)
  // Two stay outside as long as there are too few.
  const open = empty.slice(0, Math.max(0, people.length - (feeding.wanted ? 2 : 0)))
  for (const s of open) {
    const [fx, fz] = TO[s.open]
    const near = people.find((v) => { const x = v.x - s.cell.x - 0.5, z = v.z - s.cell.z - 0.5, front = x * fx + z * fz; return Math.abs(x * fz + z * fx) < 0.7 && front > 0 && front < 2.3 && Math.abs(v.y - s.cell.y) < 0.6 })
    if (near && isOpen(s)) return () => push(s, near)
  }
  for (const s of open) {
    if (!isOpen(s)) return async () => { await turn(s); opened = ticks() }
    if (world.is(s.stopper, FREE)) {
      const id = [materials().wall, ...inventory.items().map((i) => i.id).filter((i) => SOLID.test(i))].find((i) => inventory.count(i))
      if (id) return async () => { await walk([{ ...s.stopper, block: id }], { build: true }); await player.place(s.stopper, id) }
    }
    if (!world.is(s.lectern, 'lectern')) return async () => {
      if (!inventory.count('lectern') && Object.keys(await supply({ lectern: open.filter((o) => !world.is(o.lectern, 'lectern')).length }, true)).length && !inventory.count('lectern')) throw fail('NoItem', 'there is no lectern, and nothing to make one of')
      // Over the block before it, or past it.
      await walk([{ ...s.lectern, block: 'lectern' }], { build: true })
      await player.place(s.lectern, `lectern[facing=${s.open}]`).catch((error) => { if (error.name !== 'Unreachable') throw error; return player.place(s.lectern, 'lectern') })
      opened = ticks()
    }
  }
  if (feeding.act) return feeding.act
  if (open.length) {
    waiting = `waiting for ${open.length === 1 ? 'a villager' : `${open.length} villagers`} to walk in`
    if (world.time().dark) opened = ticks()
    if (ticks() - opened > 3600) { stuck = true; job.warn(`nobody walks into the stall at ${key(open[0].cell)}; is the way there open?`) }
  } else if (feeding.wanted || little().length) waiting = little().length ? `waiting for ${little().length} to grow up` : 'waiting for a little one'
  return null
}

// ---------- more villagers ----------

let fed = -Infinity, born = -Infinity, babies = 0, hungry = 0
const FOOD: [string, number][] = [['bread', 3], ['carrot', 12], ['potato', 12], ['beetroot', 12]]
/** Two that have eaten enough and have a bed to spare get a little one. */
function breed(empty: number, people: Entity[]): { wanted: boolean; act?: () => Promise<void> } {
  const now = little().length
  if (now > babies) { born = ticks(); hungry = 0 }
  babies = now
  const more = empty - people.length - now
  if (more <= 0 || !args.breed) return { wanted: false }
  if (people.length < 2) { job.warn(`${more} villagers are missing, and it takes two without a stall to get more`); return { wanted: false } }
  if (hungry > 5) { job.warn('they get no little ones; is there something between them?'); return { wanted: false } }
  // After each they need five minutes.
  if (ticks() - born < 6000 || ticks() - fed < 1200 || world.time().dark) return { wanted: true }
  return {
    wanted: true,
    act: async () => {
      await beds(people, 2 + now + more)
      const [food, n] = FOOD.find(([id, k]) => (stock()[id] ?? 0) + inventory.count(id) >= 2 * k) ?? FOOD[0]
      job.show(`feeding two villagers`)
      if (inventory.count(food) < 2 * n && Object.keys(await supply({ [food]: 2 * n }, true)).length) { hungry = 9; job.warn('there is no food for villagers: bread, carrots, potatoes or beetroot'); return }
      for (const { uuid } of people.slice(0, 2)) {
        const v = villagers().find((o) => o.uuid === uuid)
        if (!v) continue
        await walk(v, { reach: 2.5, minutes: 1 })
        await player.look(villagers().find((o) => o.uuid === uuid) ?? v)
        inventory.drop(food, n)
        await tick(5)
      }
      fed = ticks()
      hungry++
    },
  }
}
/** Puts beds down near them until there are so many in the area. */
async function beds(people: Entity[], want: number) {
  let there = 0
  const free_ = new Set<string>(), low = Math.floor(people[0].y)
  for (const a of own()) await scan(a, (s, x, y, z) => { if (s.includes('_bed[')) there += s.includes('part=head') ? 1 : 0; else if (here({ x, y, z })) free_.add(key({ x, y, z })) }, (s) => /_bed\[|^(cave_)?air$/.test(s))
  if (there >= want) return
  const all = plus(stock(), carried()), n = want - there
  const bed = Object.keys(all).filter((id) => id.endsWith('_bed')).sort((a, b) => all[b] - all[a])[0]
    ?? (Object.keys(all).filter((id) => id.endsWith('_wool')).sort((a, b) => all[b] - all[a])[0] ?? 'white_wool').replace('_wool', '_bed')
  job.show(`putting up ${n} beds`)
  await supply({ [bed]: n }, true)
  const kept_ = new Set(rows().flatMap((r) => footprint(r).free).map(key)), up = (p: Pos, dy: number) => ({ ...p, y: p.y + dy })
  const good = (p: Pos) => [0, 1, 2].every((dy) => free_.has(key(up(p, dy)))) && !kept_.has(key(p)) && !world.is(up(p, -1), [...FREE, '*_bed', 'water', 'lava'])
  const spots_ = [...free_].map((k) => { const [x, y, z] = k.split(' ').map(Number); return { x, y, z } }).filter((p) => Math.abs(p.y - low) < 2 && good(p)).sort((a, b) => distance(a, people[0]) - distance(b, people[0])).filter((p) => distance(p, people[0]) > 1.5)
  const used = new Set<string>()
  for (const p of spots_) {
    if (there >= want || !inventory.count(bed)) break
    const head = { ...p, x: p.x + 1 }
    // Room around it, so that they get to it.
    if (!good(head) || [p, head].some((q) => [-1, 0, 1].some((dx) => [-1, 0, 1].some((dz) => used.has(key({ x: q.x + dx, y: q.y, z: q.z + dz })))))) continue
    try {
      await walk([{ ...p, block: bed }], { build: true, minutes: 1 })
      await player.place(p, `${bed}[facing=east,part=foot]`)
      used.add(key(p)); used.add(key(head))
      there++
    } catch (error) { if (!LOST.includes(error.name)) throw error }
  }
  if (there < want) job.warn(`there are only ${there} of ${want} beds, so there will be fewer little ones`)
}

// ---------- stations ----------

/** A lectern and the villager beside it. `since` is when something was done to it last, `idle` how often he did not take it. */
interface Station { lectern: Pos; block: string; who: string | null; since: number; idle: number; done: boolean; spot?: Pos | null }
const LECTERNS = `lecterns ${dimension}`
let stations: Station[] = []

/** The lecterns of the area, also those taken away for a moment, each with the nearest villager. */
async function findStations() {
  const found = new Map<string, Pos & { block: string }>()
  for (const l of memory.get(LECTERNS, [])) if (here(l) && world.is(l, ['air', 'cave_air'])) found.set(key(l), l)
  for (const a of own()) await scan(a, (state, x, y, z) => { if (here({ x, y, z })) found.set(key({ x, y, z }), { x, y, z, block: state.replace(/,?(has_book|powered)=\w+/g, '').replace('[,', '[') }) }, (s) => s.startsWith('lectern['))
  const all = villagers(), taken = new Set<string>(), near = (l: Pos, v: Entity) => Math.hypot(v.x - l.x - 0.5, v.z - l.z - 0.5) + Math.abs(v.y - l.y) * 2
  const pairs = [...found.values()].flatMap((l) => all.filter((v) => near(l, v) < 2.6 && ['none', 'librarian'].includes(v.profession!)).map((v) => ({ l, v, far: near(l, v) }))).sort((a, b) => a.far - b.far)
  const who = new Map<string, string>()
  const mine = new Map(stalls().map((s) => [key(s.lectern), s]))
  for (const { l, v } of pairs) {
    const stall = mine.get(key(l))
    if (who.has(key(l)) || taken.has(v.uuid) || stall && (!holds(stall, v) || isOpen(stall) || !world.is(stall.stopper, FREE))) continue
    who.set(key(l), v.uuid)
    taken.add(v.uuid)
  }
  stations = [...found.values()].map(({ x, y, z, block }) => {
    const before = stations.find((s) => key(s.lectern) === key({ x, y, z }))
    return { since: ticks(), idle: 0, done: false, ...before, lectern: { x, y, z }, block, who: who.get(key({ x, y, z })) ?? null }
  })
}
const villager = (s: Station) => villagers().find((v) => v.uuid === s.who) ?? null

const eyes = () => { const { x, y, z } = player.pos(); return { x, y: y + 1.62, z } }
/** Points, also between two blocks, from where one sees his face and the lectern; without such a place only his face. */
function views(s: Station, v: Entity) {
  const face = { x: v.x, y: v.y + 1.5, z: v.z }, desk = { x: s.lectern.x + 0.5, y: s.lectern.y + 0.5, z: s.lectern.z + 0.5 }, both: Pos[] = [], one: Pos[] = []
  const at = { x: Math.floor(v.x), y: Math.floor(v.y), z: Math.floor(v.z) }
  const stands = (x: number, y: number, z: number) => world.is({ x, y, z }, FREE) && world.is({ x, y: y + 1, z }, FREE) && !world.is({ x, y: y - 1, z }, FREE) && (x !== at.x || z !== at.z)
  for (let y = at.y - 1; y <= at.y + 1; y++) for (let i = -6; i <= 7; i++) for (let j = -6; j <= 7; j++) {
    const x = at.x + i / 2, z = at.z + j / 2, eye = { x, y: y + 1.62, z }
    if (i % 2 === 0 && j % 2 === 0 || distance(eye, face) > 2.75 || ![Math.floor(x - 0.31), Math.floor(x + 0.31)].every((a) => [Math.floor(z - 0.31), Math.floor(z + 0.31)].every((b) => stands(a, y, b)))) continue
    // Not only a hair of him.
    const side = { x: (eye.z - face.z) * 0.08, z: (face.x - eye.x) * 0.08 }
    if ([-1, 0, 1].some((k) => world.ray(eye, { ...face, x: face.x + side.x * k, z: face.z + side.z * k }))) continue
    const hit = world.ray(eye, desk)
    ;(distance(eye, desk) < 4 && (!hit || key(hit) === key(s.lectern)) ? both : one).push({ x, y, z })
  }
  return both.length ? both : one
}
/** One point for each station, and the same for as many as can be: then nothing takes a step. */
function chooseSpots() {
  const open = stations.flatMap((s) => { const v = s.spot || s.done ? null : villager(s); return v ? [{ s, all: views(s, v) }] : [] })
  const shared = new Map<string, { at: Pos; who: Station[] }>()
  for (const { s, all } of open) for (const at of all) { const k = key(at), e = shared.get(k) ?? { at, who: [] }; e.who.push(s); shared.set(k, e) }
  const far = (at: Pos, who: Station[]) => who.reduce((n, s) => n + distance(at, s.lectern), 0)
  for (const { s } of open) {
    if (s.spot) continue
    const [best] = [...shared.values()].map((e) => ({ at: e.at, who: e.who.filter((o) => !o.spot) })).filter((e) => e.who.includes(s)).sort((a, b) => b.who.length - a.who.length || far(a.at, a.who) - far(b.at, b.who))
    if (best) for (const o of best.who) o.spot = best.at
    else s.spot = null
  }
}
/** Goes to where all of a station is at hand. */
async function attend(s: Station, v: Entity) {
  if (s.spot === undefined) chooseSpots()
  if (!s.spot) { s.done = true; throw fail('Unreachable', `there is no place to stand and see the villager at ${key(s.lectern)}`) }
  const { x, y, z } = s.spot, off = () => { const p = player.pos(); return { x: x - p.x, z: z - p.z, far: Math.hypot(x - p.x, z - p.z), up: Math.abs(p.y - y) } }
  if (off().far > 0.8 || off().up > 0.6) await walk([Math.floor(x - 0.31), Math.floor(x + 0.31)].flatMap((a) => [Math.floor(z - 0.31), Math.floor(z + 0.31)].map((b) => ({ x: a, y, z: b }))), { exact: true, minutes: 1 })
  // The rest in small steps, without turning.
  for (let i = 0; i < 30 && off().far > 0.14; i++) {
    const o = off(), yaw = player.state().yaw * Math.PI / 180, ahead = -o.x * Math.sin(yaw) + o.z * Math.cos(yaw), left = o.x * Math.cos(yaw) + o.z * Math.sin(yaw)
    const keys = [ahead > 0.08 ? 'forward' : ahead < -0.08 ? 'back' : '', left > 0.08 ? 'left' : left < -0.08 ? 'right' : '', o.far < 0.4 ? 'sneak' : ''].filter(Boolean)
    await player.press(keys, 1)
  }
}
async function openOffers(s: Station, v: Entity) {
  await attend(s, v)
  await player.interact(v, { menu: true })
  await until(() => (container.state()?.trades?.length ?? 0) > 0, 20)
}
async function breakLectern(s: Station, v: Entity) {
  await attend(s, v)
  if (!world.sees(s.lectern)) await walk(s.lectern, { see: true })
  // Noted first: it has to come back whatever happens.
  const all: any[] = memory.get(LECTERNS, []).filter((l: Pos) => key(l) !== key(s.lectern))
  memory.set(LECTERNS, [...all, { ...s.lectern, block: s.block }])
  await player.mine(s.lectern)
  s.since = ticks()
  if (!inventory.count('lectern')) { await until(() => inventory.count('lectern') > 0, 12); if (!inventory.count('lectern')) await pickUp('lectern', 6) }
}
async function placeLectern(s: Station, v: Entity | null, last = false) {
  if (v) await attend(s, v)
  else await walk([{ ...s.lectern, block: 'lectern' }], { build: true })
  // As it stood before when it stays, if that goes from here.
  if (v && !last) await player.place(s.lectern, 'lectern')
  else await player.place(s.lectern, s.block).catch((error) => { if (error.name !== 'Unreachable') throw error; return player.place(s.lectern, 'lectern') })
  memory.set(LECTERNS, memory.get(LECTERNS, []).filter((l: Pos) => key(l) !== key(s.lectern)))
  s.since = ticks()
}

// ---------- paying ----------

const has = (i: { id: string; count: number } | null | undefined) => !i || inventory.count(i.id) >= i.count
/** Gets things out of the chests, and makes what is not there. Returns what it lacks. */
async function supply(items: Count, gather = false): Promise<Count> {
  const lacks = () => Object.fromEntries(Object.entries(items).map(([id, n]) => [id, n - inventory.count(id)] as const).filter(([, n]) => n > 0)) as Count
  if (!Object.keys(lacks()).length || !areas('storage').length) return lacks()
  container.close()
  await survey(30)
  const there = stock(), make = Object.keys(lacks()).filter((id) => id !== 'emerald' && (there[id] ?? 0) < lacks()[id])
  if (make.length) {
    const more = Object.fromEntries(make.map((id) => [id, items[id]]))
    await new Getter(job, () => more, { gather, furnaces: 0 }).run()
  }
  await take(lacks())
  return lacks()
}

/** Buys or sells once, so that he keeps his job and his offers for good. False when nothing can be paid. */
async function keepHim(s: Station, v: Entity, hit: Offer | null) {
  for (let i = 0; i < 2; i++) {
    const trades = container.state()?.trades ?? []
    // Paper for an emerald costs nothing that matters; else the book itself.
    const [best] = trades.filter((t) => !t.soldOut && has(t.cost) && has(t.cost2)).sort((a, b) => +(b.result.id === 'emerald') - +(a.result.id === 'emerald') || +(b.index === hit?.index) - +(a.index === hit?.index) || a.cost.count - b.cost.count)
    if (best && await container.trade(best.index, 1)) {
      await until(() => (container.state()?.xp ?? 1) > 0, 30)
      return true
    }
    if (i || !hit) break
    job.show(`fetching ${hit.cost.count} emeralds and a book`)
    await supply({ emerald: hit.cost.count, book: 1 })
    await openOffers(s, v)
  }
  return false
}

// ---------- the job ----------

let looks = 0
const unpaid: string[] = []
const progress = () => (wants.length - unmet().length + stalls().length - vacant().length) / Math.max(1, wants.length + stalls().length)
const doing = () => [wants.length ? `${wants.length - unmet().length} of ${wants.length} books, ${looks} looks` : '', stalls().length ? `${stalls().length - vacant().length} of ${stalls().length} stalls full` : '', waiting].filter(Boolean).join(', ')

/** What there is to do at a station now; null when it has to wait. */
function next(s: Station, v: Entity | null): (() => Promise<void>) | null {
  if (s.done || !v) return null
  const placed = world.is(s.lectern, 'lectern'), waited = ticks() - s.since
  if (v.profession === 'librarian') return placed ? () => offers(s, v) : null
  if (v.profession !== 'none') return null
  if (!placed) return inventory.count('lectern') ? () => placeLectern(s, v) : null
  if (waited < 300) return null
  return async () => {
    // He may not have seen it; another try is all that helps.
    if (++s.idle > 4) { s.done = true; job.warn(`the villager at ${key(s.lectern)} does not take his lectern`); return }
    await breakLectern(s, v)
  }
}

async function offers(s: Station, v: Entity) {
  await openOffers(s, v)
  try {
    const seen = noteOffers(v)
    if (!seen) return
    s.idle = 0
    if (seen.kept) { s.done = true; return }
    looks++
    const hit = unmet().flatMap((w) => seen.offers.filter((o) => meets(o, w)).map((o) => ({ w, o }))).sort((a, b) => a.o.cost.count - b.o.cost.count)[0]
    if (hit) {
      s.done = true
      const what = `${say({ book: hit.w.book, level: hit.o.result.enchantments![hit.w.book] })} for ${hit.o.cost.count} emeralds`
      if (await keepHim(s, v, hit.o)) {
        noteOffers(v)
        console.log(`${what}, by the villager at ${key(s.lectern)}`)
      } else unpaid.push(`${what} at ${key(s.lectern)}`)
      return
    }
  } finally { container.close() }
  await tick(1)
  await breakLectern(s, v)
}

/** Everything the job lent itself goes back; what was bought goes into the chests. */
async function tidyUp() {
  for (const s of stations) if (!world.is(s.lectern, 'lectern') && inventory.count('lectern')) await placeLectern(s, villager(s), true).catch((error) => { if (!LOST.includes(error.name)) throw error })
  if (world.entities({ type: 'item', range: 24 }).some((e) => e.item!.id === 'lectern' && here(e))) await pickUp('lectern', 24)
  if (Object.keys(job.goods()).length && areas('storage').length) {
    job.show('putting things away', progress())
    const left = await put(job.goods())
    if (Object.keys(left).length) job.warn(`the chests have no room for ${list(left)}`)
  }
}

job.show('looking around')
await job.revive()
if (!own().some((a) => world.loaded(a.from) && world.loaded(a.to))) await walk({ x: Math.round((own()[0].from.x + own()[0].to.x) / 2), z: Math.round((own()[0].from.z + own()[0].to.z) / 2) }, { reach: 16 }).catch(() => {})
await findStations()
if (areas('storage').length) await survey(30, (text) => job.show(text))
// Those who are gone hold nothing any more; far away nobody can be seen.
for (const k of kept()) if (world.loaded(k) && !villagers().some((v) => v.uuid === k.uuid)) memory.set(PREFIX + k.uuid)

const lines = wants.length ? [`Books: ${wants.map((w) => `${say(w)} up to ${w.price}`).join(', ')}`] : []
const others = () => { const mine = stalls().map((s) => key(s.lectern)); return stations.filter((s) => !mine.includes(key(s.lectern))).length }
const more = Math.max(0, args.stalls - stalls().length - others()), sites = more ? await choose(more) : [], sited = sites.reduce((n, r) => n + r.count, 0)
if (more) {
  const kind = materials()
  lines.push(...sites.map((r) => `${r.count} stalls of ${words(kind.wall)} from ${key(r.at)}, open to the ${r.open}`))
  if (sited) lines.push(`That takes ${list(plus(count(toBuild(sites.flatMap((r) => row(r).map((s) => ({ ...s, open: r.open }))), kind)), { lectern: sited }))}`)
  if (sited < more) lines.push(`There is no level, free room for ${more - sited} more; four stalls take 11 by 5 blocks, 3 high`)
}
if (sited + vacant().length) lines.push(`${loose().length} villagers without a stall for ${sited + vacant().length} empty ones${loose().length < sited + vacant().length && args.breed ? '; two of them get fed until there are enough' : ''}`)
for (const w of wants) { const h = holder(w); if (h) lines.push(`${say(w)} is there for ${h.offer.cost.count} emeralds, at ${key(h.who)}`) }
const free = () => stations.filter((s) => { const v = villager(s); return v && !kept().some((k) => k.uuid === v.uuid) }).length
const all = plus(stock(), carried())
if (unmet().length) {
  lines.push(`${free()} villagers with a lectern that can still change, about ${rolls(unmet())} looks`)
  const enough = free() + sited + vacant().length
  if (enough < unmet().length) lines.push(`That is too few: ${unmet().length - enough} more are needed; "stalls" builds places for them`)
  if (!(all.paper >= 24) && !(all.emerald >= 9)) lines.push('Neither 24 paper nor emeralds are there, so nobody could be kept')
}
lines.forEach((l) => console.log(l))
let answer = unmet().length || sited || vacant().length ? args.go : 'yes'
if (answer === 'ask') answer = (await ui.ask(lines.join('\n'), ['Begin', 'Not now'])) === 'Begin' ? 'yes' : 'show'
if (answer === 'yes') {
  job.begin()
  const rested = args.guard ? guard() : () => {}
  try {
    if (sited) memory.set(ROWS, [...memory.get(ROWS, []), ...sites])
    await raise()
    if (unmet().length && free()) {
      job.show('getting ready', progress())
      const n = unmet().length, there = plus(stock(), carried())
      await supply({ lectern: 2 })
      await supply({ paper: Math.min(24 * n, there.paper ?? 0), emerald: Math.min(there.emerald ?? 0, unmet().reduce((sum, w) => sum + w.price, 0)), book: Math.min(n, there.book ?? 0) })
      if (areas('storage').length) await new Getter(job, () => ({})).tool('wooden_axe', 200).catch(() => false)
    }
    for (let failures = 0, deaths = 0, checked = 0; ;) {
      try {
        if (await job.revive() && ++deaths > 3) throw fail('Died', 'died again and again; make it safer there first')
        if (ticks() - checked > 100) { await findStations(); checked = ticks() }
        if (toBuild(stalls()).some((b) => b.block !== 'torch')) await raise()
        const act = tend()
        if (act) { job.show(doing(), progress()); await act(); checked = 0; failures = 0; continue }
        const rolling = unmet().length > 0 && looks < args.rolls && stations.some((s) => !s.done && s.who)
        if (!rolling && !waiting) break
        job.show(doing(), progress())
        if (!rolling) { await tick(5); continue }
        // The nearest with something to do; the others go on meanwhile.
        const me = player.pos(), ready = stations.map((s) => ({ s, act: next(s, villager(s)) })).filter((r) => r.act).sort((a, b) => distance(a.s.lectern, me) - distance(b.s.lectern, me))
        if (!inventory.count('lectern') && stations.some((s) => !world.is(s.lectern, 'lectern'))) {
          await pickUp('lectern', 16)
          if (!inventory.count('lectern')) await supply({ lectern: 1 })
        }
        if (ready.length) await ready[0].act!()
        else await tick()
        failures = 0
      } catch (error) {
        container.close()
        if (job.dead()) continue
        if (!LOST.includes(error.name) || ++failures > 8) throw error
        job.warn(`${error.name}: ${error.message}`)
        await tick(10)
      }
    }
    await tidyUp()
    const left = unmet(), text = [left.length ? `Still without ${left.map(say).join(', ')}` : wants.length ? 'There is a librarian for each book' : '', stalls().length ? `${stalls().length - vacant().length} of ${stalls().length} stalls are full` : ''].filter(Boolean).join('; ')
    if (unpaid.length) console.warn(`Found, but nothing to pay with, so leave their lecterns: ${unpaid.join('; ')}`)
    const table = wants.map((w) => { const h = holder(w); return { book: say(w), ...(h ? { emeralds: h.offer.cost.count, at: key(h.who) } : { emeralds: null, at: null }) } })
    for (const w of wants) { const h = holder(w); if (h) ui.highlight({ x: h.who.x, y: h.who.y + 1, z: h.who.z }, { seconds: 60, label: `${say(w)}: ${h.offer.cost.count}` }) }
    job.end('done', text)
    ui.toast('Trading hall', text)
    ;({ done: !left.length && !vacant().length, looks, books: table, unpaid, stalls: stalls().length, empty: vacant().length })
  } catch (error) {
    job.end('failed', error.message)
    throw error
  } finally {
    rested()
  }
} else {
  ui.status('Plan shown')
  ;({ missing: unmet().map(say), villagers: free(), looks: rolls(unmet()), stalls: sites })
}
