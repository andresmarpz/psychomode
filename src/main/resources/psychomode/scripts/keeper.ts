// @name Keeper
// @description Keeps a base as you wish it for as long as it runs: enough of things in certain chests, chests in order, fields harvested and planted, furnaces emptied and filled. Says what it lacks.
// @param wishes text "" What there should always be, and where: "2 stacks cooked food: pantry; 3 stacks torches: 10 64 -20; 1 stack iron: here". Where: a storage area, a position, near a block, or here for the chest looked at
// @param order text "" Which things go in which chest, by rules as in Organise chests: "ores: mine; rest: overflow"; empty to leave them where they are
// @param fields boolean true Harvest what is ripe in the areas marked for farming, and plant it again
// @param furnaces boolean true Empty the furnaces in the storage areas, whoever filled them
// @param smelt text "" What to cook whenever there is some: "raw iron, raw gold, sand"
// @param gather boolean true Take what is missing out of the gather areas
// @param look number 10 Looks again into chests it has not seen for so many minutes
// @param once boolean false Stop when nothing is left to do, instead of resting until there is
// @param go choice(ask|show|yes) ask Ask before it begins, only show the plan, or just do it
// @param guard boolean true Fight and eat meanwhile
import { Getter, Job, LOST, afresh, anyReady, areas, carried, describe, fail, guard, key, list, minus, plus, reachable, relieve, stock, survey, unattended, words } from './base.ts'
import { glean, harvest, lookAtFields, plantable } from './fields.ts'
import { layout, matcher, parseRules, type Placing } from './layout.ts'
import { total, type Count, type Plan } from './plan.ts'
import { about, chestsOf, fixHere, groupOf, hands, round, sorted, spotsOf, stacksOf, wrong, type Way } from './sort.ts'
import { orders } from './lib.ts'
import { claim, parseWishes, say, type Asked } from './wishes.ts'

/** What the options say; it throws when they make no sense. */
function read() {
  args.wishes = fixHere(args.wishes)
  args.order = fixHere(args.order)
  return {
    wishes: parseWishes(args.wishes).map((w) => ({ ...w, test: matcher(w.what, about) })),
    rules: parseRules(args.order).map((r) => ({ ...r, test: r.rest ? () => true : matcher(r.what, about) })),
    smelts: args.smelt.trim() ? matcher(args.smelt, about) : null,
  }
}
let { wishes, rules, smelts } = read()
const farms = () => args.fields && areas('farm').length > 0
if (!areas('storage').length) throw fail('NoArea', 'mark a storage area first, with the script Areas')
if (!wishes.length && !rules.length && !smelts && !farms() && !args.furnaces) throw new Error('say what there should always be, such as "2 stacks cooked food: pantry"')
const job = new Job('keeper')

const order = orders(args)
let obeyed = { ...args }
/** Goes by new wishes from now on; when they make no sense, by the ones before. */
function obey() {
  if (!order.changed()) return
  order.take()
  try {
    ({ wishes, rules, smelts } = read())
    obeyed = { ...args }
    // The new ones are filled up at once, and what was given up before may matter again.
    memory.set('keeper fills', true)
    afresh()
  } catch (error) {
    Object.assign(args, obeyed)
    console.warn(`goes on with the wishes from before: ${error.message}`)
    agent.tell(`The keeper goes on with the wishes from before: ${error.message}`)
    ui.toast('Keeper', error.message)
  }
}

// ---------- what is wished for, and what is lacking ----------

interface View extends Way { short: number[]; full: boolean[]; claimed: Count; astray: Count }
/** What should be where, from what there is now. As long as nothing comes or goes it stays the same. */
async function view(): Promise<View> {
  const chests = reachable().filter((c) => c.seen), loose = job.goods(), stack = stacksOf(chests), spots = spotsOf(chests)
  const asked: Asked[] = []
  for (const w of wishes) asked.push({ ...w, spots: (await chestsOf(w.where, chests)).map(key) })
  const same = JSON.stringify([args.wishes, args.order, sorted(plus(loose, ...chests.map((c) => c.items))), spots.map((s) => [s.key, s.size])]), before = memory.get('keeper target')
  if (before?.same === same) return { ...before.is, spots, stack }
  const c = claim(spots, loose, asked, stack, rules.length > 0), claimed = plus(...Object.values(c.claimed))
  let { target } = c, astray = c.over
  if (rules.length) {
    // The rules share out what no wish claims, in the room that is left.
    const slots = (items: Count) => Object.keys(items).reduce((n, k) => n + Math.ceil(items[k] / stack(k)), 0)
    const rest = minus(plus(loose, ...spots.map((s) => s.items)), claimed), left = { ...rest }
    const others = spots.map((s) => {
      const items: Count = {}
      for (const k in s.items) { const n = Math.min(left[k] ?? 0, s.items[k]); if (n > 0) { items[k] = n; left[k] -= n } }
      return { ...s, size: s.size - slots(c.claimed[s.key]), items }
    })
    const placings: Placing[] = []
    for (const r of rules) placings.push({ test: r.test, spots: (await chestsOf(r.where, chests)).map(key), amount: r.amount, stacks: r.stacks, rest: r.rest })
    const l = layout(others, Object.fromEntries(Object.entries(left).filter(([, n]) => n > 0)), placings, { stack, group: groupOf })
    target = Object.fromEntries(spots.map((s) => [s.key, plus(c.claimed[s.key], l.target[s.key])]))
    astray = l.astray
  }
  const is = { target, short: c.short, full: c.full, claimed, astray }
  memory.set('keeper target', { same, is })
  return { ...is, spots, stack }
}

/** Items there are ways to make, for wishes that name a group and not one item. */
let makeable: string[] | null = null
const choices = (test: (kind: string) => boolean) => {
  makeable ??= [...new Set(inventory.recipes('*').filter((r) => !r.at || r.at === 'crafting_table' || r.at === 'furnace').map((r) => r.id))]
  return makeable.filter(test)
}

let needs: Count = {}, lacks: string[] = []
let getter = new Getter(job, () => ({ ...needs }), { gather: args.gather, away: put, own: false })
/** A wish is filled up once a quarter of it is gone, and then to the top: nobody walks for a single torch. */
const LOW = 0.25
const filling = () => memory.get('keeper fills', false) as boolean

/** Works out what to get. What the wishes claim is needed too, so that it is not used up for others. */
async function want(v: View): Promise<Plan | null> {
  needs = Object.fromEntries(Object.entries(v.claimed).filter(([k]) => !k.includes(' ')))
  lacks = []
  if (!v.short.some((s) => s >= LOW || s > 0 && (filling() || args.once))) return null
  memory.set('keeper fills', true)
  const cooking = minus(getter.have(), plus(stock(), job.goods()))
  for (const [i, w] of wishes.entries()) {
    let left = v.short[i] * w.amount
    if (left <= 1e-9 || v.full[i]) continue
    const size = (id: string) => w.stacks ? v.stack(id) : 1
    for (const id in cooking) if (w.test(id) && left > 0) {
      const n = Math.min(cooking[id], Math.ceil(left * size(id) - 1e-6))
      needs[id] = (needs[id] ?? 0) + n
      cooking[id] -= n
      left = Math.max(0, left - n / size(id))
    }
    const missing: Count = {}
    const some = choices(w.test), exact = about(w.what.replaceAll(' ', '_')) ? [w.what.replaceAll(' ', '_')] : []
    for (const id of (some.length ? some : exact).slice(0, 40)) {
      if (left <= 1e-9) break
      const n = Math.ceil(left * size(id) - 1e-6), p = await getter.plan({ ...needs, [id]: (needs[id] ?? 0) + n }), got = n - Math.min(n, p.short[id] ?? 0)
      if (got > 0) { needs[id] = (needs[id] ?? 0) + got; left = Math.max(0, left - got / size(id)) }
      if (some.length < 2) Object.assign(missing, p.missing)
    }
    if (left > 1e-9) {
      const n = w.stacks ? `${Math.round(left * 100) / 100} stacks` : `${Math.ceil(left)}`
      lacks.push(`${n} ${words(w.what)} for ${w.where}${total(missing) ? `; bring ${list(missing, 4)}` : ''}`)
    }
  }
  return getter.plan()
}

// ---------- chores ----------

/** Brings things where they belong: one round. */
async function put() {
  const v = await view(), before = wrong(v, job)
  if (!before) return false
  if (total(job.goods()) && total(minus(job.goods(), plus(...v.spots.map((s) => minus(v.target[s.key], s.items)))))) throw fail('NoRoom', `the chests have no room for ${list(job.goods())}`)
  if (hands(v, job) < 2) throw fail('Full', 'it takes two free slots in the inventory to move things')
  await round(v, job, (text) => job.show(text))
  if (wrong(await view(), job) >= before) throw fail('Stuck', 'things do not get where they belong')
  return true
}

/** Does the most useful thing there is to do. Gives false when there is nothing, or when only furnaces are at work. */
async function chore(): Promise<boolean> {
  await survey(args.look, (text) => job.show(text))
  const v = await view()
  await want(v)
  // What is lacking comes first; it also brings in what is ready, and puts away what is carried.
  const { did } = await getter.step()
  if (did === 'trip') return true
  if (did === 'done') memory.set('keeper fills')
  if (args.furnaces) {
    const out = await unattended(args.look)
    if (out.length) { job.show('looking into the furnaces'); await relieve(out); return true }
  }
  if (farms()) {
    if (await glean((text) => job.show(text))) return true
    const f = await lookAtFields(), todo = f.ripe.length + plantable(f, job).length, all = f.ripe.length + f.bare.length + f.growing
    // Not for every single ear.
    if (todo && (args.once || todo >= Math.min(64, all / 4))) {
      const { harvested, planted, trouble } = await harvest(job, (text) => job.show(text))
      if (harvested + planted) return true
      job.warn(`the field could not be got at${trouble && `: ${trouble}`}`)
    }
    if (f.unseen.length && ticks() - wentToSee > args.look * 1200) {
      wentToSee = ticks()
      for (const a of areas('farm').filter((a) => f.unseen.includes(a.name))) { job.show(`going to see ${a.name}`); await player.goTo({ x: Math.round((a.from.x + a.to.x) / 2), z: Math.round((a.from.z + a.to.z) / 2) }, { within: 12 }) }
      return true
    }
  }
  if (smelts) {
    const how = await getter.cookUp(smelts)
    if (how === 'went') return true
    if (how === 'fuel') lacks.push('coal for the furnaces')
  }
  waits = did === 'waits'
  return await put()
}
let waits = false, wentToSee = -Infinity

/** Rests until there may be something to do again. */
async function rest(text: string) {
  // By the clock, as the age of what it saw in the chests is.
  const free = !total(job.goods()), from = Date.now(), minutes = () => (Date.now() - from) / 60000
  if (free) job.rests(true)
  while (minutes() < args.look) {
    const left = Math.ceil(args.look - minutes())
    job.show(`${text}; looks again in ${left} min`, 1)
    await tick(100)
    if (order.changed() || player.state().dead || job.dead() || anyReady()) break
    if (args.furnaces && (await unattended(Infinity)).length) break
    if (farms()) { const f = await lookAtFields(); if (f.ripe.length && f.ripe.length >= Math.min(64, (f.ripe.length + f.bare.length + f.growing) / 4)) break }
  }
  if (free && !job.dead()) job.rests(false)
  afresh()
}

// ---------- the job ----------

/** Comes back first if it has died, also when it dies on the way. */
async function look() {
  for (let deaths = 0; ; deaths++) {
    try {
      job.show('looking around')
      await job.revive()
      await survey(args.look, (text) => job.show(text))
      const first = await view()
      return { first, plan: await want(first), field: farms() ? await lookAtFields() : null }
    } catch (error) {
      if (!job.dead() || deaths > 3) throw error
    }
  }
}
const { first, plan, field } = await look()
const lines = wishes.map((w, i) => `${say(w)} in ${w.where}: ${first.short[i] ? `${Math.floor((1 - first.short[i]) * 100)} % is there` : 'all there'}${first.full[i] ? ', and no room for more' : ''}`)
if (plan) lines.push(...describe({ ...plan, take: {} }))
const away = wrong(first, job)
if (away) lines.push(`${away} items to put where they belong`)
if (total(first.astray)) lines.push(`No room where they belong, so they go elsewhere: ${list(first.astray)}`)
if (field) lines.push(`Fields: ${field.ripe.length} ripe, ${field.bare.length} bare, ${field.growing} growing`)
lines.push(...lacks.map((l) => `Lacks ${l}`))
lines.forEach((l) => console.log(l))

/** What a script gives back is its last line, and only outside of any block. */
let result: unknown
let answer = job.resumed ? 'yes' : args.go
if (answer === 'ask') answer = (await ui.ask(lines.join('\n') || 'All is well. Keep it so?', ['Begin', 'Not now'])) === 'Begin' ? 'yes' : 'show'
if (answer === 'yes') {
  job.begin()
  const rested = args.guard ? guard() : () => {}
  let told = ''
  try {
    for (let failures = 0, deaths: number[] = []; ;) {
      let trouble = ''
      if (order.changed()) {
        obey()
        getter = new Getter(job, () => ({ ...needs }), { gather: args.gather, away: put, own: false })
        failures = 0
      }
      try {
        if (await job.revive()) {
          deaths = [...deaths.filter((t) => ticks() - t < 12000), ticks()]
          if (deaths.length > 3) throw fail('Died', 'died again and again; make it safer there first')
        }
        waits = false
        if (await chore()) { failures = 0; continue }
      } catch (error) {
        if (error.name === 'Died' && deaths.length > 3) throw error
        if (job.dead()) continue
        // It was broken off for them; what it carries is put away by the new ones.
        if (order.changed()) { container.close(); continue }
        if (![...LOST, 'NoRoom', 'NoWay', 'NoChest', 'NoArea'].includes(error.name)) throw error
        container.close()
        trouble = error.message || error.name
        // At once again a few times: mostly something was only in the way.
        if (LOST.includes(error.name) && ++failures <= 4) { job.warn(`${error.name}: ${trouble}`); await tick(20); continue }
        failures = 0
      }
      if (order.changed()) continue
      if (waits && !trouble) { job.show('waiting for the furnaces'); await until(() => anyReady() || order.changed(), 1200); continue }
      const problem = [trouble, ...lacks.map((l) => `lacks ${l}`)].filter(Boolean).join('; '), text = problem || 'All is well'
      if (problem !== told) { told = problem; if (problem) { console.warn(problem); ui.toast('Keeper', problem) } else ui.toast('Keeper', 'All is well') }
      if (args.once) {
        job.end('done', text)
        result = { well: !problem, trouble, lacks, carried: carried() }
        break
      }
      await rest(text)
    }
  } catch (error) {
    job.end('failed', error.message)
    throw error
  } finally {
    rested()
  }
} else {
  ui.status('Plan shown')
  result = { wishes: lines, steps: plan?.steps.map((s) => `${s.do} ${s.count} ${s.id}`) ?? [], lacks, move: away }
}
result
