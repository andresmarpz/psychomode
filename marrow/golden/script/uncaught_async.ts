async function f() {
  await tick()
  throw new RangeError('too far')
}
await f()
