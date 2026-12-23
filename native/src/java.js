// `java`: Minecraft's own objects in a script. An object stays in the game; the script holds a stand-in with its number
// (`$java`) and the number of its kind (`$type`). What the stand-in does not have itself is asked of the game, by
// `read` and `write`. The game's side is `Internals.java`.

const VALUE = 1

/** The stand-ins by number, so the same object is always the same stand-in. */
const objects = new Map()
/** The members seen of each kind: VALUE, or the function that calls the method. */
const kinds = new Map()
/** The functions given to Java, and their numbers. */
const given = new Map()

const wrap = (value) => {
  if (value === null || typeof value !== "object") return value
  if (Array.isArray(value)) return value.map(wrap)
  const known = objects.get(value.$java)
  if (known) return known
  const object = __items(stand, read, write)
  Object.defineProperties(object, { $java: { value: value.$java, enumerable: true }, $type: { value: value.$type, enumerable: true } })
  objects.set(value.$java, object)
  return object
}

const give = (value) => {
  if (typeof value !== "function") return value
  let id = given.get(value)
  if (id === undefined) {
    given.set(value, id = given.size + 1)
    on(`$java ${id}`, (args) => value(...args.map(wrap)))
  }
  return { $function: id }
}

const method = (name) => function (...args) {
  if (!this?.$java) throw new TypeError(`${name} was called without its object; keep them together, as in object.${name}()`)
  return wrap(__jvm.call(this.$java, name, args.map(give)))
}

const member = (type, name) => {
  let members = kinds.get(type)
  if (!members) kinds.set(type, members = new Map())
  let found = members.get(name)
  if (!found) members.set(name, found = __jvm.member(type, name) ? method(name) : VALUE)
  return found
}

const INDEX = /^\d+$/

const read = function (key, computed) {
  // What the language itself looks for in an object it awaits.
  if (key === "then") return undefined
  if (computed && INDEX.test(key)) return wrap(__jvm.index(this.$java, +key))
  const found = member(this.$type, key)
  return found === VALUE ? wrap(__jvm.get(this.$java, key)) : found
}

const write = function (key, value, computed) {
  if (computed && INDEX.test(key)) __jvm.setIndex(this.$java, +key, give(value))
  else __jvm.set(this.$java, key, give(value))
}

// Without the names every object of the language has, which Java uses too (valueOf).
const stand = Object.assign(Object.create(null), {
  toString(...args) { return args.length ? wrap(__jvm.call(this.$java, "toString", args.map(give))) : __jvm.text(this.$java) },
  toJSON() { return __jvm.text(this.$java) },
  [Symbol.iterator]() { return java.list(this)[Symbol.iterator]() },
})

const java = {
  type: (name) => wrap(__jvm.type(name)),
  get: (object, field) => wrap(__jvm.get(object.$java, field)),
  set: (object, field, value) => { __jvm.set(object.$java, field, give(value)) },
  has: (object, name) => __jvm.has(object.$type, name),
  is: (object, type) => !!object?.$java && __jvm.is(object.$java, type),
  list: (object) => wrap(__jvm.list(object.$java)),
  array: (type, values) => wrap(__jvm.array(type, values.map(give))),
  callback: (type, fn, returns) => wrap(__jvm.callback(type, typeof fn === "function" ? give(fn) : Object.fromEntries(Object.entries(fn).map(([name, f]) => [name, give(f)])), returns)),
  search: (name, limit) => __jvm.search(name, limit),
  describe: (object, filter) => __jvm.describe(typeof object === "string" ? object : object.$java, filter),
  run: async (executor, object, name, ...args) => wrap(await __jvm.run(executor?.$java ?? null, object.$java, name, args.map(give))),
  wait: async (future) => wrap(await __jvm.wait(future.$java)),
  scope: (fn) => {
    const from = __jvm.mark()
    let kept = []
    try {
      const out = fn()
      if (typeof out?.then === "function") throw new TypeError("java.scope: fn must not be async")
      kept = (Array.isArray(out) ? out : [out]).map((o) => o?.$java).filter((id) => id > from)
      return out
    } finally {
      for (const id of __jvm.releaseAfter(from, kept)) objects.delete(id)
    }
  },
  release: (...all) => {
    const ids = all.map((o) => o.$java)
    __jvm.release(ids)
    for (const id of ids) objects.delete(id)
  },
}

return { java }
