// @name Organise chests
// @description Puts what is in the chests where rules say, and tells where everything is. Nothing is lost, and nothing thrown away.
// @param rules text "" What goes where, the first that fits: "ores: mine; 2 stacks food: 10 64 -20; blocks: near crafting_table; rest: overflow". Left: an item, enchanted_book mending, *_ore, or books, potions, armor, weapons, tools, ores, redstone, food, farm, plants, wood, colors, drops, utility, blocks, things; with a number only so many. Right: a storage area, a position, near a block, or here for the chest looked at
// @param one boolean false One kind for each chest, where a rule says where; what does not fit goes by the next rule
// @param from text "" Only this storage area, and the chests in the rules; empty for all
// @param look number 5 Looks again into chests it has not seen for so many minutes
// @param go choice(ask|show|yes) ask Ask before it begins, only show the plan, or just do it
// @param guard boolean true Fight and eat meanwhile
import { Job, LOST, areas, fail, guard, key, list, minus, plus, reachable, survey, within } from './base.ts'
import { layout, matcher, parseRules, routing, type Placing } from './layout.ts'
import { total, type Count } from './plan.ts'
import { about, chestsOf, fixHere, groupOf, hands, round, sorted, spotsOf, stacksOf, wrong, type Way } from './sort.ts'

args.rules = fixHere(args.rules)
const written = parseRules(args.rules)
if (!written.length) throw new Error('say what goes where, such as "ores: mine; rest: overflow"')
const job = new Job('organise')
const tests = written.map((r) => r.rest ? () => true : matcher(r.what, about))

interface Aim extends Way { astray: Count; all: Count }
/** What should be where, from what there is now. As long as nothing comes or goes it stays the same. */
async function aim(): Promise<Aim> {
  let chests = reachable().filter((c) => c.seen)
  const rules: Placing[] = []
  for (const [i, r] of written.entries()) rules.push({ test: tests[i], spots: (await chestsOf(r.where, chests)).map(key), amount: r.amount, stacks: r.stacks, rest: r.rest })
  const named = new Set(rules.flatMap((r) => r.spots))
  if (args.from) {
    if (!areas('storage', args.from).length) throw new Error(`there is no storage area "${args.from}"`)
    chests = chests.filter((c) => within(args.from)(c) || named.has(key(c)))
  }
  const loose = job.goods(), all = plus(loose, ...chests.map((c) => c.items)), stack = stacksOf(chests), spots = spotsOf(chests)
  const same = JSON.stringify([args.rules, args.one, args.from, sorted(all), spots.map((s) => [s.key, s.size])]), before = memory.get('organise target')
  if (before?.same === same) return { spots, target: before.target, astray: before.astray, stack, all }
  const { target, astray } = layout(spots, loose, rules, { stack, group: groupOf }, args.one)
  memory.set('organise target', { same, target, astray })
  return { spots, target, astray, stack, all }
}

job.show('looking around')
if (!areas('storage').length) throw fail('NoArea', 'mark a storage area first, with the script Areas')
/** Comes back first if it has died, also when it dies while it looks. */
async function look() {
  for (let deaths = 0; ; deaths++) {
    try {
      await job.revive()
      await survey(args.look, (text) => job.show(text))
      return await aim()
    } catch (error) {
      if (!job.dead() || deaths > 3) throw error
    }
  }
}
const first = await look(), ahead = wrong(first, job)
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
if (ahead && hands(first, job) >= 2) {
  const way = routing(first.spots, first.target, job.goods(), hands(first, job), player.pos(), first.stack)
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
        const left = wrong(w, job)
        if (!left) break
        if (hands(w, job) < 2) throw fail('Full', 'it takes two free slots in the inventory to move things')
        const went = await round(w, job, (text, rest) => job.show(text, before ? Math.max(0, 1 - rest / before) : 1))
        const after = await aim()
        idle = went && wrong(after, job) < left ? 0 : idle + 1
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
    const left = wrong(w, job), text = left ? `${left} items could not be put where they belong` : 'All is where it should be'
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
