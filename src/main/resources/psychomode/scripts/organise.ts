// @name Organise chests
// @description Puts what is in the chests where rules say, and tells where everything is. Nothing is lost, and nothing thrown away.
// @param rules text "" What goes where, the first that fits: "ores: mine; 2 stacks food: 10 64 -20; blocks: near crafting_table; rest: overflow". Left: an item, enchanted_book mending, *_ore, or books, potions, armor, weapons, tools, ores, redstone, food, farm, plants, wood, colors, drops, utility, blocks, things; with a number only so many. Right: a storage area, a position, near a block, or here for the chest looked at
// @param one boolean false One kind for each chest, where a rule says where; what does not fit goes by the next rule
// @param from text "" Only this storage area, and the chests in the rules; empty for all
// @param look number 5 Looks again into chests it has not seen for so many minutes
// @param go choice(ask|show|yes) ask Ask before it begins, only show the plan, or just do it
// @param guard boolean true Fight and eat meanwhile
import { distance } from './lib.ts'
import { Job, LOST, areas, carried, fail, guard, inside, kind, list, minus, noted, plus, putKind, reachable, stackOf, survey, takeKind, within, words, type Chest } from './base.ts'
import { group, layout, matcher, parseRules, routing, type About, type Placing, type Spot, type Stop } from './layout.ts'
import { slots, total, type Count } from './plan.ts'

const written = parseRules(args.rules)
if (!written.length) throw new Error('say what goes where, such as "ores: mine; rest: overflow"')
// "here" is where the player looks now; when it goes on later they look somewhere else.
if (written.some((r) => /\bhere\b/.test(r.where))) {
  const at = player.target()
  if (!at || 'entity' in at) throw new Error('look at the chest that is meant by "here"')
  args.rules = args.rules.replace(/\bhere\b/g, `${at.x} ${at.y} ${at.z}`)
  written.splice(0, written.length, ...parseRules(args.rules))
}

const job = new Job('organise')
const key = (p: Pos) => `${p.x} ${p.y} ${p.z}`
const ids = new Map<string, About | null>()
const about = (id: string) => {
  let a = ids.get(id)
  if (a === undefined) { try { a = inventory.about(id) } catch { a = null } ids.set(id, a) }
  return a
}
const tests = written.map((r) => r.rest ? () => true : matcher(r.what, about))

/** The chests a rule means, the best first. */
async function chestsOf(where: string, chests: Chest[]): Promise<Chest[]> {
  const out: Chest[] = []
  for (const w of where.split(',').map((w) => w.trim()).filter(Boolean)) {
    const at = w.match(/^(-?\d+)\s+(-?\d+)\s+(-?\d+)$/), near = w.match(/^(?:near|by|beside)\s+(?:the\s+)?(.+)$/i)
    if (at) {
      const p = { x: +at[1], y: +at[2], z: +at[3] }
      // The other half of a big chest is the same chest.
      const c = chests.find((c) => key(c) === key(p)) ?? chests.find((c) => c.size > 27 && c.y === p.y && distance(c, p) === 1 && world.is(p, c.block))
      if (!c) throw new Error(`there is no chest of a storage area at ${w} that can be opened`)
      out.push(c)
    } else if (near) {
      const block = near[1].trim().toLowerCase().replaceAll(' ', '_'), found: Pos[] = []
      for (const b of await world.find(block, { range: 64, limit: 200 })) if (areas('storage').some((a) => inside(a, b))) found.push(b)
      if (!found.length) throw new Error(`there is no ${words(block)} in the storage areas`)
      const far = (c: Chest) => Math.min(...found.map((b) => distance(b, c))), sorted = chests.filter((c) => far(c) <= 6).sort((a, b) => far(a) - far(b))
      if (!sorted.length) throw new Error(`there is no chest near the ${words(block)}`)
      out.push(...sorted)
    } else {
      if (!areas('storage', w).length) throw new Error(`there is no storage area "${w}"; there are ${areas('storage').map((a) => a.name).join(', ')}`)
      out.push(...chests.filter(within(w)))
    }
  }
  return [...new Set(out)]
}

interface Way { spots: Spot[]; target: Record<string, Count>; astray: Count; stack: (k: string) => number; all: Count }
const sorted = (c: Count) => Object.fromEntries(Object.entries(c).filter(([, n]) => n > 0).sort(([a], [b]) => a < b ? -1 : 1))

/** What should be where, from what there is now. As long as nothing comes or goes it stays the same. */
async function aim(): Promise<Way> {
  let chests = reachable().filter((c) => c.seen)
  const rules: Placing[] = []
  for (const [i, r] of written.entries()) rules.push({ test: tests[i], spots: (await chestsOf(r.where, chests)).map(key), amount: r.amount, stacks: r.stacks, rest: r.rest })
  const named = new Set(rules.flatMap((r) => r.spots))
  if (args.from) {
    if (!areas('storage', args.from).length) throw new Error(`there is no storage area "${args.from}"`)
    chests = chests.filter((c) => within(args.from)(c) || named.has(key(c)))
  }
  const loose = job.goods(), all = plus(loose, ...chests.map((c) => c.items))
  // Things of one kind that do not go in one slot together, such as different maps, take what they take now.
  const taken: Count = {}, seen: Count = {}
  for (const c of chests) for (const k in c.odd) if (/map$|_banner$|_head$|^(written_book|firework_|suspicious_stew|goat_horn|painting|decorated_pot|bee)/.test(k)) { taken[k] = (taken[k] ?? 0) + c.odd[k]; seen[k] = (seen[k] ?? 0) + c.items[k] }
  const stack = (k: string) => taken[k] ? Math.max(1, Math.floor(seen[k] / taken[k])) : Math.max(1, stackOf(k.split(' ')[0]))
  const spots: Spot[] = chests.map((c) => ({ key: key(c), x: c.x, y: c.y, z: c.z, size: c.size, items: c.items })).sort((a, b) => a.x - b.x || a.z - b.z || a.y - b.y)
  const same = JSON.stringify([args.rules, args.one, args.from, sorted(all), spots.map((s) => [s.key, s.size])]), before = memory.get('organise target')
  if (before?.same === same) return { spots, target: before.target, astray: before.astray, stack, all }
  const { target, astray } = layout(spots, loose, rules, { stack, group: (k) => { const id = k.split(' ')[0]; return group(id, about(id) ?? { tags: [] }) } }, args.one)
  memory.set('organise target', { same, target, astray })
  return { spots, target, astray, stack, all }
}

const wrong = (w: Way) => w.spots.reduce((n, s) => n + total(minus(s.items, w.target[s.key])), 0) + total(job.goods())
const hands = (w: Way) => inventory.free() + slots(job.goods(), w.stack)

/** Puts half stacks of one kind together in the open chest, when it has no slot for something else. */
async function tidy(needed: number) {
  for (let i = 0; i < 20; i++) {
    const s = container.state()!, parts = new Map<string, number>()
    if (s.size - s.items.length >= needed || inventory.free() < 1) return
    for (const i of s.items) if (i.count < stackOf(i.id)) parts.set(kind(i), (parts.get(kind(i)) ?? 0) + 1)
    const k = [...parts].find(([, n]) => n > 1)?.[0]
    if (!k) return
    const least = s.items.filter((i) => kind(i) === k).sort((a, b) => a.count - b.count)[0]
    const n = await container.take(least.slot, least.count)
    await putKind(k, n)
    if (container.state()!.items.length >= s.items.length) return
  }
}

/** One chest of the way. False when it was not as thought. */
async function stop(s: Stop, w: Way) {
  const chest = reachable().find((c) => key(c) === s.key)
  if (!chest) return false
  const take = { ...s.take }, put = { ...s.put }
  await noted([chest], async () => {
    const puts = async () => {
      const state = container.state()!, lacks = Object.keys(put).filter((k) => put[k] > 0 && !state.items.some((i) => kind(i) === k)).length
      if (lacks) await tidy(lacks)
      for (const k in put) if (put[k] > 0) put[k] -= await putKind(k, put[k])
    }
    await puts()
    for (const k in take) while (take[k] > 0) {
      const n = await takeKind(k, Math.min(take[k], w.stack(k)))
      if (!n) break
      take[k] -= n
      if (total(put)) await puts()
    }
    if (total(put)) await puts()
  })
  return !total(take) && !total(put)
}

job.show('looking around')
if (!areas('storage').length) throw fail('NoArea', 'mark a storage area first, with the script Areas')
await job.revive()
await survey(args.look, (text) => job.show(text))
const first = await aim(), ahead = wrong(first)
// What there was when it began, to compare at the end; a job that goes on has it already.
const id = JSON.stringify([args.rules, args.one, args.from]), begun = memory.get('organise before')
const resumed = begun?.id === id && memory.get('job organise')?.state === 'running'
const before: number = resumed ? Math.max(begun.wrong, ahead) : ahead
const lines: string[] = []
for (const [i, r] of written.entries()) {
  const there = (await chestsOf(r.where, reachable())).map(key), all = plus(...there.map((k) => first.target[k] ?? {}))
  const mine = Object.fromEntries(Object.entries(all).filter(([k]) => tests[i](k) && !(r.rest && tests.some((t, j) => j < i && t(k)))))
  lines.push(`${r.what} to ${r.where}: ${list(mine) || 'nothing'}`)
}
if (total(first.astray)) lines.push(`No room where they belong, so they go elsewhere: ${list(first.astray)}`)
let stops = 0
if (ahead && hands(first) >= 2) {
  const way = routing(first.spots, first.target, job.goods(), hands(first), player.pos(), first.stack)
  while (!way.next().done) if (++stops % 5 === 0) await tick()
}
lines.push(ahead ? `${ahead} items to move, opening chests ${stops} times` : 'All is where it should be')
lines.forEach((l) => console.log(l))

/** What a script gives back is its last line, and only outside of any block. */
let result: unknown
let answer = ahead ? args.go : 'yes'
if (answer === 'ask') answer = (await ui.ask(lines.join('\n'), ['Begin', 'Not now'])) === 'Begin' ? 'yes' : 'show'
if (answer === 'yes') {
  if (!resumed) memory.set('organise before', { id, all: sorted(first.all), wrong: ahead })
  job.begin()
  const rested = args.guard ? guard() : () => {}
  try {
    let w = first
    for (let idle = 0, failures = 0, deaths = 0; idle < 3;) {
      try {
        if (await job.revive() && ++deaths > 3) throw fail('Died', 'died again and again; make it safer there first')
        await survey(1e6)
        w = await aim()
        const left = wrong(w)
        if (!left) break
        if (hands(w) < 2) throw fail('Full', 'it takes two free slots in the inventory to move things')
        const way = routing(w.spots, w.target, job.goods(), hands(w), player.pos(), w.stack)
        let went = 0
        for (;;) {
          const { value, done } = way.next()
          if (done) break
          const s = value as Stop, to = Object.keys(s.put).length ? `putting ${list(s.put, 2)} away` : `taking ${list(s.take, 2)}`
          const now: Way = { ...w, spots: w.spots.map((o) => ({ ...o, items: reachable().find((c) => key(c) === o.key)?.items ?? o.items })) }
          job.show(to, before ? Math.max(0, 1 - wrong(now) / before) : 1)
          went++
          if (!(await stop(s, w))) break
        }
        const after = await aim()
        idle = went && wrong(after) < left ? 0 : idle + 1
        failures = 0
      } catch (error) {
        if (job.dead()) continue
        if (!LOST.includes(error.name) || ++failures > 4) throw error
        job.warn(`${error.name}: ${error.message}`)
        container.close()
        await tick(20)
      }
    }
    const was: Count = memory.get('organise before').all, is = sorted(w.all), gone = minus(was, is), more = minus(is, was)
    if (total(gone)) console.warn(`Not in the chests any more: ${list(gone, 20)}`)
    if (total(more)) console.log(`Came in meanwhile: ${list(more, 20)}`)
    const left = wrong(w), text = left ? `${left} items could not be put where they belong` : 'All is where it should be'
    if (left) for (const s of w.spots) { const over = minus(s.items, w.target[s.key]); if (total(over)) console.log(`Still in the chest at ${s.key}: ${list(over)}`) }
    memory.set('organise before')
    job.end('done', text)
    ui.toast('Organise chests', text)
    result = { done: !left, gone, more, astray: w.astray, chests: Object.fromEntries(w.spots.map((s) => [s.key, list(s.items, 60)])) }
  } catch (error) {
    job.end('failed', error.message)
    throw error
  } finally {
    rested()
  }
} else {
  ui.status('Plan shown')
  result = { move: ahead, stops, astray: first.astray, chests: Object.fromEntries(first.spots.map((s) => [s.key, list(first.target[s.key], 60)])) }
}
result
