// @description Called by the test of scripts.call.
// @param what choice(add|walk|fail|wait|deep|never) add
// @param a number 1
// @param b number 2
let result: unknown = null
if (args.what === 'add') result = { sum: args.a + args.b }
if (args.what === 'walk') { await player.goTo({ x: args.a, z: args.b }); result = player.state().block }
if (args.what === 'fail') player.hold('bedrock')
if (args.what === 'wait') { on('ping', () => scripts.send('*', 'pong')); await forever() }
if (args.what === 'deep') await scripts.call('test/caller', { what: 'deep' })
if (args.what === 'never') await psychomodeDev.never()
result
