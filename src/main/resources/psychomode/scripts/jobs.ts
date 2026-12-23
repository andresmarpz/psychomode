// @name Jobs
// @description Goes on with a job that was not finished, such as after a restart. Start it with the world to be asked then.
// @param do choice(ask|resume|list|forget) ask Ask, go on with the last one, list them, or forget them
import type { JobRecord } from './base.ts'

const all = Object.entries(memory.get()).filter(([k]) => k.startsWith('job ')).map(([k, v]) => ({ key: k, ...(v as JobRecord) })).sort((a, b) => b.changed - a.changed)
const running = new Set(scripts.list().filter((s) => s.state === 'running' || s.state === 'waiting' || s.state === 'paused').map((s) => s.name))
const open = all.filter((j) => j.state === 'running' && !running.has(j.script))
const say = (j: JobRecord) => `${j.script}: ${running.has(j.script) ? 'running' : j.state === 'running' ? 'not finished' : j.state}, ${Math.round(j.progress * 100)} %, ${j.note}`

/** With the options it had, and without asking again. */
const resume = (j: JobRecord) => { scripts.run(j.script, { ...j.args }); return `goes on with ${j.script}` }

let result: unknown
if (args.do === 'list') {
  all.forEach((j) => console.log(say(j)))
  result = all.map((j) => ({ job: j.script, state: running.has(j.script) ? 'running' : j.state === 'running' ? 'not finished' : j.state, progress: j.progress, note: j.note, options: j.args }))
} else if (args.do === 'forget') {
  open.forEach((j) => memory.set(j.key, { ...j, state: 'failed' }))
  result = `forgot ${open.length}`
} else if (!open.length) {
  result = 'no job is left unfinished'
} else if (args.do === 'resume') {
  result = resume(open[0])
} else {
  const answer = await ui.ask(`${open[0].script} was not finished (${Math.round(open[0].progress * 100)} %, ${open[0].note}). Go on with it?`, ['Go on', 'Not now'])
  result = answer === 'Go on' ? resume(open[0]) : 'left as it is'
}
ui.status(typeof result === 'string' ? result : `${all.length} jobs`)
result
