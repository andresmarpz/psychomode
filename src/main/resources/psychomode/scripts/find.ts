// @name Find in chests
// @description Shows which chests have an item, as far as they were looked into, and marks them.
// @param item text "" An item, a pattern such as *_ore, or a group such as food
// @param look boolean false Look into the chests again first
// @background
import { areas, carried, findChests, list, survey } from './base.ts'
import { matcher, type About } from './layout.ts'

if (!args.item) throw new Error('say which item')
if (!areas('storage').length) throw new Error('mark a storage area first, with the script Areas')
const wanted = matcher(args.item, (id): About | null => { try { return inventory.about(id) } catch { return null } })
if (args.look) await survey(0, (text) => ui.status(text))
const only = (c: Record<string, number>) => Object.fromEntries(Object.entries(c).filter(([k]) => wanted(k)))
const found = (await findChests()).map((c) => ({ x: c.x, y: c.y, z: c.z, items: only(c.items) })).filter((c) => Object.keys(c.items).length)
for (const c of found) {
  console.log(`${c.x} ${c.y} ${c.z}: ${list(c.items, 20)}`)
  ui.highlight(c, { seconds: 30, label: list(c.items, 3) })
}
const mine = only(carried())
if (Object.keys(mine).length) console.log(`carried: ${list(mine, 20)}`)
ui.status(found.length ? `in ${found.length} chests` : 'in none of the chests')
if (found.length) await tick(600)
found
