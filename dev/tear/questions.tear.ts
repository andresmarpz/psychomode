// What scripts ask agents: each question ends exactly once, by an answer, by its time, or with the script.
import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt'
import { java } from './java.ts'

type Act =
  | { what: 'ask'; run: number; call: number; until: number }
  | { what: 'answer'; id: number }
  | { what: 'time'; now: number }
  | { what: 'cancel'; call: number }
  | { what: 'stop'; run: number }
interface Snap { answered: [number, string][]; refused: string; open: number[] }
/** `id` is that of the question, `call` of the script's call that waits for it. */
interface Asked { id: number; run: number; call: number; until: number; open: boolean }
interface State { now: number; asked: Asked[]; stopped: number[]; due: [number, string][]; refuse: boolean }

const game = host<{ last: Snap }, Act, Snap, Snap>({
  open: async () => ({ last: await java<Snap>({ op: 'questions', what: 'new' }) }),
  act: async (app, a) => (app.last = await java<Snap>({ op: 'questions', ...a })),
  observe: (app) => app.last,
})

export default test<Act, State, { game: typeof game }>({
  id: 'questions',
  maxSteps: 14,
  hosts: { game },
  state: () => ({ now: 0, asked: [], stopped: [], due: [], refuse: false }),
  choices(w): Choice<Act>[] {
    const { now, asked, stopped } = w.state, out: Choice<Act>[] = []
    for (const run of [1, 2]) {
      if (stopped.includes(run)) continue
      for (const wait of [0, 1, 3]) out.push(choice<Act>({ what: 'ask', run, call: 100 + asked.length, until: now + wait }, 2))
      out.push(choice<Act>({ what: 'stop', run }))
    }
    // Also ones that have ended, and one that never was.
    for (let id = 1; id <= asked.length + 1; id++) out.push(choice<Act>({ what: 'answer', id }, 2))
    for (const q of asked) if (q.open) out.push(choice<Act>({ what: 'cancel', call: q.call }))
    for (const more of [0, 1, 2]) out.push(choice<Act>({ what: 'time', now: now + more }, 2))
    return out
  },
  act(w, a) {
    const s = w.state
    s.due = []
    s.refuse = false
    if (a.what === 'ask') s.asked.push({ id: s.asked.length + 1, run: a.run, call: a.call, until: a.until, open: true })
    if (a.what === 'answer') {
      const q = s.asked[a.id - 1]
      if (q?.open) { s.due.push([q.call, `answer ${q.id}`]); q.open = false } else s.refuse = true
    }
    if (a.what === 'time') {
      s.now = a.now
      for (const q of s.asked) if (q.open && q.until <= a.now) { s.due.push([q.call, `otherwise ${q.call}`]); q.open = false }
    }
    if (a.what === 'cancel') for (const q of s.asked) if (q.call === a.call) q.open = false
    if (a.what === 'stop') { s.stopped.push(a.run); for (const q of s.asked) if (q.run === a.run) q.open = false }
    w.hosts.game.send(a)
  },
  reply(w, _sent, reply) {
    const { answered, refused } = reply as Snap, { due, refuse } = w.state
    assert(JSON.stringify(answered) === JSON.stringify(due), 'ends-once-with-the-right-answer', `${JSON.stringify(answered)} instead of ${JSON.stringify(due)}`)
    assert(!!refused === refuse, 'a-late-answer-is-refused', refused || 'it was taken')
  },
  check(w) {
    const open = w.state.asked.filter((q) => q.open).map((q) => q.id)
    assert(JSON.stringify(w.snapshots.game.open) === JSON.stringify(open), 'open-until-it-ends', `${w.snapshots.game.open} instead of ${open}`)
  },
})
