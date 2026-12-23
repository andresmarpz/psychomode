// Who holds the character: scripts take it, act, free it, stop, and interrupt one another, in any order.
import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt'
import { java } from './java.ts'

/** Script 4 is called by script 1, so they have the character together. */
const PARENTS: Record<number, number> = { 4: 1 }
const root = (run: number) => PARENTS[run] ?? run

type Act =
  | { what: 'take'; run: number; priority: number; call: number }
  | { what: 'act'; run: number; uses: number; call: number }
  | { what: 'free' | 'stop'; run: number }
  | { what: 'done' | 'cancel'; call: number }
interface Snap { holder: number; running: { run: number; call: number; uses: number }[]; still: number[]; resolved: [number, string][] }
interface Call { run: number; priority?: number }
/** `taken` has the priority of each time a script has taken it. */
interface State { calls: number; open: Record<string, Call>; taken: Record<string, number[]>; stopped: number[] }

const body = host<{ last: Snap }, Act, Snap, Snap>({
  open: async () => ({ last: await java<Snap>({ op: 'turns', what: 'new', parents: PARENTS }) }),
  act: async (app, a) => (app.last = await java<Snap>({ op: 'turns', ...a })),
  observe: (app) => app.last,
})

export default test<Act, State, { body: typeof body }>({
  id: 'turns',
  maxSteps: 14,
  hosts: { body },
  state: () => ({ calls: 0, open: {}, taken: {}, stopped: [] }),
  choices(w): Choice<Act>[] {
    const { open, taken, stopped } = w.state, { running, still } = w.snapshots.body ?? { running: [], still: [] }
    const out: Choice<Act>[] = [], call = w.state.calls + 1
    for (const run of [1, 2, 3, 4]) {
      if (stopped.includes(run) || stopped.includes(root(run))) continue
      // The player may stop a script at any time; one that stands still does nothing itself.
      out.push(choice<Act>({ what: 'stop', run }))
      if (still.includes(root(run))) continue
      for (const priority of [0, 1, 2]) out.push(choice<Act>({ what: 'take', run, priority, call }, 2))
      for (const uses of [1, 2, 3]) out.push(choice<Act>({ what: 'act', run, uses, call }, 2))
      if (taken[run]?.length) out.push(choice<Act>({ what: 'free', run }, 6))
      for (const [id, c] of Object.entries(open)) if (c.run === run) out.push(choice<Act>({ what: 'cancel', call: +id }))
    }
    for (const a of running) out.push(choice<Act>({ what: 'done', call: a.call }, 4))
    return out
  },
  act(w, a) {
    const s = w.state
    if (a.what === 'take' || a.what === 'act') {
      s.calls = a.call
      s.open[a.call] = { run: a.run, ...(a.what === 'take' ? { priority: a.priority } : {}) }
    }
    if (a.what === 'free') s.taken[a.run].pop()
    if (a.what === 'cancel') delete s.open[a.call]
    if (a.what === 'stop') {
      // A script that ends takes along those it called.
      for (const run of [1, 2, 3, 4].filter((r) => r === a.run || root(r) === a.run && !s.stopped.includes(r)).sort((x, y) => y - x)) {
        s.stopped.push(run)
        delete s.taken[run]
        for (const [id, c] of Object.entries(s.open)) if (c.run === run) delete s.open[id]
        w.hosts.body.send({ what: 'stop', run })
      }
      return
    }
    w.hosts.body.send(a)
  },
  reply(w, _sent, reply) {
    for (const [call, how] of (reply as Snap).resolved) {
      const c = w.state.open[call]
      assert(c, 'answered-once', `call ${call} was answered (${how}) though nobody waits for it`)
      if (c.priority !== undefined && how === 'ok') (w.state.taken[c.run] ??= []).push(c.priority)
      delete w.state.open[call]
    }
  },
  check(w) {
    const { holder, running, still } = w.snapshots.body, { open, taken } = w.state
    const takers = Object.keys(taken).filter((r) => taken[r].length).map((r) => root(+r))
    for (const a of running) {
      assert(root(a.run) === holder, 'only-the-holder-acts', `${a.run} acts while ${holder} holds it`)
      assert(running.every((b) => b === a || !(b.uses & a.uses)), 'one-action-for-a-part', JSON.stringify(running))
    }
    assert(!still.includes(holder), 'the-holder-moves', `${holder} holds it and stands still`)
    for (const r of takers) assert(r === holder || still.includes(r), 'taken-is-held', `${r} has taken it, but ${holder} holds it`)
    const priority = Math.max(0, ...Object.keys(taken).filter((r) => root(+r) === holder).flatMap((r) => taken[r]))
    for (const c of Object.values(open)) assert(!(c.priority! > priority), 'the-most-important-has-it', `${c.run} waits with ${c.priority}, and ${holder} has it with ${priority}`)
    if (!holder) assert(!still.length && !Object.keys(open).length, 'nobody-waits-for-nothing', `still ${still}, open ${JSON.stringify(open)}`)
    if (holder) assert(running.length || takers.includes(holder), 'nobody-holds-it-for-nothing', `${holder} does nothing with it`)
    for (const [id, c] of Object.entries(open)) {
      const runs = running.some((a) => String(a.call) === id)
      assert(runs || root(c.run) !== holder, 'the-holder-waits-for-nobody', `call ${id} of ${c.run} waits for the character that ${holder} has`)
    }
  },
})
