// The limit for what scripts send, on a server that throws out who sends too much. Operators may send as much as they
// like, so it is none for a while.
import { check, done } from './test/check.ts'

// Not by name, which the server would look up at Mojang.
const who = `@a[name=${player.state().name}]`
const sent = { chat: 0, command: 0 }, refused = { chat: 0, command: 0 }
// What an operator sends counts too, and the tests before have sent a lot: that has to run down first, one a second.
await tick(1600)
psychomodeDev.console(`deop ${who}`)
await tick(40)
try {
  const until_ = ticks() + 800
  let i = 0
  while (ticks() < until_) {
    for (const kind of ['chat', 'command'] as const) {
      try {
        if (kind === 'chat') player.chat(`number ${i}`)
        else player.command('list')
        sent[kind]++
      } catch (e) {
        if (e.name !== 'TooMany') throw e
        refused[kind]++
      }
    }
    i++
    await tick()
  }
  await tick(60)
  await check('sends as much as it may for 40 seconds, and is not thrown out', () => world.info().server !== null && sent.chat >= 15 && sent.chat <= 20 && sent.command >= 15 && sent.command <= 20 && refused.chat > 500 || [sent, refused])
  console.log(JSON.stringify({ sent, refused }))
} finally {
  psychomodeDev.console(`op ${who}`)
  await tick(40)
}
done()
