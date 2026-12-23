// @name Trading hall
// @description Gets a librarian for each of these books: changes the lecterns of those who have not traded yet, and keeps whoever has one by a trade.
// @param books text "" Such as "mending max 20, sharpness 5, unbreaking 3"; without a level it is the highest
// @param price number 64 The most emeralds for a book that has no price of its own
// @param area text "" Only this trade area; empty for all
// @param stalls number 0 Build stalls until there are so many, where the area has room
// @param block text "" What to build stalls of; empty for what there is most of
// @param bring boolean true Bring villagers of the trade areas that have no job into empty stalls, by minecart
// @param rolls number 5000 Gives up after so many
// @param go choice(ask|show|yes) ask Ask before it begins, only show the plan, or just do it
// @param guard boolean true Fight and eat meanwhile
import { distance, pickUp } from './lib.ts'
import { Getter, Job, LOST, allowed, areas, carried, fail, guard, inside, key, list, minus, plus, put, scan, stock, survey, take, walk, words } from './base.ts'
import { type Count } from './plan.ts'
import { heldBy, meets, parseWants, rolls, say, type Offer, type Want } from './trades.ts'

const wants = parseWants(args.books, args.price)
if (!wants.length) throw new Error('say which books, such as "mending max 20, sharpness 5"')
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
const villagers = () => world.entities({ type: 'villager', range: 96 }).filter((v) => !v.baby && here(v))

function noteOffers(v: Entity): { offers: Offer[]; kept: boolean } | null {
  const s = container.state()
  if (!s?.trades?.length) return null
  const slim = (i: Item | null) => i && { id: i.id, count: i.count, ...(i.enchantments && { enchantments: i.enchantments }) }
  const offers = s.trades.map((t) => ({ index: t.index, cost: slim(t.cost)!, cost2: slim(t.cost2), result: slim(t.result)!, soldOut: t.soldOut })), kept = (s.xp ?? 0) > 0 || (s.level ?? 1) > 1
  const k: Known = { uuid: v.uuid, x: Math.floor(v.x), y: Math.floor(v.y), z: Math.floor(v.z), offers, kept, seen: Math.floor(Date.now() / 1000) }
  memory.set(PREFIX + v.uuid, kept ? k : undefined)
  return { offers, kept }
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
  for (const { l, v } of pairs) if (!who.has(key(l)) && !taken.has(v.uuid)) { who.set(key(l), v.uuid); taken.add(v.uuid) }
  stations = [...found.values()].map(({ x, y, z, block }) => {
    const before = stations.find((s) => key(s.lectern) === key({ x, y, z }))
    return { since: ticks(), idle: 0, done: false, ...before, lectern: { x, y, z }, block, who: who.get(key({ x, y, z })) ?? null }
  })
}
const villager = (s: Station) => villagers().find((v) => v.uuid === s.who) ?? null

const eyes = () => { const { x, y, z } = player.pos(); return { x, y: y + 1.62, z } }
const FREE = ['air', 'cave_air', '*torch', '*carpet', '*rail', '*button', 'light', 'short_grass']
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
async function supply(items: Count): Promise<Count> {
  const lacks = () => Object.fromEntries(Object.entries(items).map(([id, n]) => [id, n - inventory.count(id)] as const).filter(([, n]) => n > 0)) as Count
  if (!Object.keys(lacks()).length || !areas('storage').length) return lacks()
  container.close()
  await survey(30)
  const there = stock(), make = Object.keys(lacks()).filter((id) => id !== 'emerald' && (there[id] ?? 0) < lacks()[id])
  if (make.length) {
    const more = Object.fromEntries(make.map((id) => [id, items[id]]))
    await new Getter(job, () => more, { gather: false, furnaces: 0 }).run()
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
const progress = () => (wants.length - unmet().length) / wants.length
const doing = () => `${wants.length - unmet().length} of ${wants.length} books, ${looks} looks`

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

const lines = [`Books: ${wants.map((w) => `${say(w)} up to ${w.price}`).join(', ')}`]
for (const w of wants) { const h = holder(w); if (h) lines.push(`${say(w)} is there for ${h.offer.cost.count} emeralds, at ${key(h.who)}`) }
const free = () => stations.filter((s) => { const v = villager(s); return v && !kept().some((k) => k.uuid === v.uuid) }).length
const all = plus(stock(), carried())
if (unmet().length) {
  lines.push(`${free()} villagers with a lectern that can still change, about ${rolls(unmet())} looks`)
  if (free() < unmet().length) lines.push(`That is too few: ${unmet().length - free()} more villagers with a lectern beside each are needed`)
  if (!(all.paper >= 24) && !(all.emerald >= 9)) lines.push('Neither 24 paper nor emeralds are there, so nobody could be kept')
}
lines.forEach((l) => console.log(l))
let answer = unmet().length ? args.go : 'yes'
if (answer === 'ask') answer = (await ui.ask(lines.join('\n'), ['Begin', 'Not now'])) === 'Begin' ? 'yes' : 'show'
if (answer === 'yes') {
  job.begin()
  const rested = args.guard ? guard() : () => {}
  try {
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
        if (!unmet().length || looks >= args.rolls || !stations.some((s) => !s.done && s.who)) break
        job.show(doing(), progress())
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
    const left = unmet(), text = left.length ? `Still without ${left.map(say).join(', ')}` : 'There is a librarian for each book'
    if (unpaid.length) console.warn(`Found, but nothing to pay with, so leave their lecterns: ${unpaid.join('; ')}`)
    const table = wants.map((w) => { const h = holder(w); return { book: say(w), ...(h ? { emeralds: h.offer.cost.count, at: key(h.who) } : { emeralds: null, at: null }) } })
    for (const w of wants) { const h = holder(w); if (h) ui.highlight({ x: h.who.x, y: h.who.y + 1, z: h.who.z }, { seconds: 60, label: `${say(w)}: ${h.offer.cost.count}` }) }
    job.end('done', text)
    ui.toast('Trading hall', text)
    ;({ done: !left.length, looks, books: table, unpaid })
  } catch (error) {
    job.end('failed', error.message)
    throw error
  } finally {
    rested()
  }
} else {
  ui.status('Plan shown')
  ;({ missing: unmet().map(say), villagers: free(), looks: rolls(unmet()) })
}
