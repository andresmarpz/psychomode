// Writes marrow/psychomode/item_facts.blood: what `inventory.about` tells of the game's items and Marrow does not.
// The Fabric mod in its test game is asked, so it is what the game itself says. Run again for another game version:
//   node dev/game.mjs up
//   node dev/marrow-items.mjs <minecraft-client.jar>
// It writes recipe_names.blood too, the order of the game's recipes; with "recipes" after the jar only that, which
// needs no game.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const jar = process.argv[2]
if (!jar) throw new Error('node dev/marrow-items.mjs <minecraft-client.jar>')
const entries = execFileSync('tar', ['-tf', jar], { maxBuffer: 1 << 26 }).toString().split(/\r?\n/)
const named = (pattern) => entries.flatMap((e) => e.match(pattern)?.[1] ?? []).sort()
const ids = named(/^assets\/minecraft\/items\/([^/]+)\.json$/).filter((id) => id !== 'air')
const tags = named(/^data\/minecraft\/tags\/item\/(.+)\.json$/)

// The order in which the Fabric mod reads the recipes: of their files' paths, which Windows compares in upper case.
const upper = (name) => `${name}.json`.toUpperCase()
const recipes = named(/^data\/minecraft\/recipe\/(.+)\.json$/).sort((a, b) => (upper(a) < upper(b) ? -1 : 1))
writeFileSync('marrow/psychomode/recipe_names.blood', `// Written by dev/marrow-items.mjs from the game's jar; don't change it by hand.
namespace psychomode

/// The names of the game's recipes, in the order the Fabric mod has them.
pub const RECIPE_NAMES: str = "${recipes.join(' ')}"
`)
console.log(`${recipes.length} recipes`)
if (process.argv[3] === 'recipes') process.exit(0)
const scratch = join(process.env.TEMP ?? '/tmp', 'psychomode-item-facts')
mkdirSync(scratch, { recursive: true })
const script = join(scratch, 'facts.ts')
let said = ''
// In parts, as a run keeps only the end of what it logged.
for (let from = 0; from < ids.length; from += 200) {
  writeFileSync(script, `const ids = ${JSON.stringify(ids.slice(from, from + 200))}
for (let i = 0; i < ids.length; i += 8) {
  console.log('FACTS ' + ids.slice(i, i + 8).map((id) => {
    try {
      const a = inventory.about(id)
      return [id, a.food ?? '', a.fuel ? 1 : '', a.block ?? '', a.worn ?? ''].join('|')
    } catch { return '' }
  }).join(';'))
  await tick(1)
}
console.log('FACTS END')
`)
  const got = execFileSync(process.execPath, ['dev/game.mjs', 'run', script, '60'], { maxBuffer: 1 << 26 }).toString()
  if (!got.includes('FACTS END')) throw new Error(`the game did not tell all:\n${got.slice(-2000)}`)
  said += got
}
const blocks = [], others = [], foods = [], fuels = [], worn = []
let known = 0
for (const [, part] of said.matchAll(/FACTS ([^\r\n]*\|[^\r\n]*)/g)) {
  for (const one of part.split(';')) {
    const [id, food, fuel, block, on] = one.split('|')
    if (!id) continue
    known++
    if (block === id) blocks.push(id)
    else if (block) others.push(`${id}=${block}`)
    if (food) foods.push(`${id}=${food}`)
    if (fuel) fuels.push(id)
    if (on) worn.push(`${id}=${on}`)
  }
}
if (/[^ -~\n]/.test(said.replace(/\r/g, ''))) throw new Error('a line of the answer was cut')
if (known < ids.length * 0.98) throw new Error(`only ${known} of ${ids.length} items were told of`)

const list = (name, doc, all) => `/// ${doc}\npub const ${name}: str = "${all.join(' ')}"\n`
writeFileSync('marrow/psychomode/item_facts.blood', `// Written by dev/marrow-items.mjs from the game's own items; don't change it by hand.
namespace psychomode

${list('OWN_BLOCKS', 'Items that place the block of the same id.', blocks)}
${list('OTHER_BLOCKS', 'Items that place a block of another id.', others)}
${list('FOODS', 'How much each food fills.', foods)}
${list('FUELS', 'Items that a furnace burns.', fuels)}
${list('WORN', 'Where items are put on.', worn)}
${list('ITEM_TAGS', 'The names of the tags of items.', tags)}`)
console.log(`${known} items: ${blocks.length + others.length} blocks, ${foods.length} foods, ${fuels.length} fuels, ${worn.length} worn, ${tags.length} tags`)
