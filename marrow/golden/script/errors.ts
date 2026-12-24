function thrower(kind: number): never {
  if (kind === 0) throw new Error('plain')
  if (kind === 1) throw new TypeError('typed')
  if (kind === 2) throw 'a text'
  if (kind === 3) (null as any).x
  if (kind === 4) throw { code: 4 }
  throw RangeError('without new')
}
for (let i = 0; i <= 5; i++) {
  try {
    thrower(i)
  } catch (e: any) {
    console.log(e.name, e.message, typeof e, e instanceof Error, e instanceof TypeError, e.code)
  }
}
let trail = ''
function leave(how: string): string {
  for (let i = 0; i < 3; i++) {
    try {
      try {
        if (how === 'return') return 'returned'
        if (how === 'break') break
        if (how === 'continue') continue
        if (how === 'throw') throw new Error('inner')
        trail += 'body '
      } finally {
        trail += 'inner' + i + ' '
      }
    } catch (e: any) {
      trail += 'caught ' + e.message + ' '
    } finally {
      trail += 'outer' + i + ' '
    }
  }
  return 'fell out'
}
for (const how of ['return', 'break', 'continue', 'throw', 'run']) { trail = ''; console.log(leave(how), '|', trail) }
try { try { throw 1 } finally { console.log('passing') } } catch (n) { console.log('got', n) }
function over() { try { return 'try' } finally { return 'finally' } }
console.log(over())
async function failing() { await tick(); throw new Error('later') }
try { await failing() } catch (e: any) { console.log('awaited', e.message) }
async function guarded() {
  try {
    await tick()
    await failing()
  } catch (e: any) {
    return 'inside ' + e.message
  }
}
console.log(await guarded())
try { undefinedName() } catch (e: any) { console.log(e.name) }
function deep(n: number): number { return deep(n + 1) }
try { deep(0) } catch (e: any) { console.log(e.name, e.message) }
const { message } = new Error('taken apart')
console.log(message)
throw new TypeError('not caught')
