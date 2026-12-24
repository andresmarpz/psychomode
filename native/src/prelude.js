// Runs once when the engine starts; what it returns are globals of every script. Host functions are read when a
// helper is called, never here.

/** Calls fn for every event of a type, one at a time. Returns a function that stops it. */
const on = (type, fn) => {
  let live = true
  __listen(type)
  ;(async () => {
    while (live) {
      for (const event of await __next(type)) {
        if (!live) return
        try { await fn(event) } catch (error) { console.error(`on("${type}"): ${error?.message ?? error}`) }
      }
    }
  })()
  return () => { live = false }
}

/** The next event of a type, or null after `ticks` ticks. */
const next = async (type, ticks = Infinity) => {
  __listen(type)
  const event = __next(type).then((events) => events[0])
  return ticks === Infinity ? await event : await Promise.race([event, tick(ticks).then(() => null)])
}

/** Checks every tick until test() gives something truthy, and returns it; null after `limit` ticks, however long a test takes. */
const until = async (test, limit = Infinity) => {
  const from = ticks()
  while (true) {
    const value = await test()
    if (value) return value
    if (ticks() - from >= limit) return null
    await tick()
  }
}

/** Runs fn every `ticks` ticks, never overlapping. Returns a function that stops it. */
const every = (ticks, fn) => {
  let live = true
  ;(async () => {
    while (live) {
      try { await fn() } catch (error) { console.error(`every: ${error?.message ?? error}`) }
      await tick(ticks)
    }
  })()
  return () => { live = false }
}

/** Waits a number of seconds. */
const sleep = (seconds) => tick(Math.max(1, Math.round(seconds * 20)))

/** Runs fn while this script alone moves the character. A higher priority interrupts a lower one. */
const withBody = async (fn, options = {}) => {
  await body.take(options.priority ?? 0)
  try { return await fn() } finally { body.free() }
}

/** The blocks of a box, copied at once: `state(x, y, z)` is "oak_log[axis=y]" where `block(x, y, z)` is "oak_log". */
const region = (from, to) => {
  const r = world.__region(from.x, from.y, from.z, to.x, to.y, to.z)
  const { min, size, palette, data } = r
  const index = (x, y, z) => {
    const dx = x - min.x, dy = y - min.y, dz = z - min.z
    return dx < 0 || dy < 0 || dz < 0 || dx >= size.x || dy >= size.y || dz >= size.z ? -1 : (dy * size.z + dz) * size.x + dx
  }
  return {
    min, size, palette, data,
    state: (x, y, z) => { const i = index(x, y, z); return i < 0 ? null : palette[data[i]] },
    block: (x, y, z) => { const i = index(x, y, z); return i < 0 ? null : palette[data[i]].split("[")[0] },
  }
}

return { on, next, until, every, sleep, withBody, region }
