// @library
// Bigger steps made of the game's functions, for other scripts: import { gather, make } from './lib.ts'
// To change it, copy it under another name; this one is replaced by updates while it is unchanged.

export const FILLERS = ['dirt', 'cobblestone', 'cobbled_deepslate', 'netherrack', 'andesite', 'diorite', 'granite', 'tuff']

export const distance = (a: Pos, b: Pos) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** Goes to a block that has a menu and opens it. */
export async function open(at: Pos) {
  await player.goTo(at, { see: true })
  await player.interact(at, { menu: true })
  return container.state()!
}

/** Walks over what lies on the ground nearby. */
export async function pickUp(items: Names = '*', range = 8) {
  const names = [items].flat()
  const wanted = (e: Entity) => names.some((n) => n === '*' || n === e.item!.id || (n.includes('*') && new RegExp(`^${n.replaceAll('*', '.*')}$`).test(e.item!.id)))
  const given = new Set<number>()
  while (inventory.free() > 0) {
    const drop = world.entities({ type: 'item', range }).find((e) => !given.has(e.id) && wanted(e))
    if (!drop) return
    given.add(drop.id)
    try {
      await player.goTo(drop, { reach: 1, minutes: 0.3 })
      await until(() => !world.entity(drop), 15)
    } catch { /* out of reach: leave it */ }
  }
}

/**
 * Mines blocks nearby until so many of the item they give are in the inventory. Returns how many there are.
 * gather('*_log', 16)   gather('stone', 64, { item: 'cobblestone' })
 */
export async function gather(blocks: Names, count: number, options: { item?: Names; range?: number; dig?: boolean; onProgress?: (have: number) => void } = {}) {
  const item = options.item ?? blocks
  const skip = new Set<string>()
  const key = (p: Pos) => `${p.x} ${p.y} ${p.z}`
  while (inventory.count(item) < count) {
    options.onProgress?.(inventory.count(item))
    const found = (await world.find(blocks, { range: options.range ?? 48, limit: 64 })).filter((b) => !skip.has(key(b)))
    if (!found.length) break
    try {
      // Leaves are broken only when there is no other way, such as down from a tree.
      await player.goTo(found, { see: true }).catch((error) => {
        if (error.name !== 'NoPath') throw error
        return player.goTo(found, { see: true, dig: options.dig || '*_leaves' })
      })
    } catch (error) {
      if (!['NoPath', 'Stuck', 'Unsafe'].includes(error.name)) throw error
      found.forEach((b) => skip.add(key(b)))
      continue
    }
    // Everything within reach from here, nearest first.
    const eye = { ...player.pos(), y: player.pos().y + 1.6 }
    let mined = 0
    for (const b of found.filter((b) => distance({ x: b.x + 0.5, y: b.y + 0.5, z: b.z + 0.5 }, eye) < 4.6)) {
      if (inventory.count(item) + mined >= count) break
      if (!world.sees(b)) continue
      try {
        await player.mine(b, { drop: true })
        mined++
      } catch (error) {
        if (error.name === 'NoTool') throw error
        if (!['Unreachable', 'Unsafe'].includes(error.name)) throw error
      }
    }
    if (!mined) skip.add(key(found[0]))
    await tick(4)
    await pickUp('*', 6)
  }
  return inventory.count(item)
}

/** Whether a source comes back when it is taken: it has two others beside it, and a floor. */
function endless(w: Pos) {
  const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([x, z]) => world.is({ x: w.x + x, y: w.y, z: w.z + z }, 'water[level=0]'))
  return beside.length > 1 && !world.is({ ...w, y: w.y - 1 }, ['air', 'water'])
}

/**
 * Fills empty buckets with water nearby, until there are so many. `keep` tells which water to leave alone, unless it
 * comes back by itself.
 */
export async function fillBuckets(count: number, keep: (p: Pos) => boolean = () => false) {
  const skip = new Set<string>()
  while (inventory.count('water_bucket') < count && inventory.count('bucket')) {
    const water = (await world.find('water[level=0]', { range: 48, limit: 200 })).filter((w) => (!keep(w) || endless(w)) && !skip.has(`${w.x} ${w.y} ${w.z}`) && !world.is({ ...w, y: w.y + 1 }, 'water'))
    if (!water.length) break
    const had = inventory.count('water_bucket')
    try {
      await player.goTo(water, { see: true })
      const seen = water.find((w) => world.sees(w))
      if (seen) await player.interact(seen, { item: 'bucket' })
      if (seen && await until(() => inventory.count('water_bucket') > had, 10)) continue
    } catch (error) {
      if (!['NoPath', 'Stuck', 'Unreachable', 'Unsafe'].includes(error.name)) throw error
      if (error.name === 'NoPath') break
    }
    skip.add(`${water[0].x} ${water[0].y} ${water[0].z}`)
  }
  return inventory.count('water_bucket')
}

const CHESTS = ['chest', 'trapped_chest', 'barrel']

/** Takes items from chests nearby, looking into each once. Returns what is still missing. */
export async function fetch(items: Record<string, number>, range = 24, near?: Pos) {
  const missing = { ...items }
  const lacks = () => Object.keys(missing).filter((id) => missing[id] > 0)
  for (const id of lacks()) missing[id] -= inventory.count(id)
  if (!lacks().length) return {}
  const seen = store.get('chests', {})
  const chests = await world.find(CHESTS, { range, limit: 200, near })
  // Ones that had something of it the last time come first.
  const promising = (c: Pos) => (seen[`${c.x} ${c.y} ${c.z}`] ?? ['?']).some((id: string) => id === '?' || missing[id] > 0)
  for (const chest of [...chests.filter(promising), ...chests.filter((c) => !promising(c))]) {
    if (!lacks().length || inventory.free() < 2) break
    if (chest.block.includes('type=right')) continue
    try {
      const inside = await open(chest)
      for (const id of lacks()) if (inside.items.some((i) => i.id === id)) missing[id] -= await container.take(id, missing[id])
      seen[`${chest.x} ${chest.y} ${chest.z}`] = [...new Set((container.state()?.items ?? []).map((i) => i.id))]
    } catch (error) {
      if (!['NoPath', 'Unreachable', 'NoMenu', 'Stuck'].includes(error.name)) throw error
    }
    container.close()
    await tick(2)
  }
  store.set('chests', seen)
  return Object.fromEntries(lacks().map((id) => [id, missing[id]]))
}

/** Finds the steps to craft an item from what is there, or null when something is missing. */
function plan(item: string, count: number, have: Map<string, number>, depth = 0): { id: string; count: number; table: boolean }[] | null {
  for (const r of inventory.recipes(item).filter((r) => r.type === 'crafting')) {
    const left = new Map(have)
    const sets = Math.ceil(count / r.count)
    const steps: { id: string; count: number; table: boolean }[] = []
    const enough = r.ingredients.every(({ any, count: each }) => {
      let need = each * sets
      for (const id of any) {
        const used = Math.min(need, left.get(id) ?? 0)
        left.set(id, (left.get(id) ?? 0) - used)
        need -= used
      }
      if (!need) return true
      if (depth > 3) return false
      for (const id of any) {
        const before = plan(id, need, left, depth + 1)
        if (before) return steps.push(...before)
      }
      return false
    })
    if (!enough) continue
    have.clear()
    left.forEach((n, id) => have.set(id, n))
    return [...steps, { id: item, count: sets * r.count, table: r.table }]
  }
  return null
}

/** Goes to a crafting table nearby, or puts one down. Returns how to clean up. */
export async function table(range = 16) {
  const [near] = await world.find('crafting_table', { range, limit: 1 })
  if (near) {
    try {
      await player.goTo(near, { see: true })
      return async () => {}
    } catch { /* behind a wall: use an own one */ }
  }
  if (!inventory.count('crafting_table') && !(await make('crafting_table'))) throw new Error('no crafting table, and no wood for one')
  const { block: feet } = player.state()
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
    const at = { x: feet.x + dx, y: feet.y, z: feet.z + dz }
    if (world.block(at) !== 'air' || world.block({ ...at, y: at.y - 1 }) === 'air') continue
    try {
      await player.place(at, 'crafting_table')
    } catch { continue }
    return async () => {
      await player.mine(at)
      await pickUp('crafting_table', 4)
    }
  }
  throw new Error('no place for a crafting table here')
}

function steps(item: string, count: number) {
  const have = new Map<string, number>()
  for (const i of inventory.items()) if (i.slot < 36) have.set(i.id, (have.get(i.id) ?? 0) + i.count)
  return plan(item, count, have)
}

/** Crafts an item, and first what it is made of. False when something is missing. */
export async function make(item: string, count = 1) {
  let todo = steps(item, count)
  if (!todo) return false
  let clean: (() => Promise<void>) | null = null
  if (todo.some((s) => s.table)) {
    clean = await table()
    // The table may have taken some of the wood.
    todo = steps(item, count)
  }
  for (const s of todo ?? []) await inventory.craft(s.id, s.count)
  await clean?.()
  return !!todo
}
