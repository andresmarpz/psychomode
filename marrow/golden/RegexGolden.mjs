// What Node's regular expressions answer, for the Blood tests of pm_text. Seeded: run again, it writes the same file.
//   node marrow/golden/RegexGolden.mjs            the file that is committed
//   node marrow/golden/RegexGolden.mjs 200000     so many random cases more, to golden/local/, which git ignores
import { mkdirSync, writeFileSync } from 'node:fs'

const big = Number(process.argv[2] ?? 0)
let seed = big ? 0x1234567n : 0x9e3779b97f4a7c15n
const MASK = (1n << 64n) - 1n
const bits = () => (seed ^= (seed << 13n) & MASK, seed ^= seed >> 7n, seed ^= (seed << 17n) & MASK)
const below = (n) => Number(bits() % BigInt(n))
const pick = (all) => all[below(all.length)]

/** Printable ASCII as it is, every other code unit and the backslash as \XXXX. */
const esc = (s) => s.replace(/[^ -\[\]-~]/g, (c) => '\\' + c.charCodeAt(0).toString(16).padStart(4, '0'))
const ranges = (m) => m.indices.map((r) => (r ? `${r[0]},${r[1]}` : '-1,-1')).join(';')

const lines = []
function compile(pattern, flags) {
  try { return new RegExp(pattern, flags) } catch { return null }
}
function exec(pattern, flags, input, from = 0) {
  const re = compile(pattern, flags.includes('y') || flags.includes('g') ? flags + 'd' : flags + 'gd')
  if (!re) return void lines.push(['e', esc(pattern), flags, '', '', 'bad'].join('\t'))
  re.lastIndex = from
  const m = re.exec(input)
  lines.push(['x', esc(pattern), flags, esc(input), from, m ? ranges(m) : '-'].join('\t'))
}
const agrees = (pattern, flags) => lines.push(['e', esc(pattern), flags, '', '', compile(pattern, flags) ? 'ok' : 'bad'].join('\t'))
function replace(pattern, flags, input, template) {
  lines.push(['r', esc(pattern), flags, esc(input), esc(template), esc(input.replace(new RegExp(pattern, flags), template))].join('\t'))
}
function split(pattern, flags, input, limit) {
  const out = input.split(new RegExp(pattern, flags), limit < 0 ? undefined : limit)
  lines.push(['s', esc(pattern), flags, esc(input), limit, out.length ? out.map((p) => (p === undefined ? '\\0000u' : esc(p))).join('\\0000,') : '\\0000none'].join('\t'))
}
function all(pattern, flags, input) {
  const re = new RegExp(pattern, flags + 'd')
  const found = flags.includes('g') ? [...input.matchAll(re)] : [re.exec(input)].filter(Boolean)
  lines.push(['a', esc(pattern), flags, esc(input), '', found.map(ranges).join('|') || '-'].join('\t'))
}

/**
 * With `u`, Node sometimes finds a match between the two halves of a pair, mostly an empty one: /(?!.)/u matches at 2 of
 * 'a😀b'. The standard only tries whole code points, and so does this engine; such cases are left out.
 */
function halves(pattern, flags, input) {
  if (!flags.includes('u') || !compile(pattern, flags)) return false
  const re = new RegExp(pattern, flags.replace('g', '') + 'gd')
  const inside = (i) => /[\ud800-\udbff]/.test(input[i - 1] ?? '') && /[\udc00-\udfff]/.test(input[i] ?? '')
  return [...input.matchAll(re)].some((m) => inside(m.indices[0][0]) || inside(m.indices[0][1]))
}

// ---------- the regular expressions of our scripts ----------

const SCRIPTS = [
  ['[,;\\n]+'], ['^(\\d+)\\s*x?\\s+(.+)$'], ['^(.+?)\\s+x?(\\d+)$'], ['^minecraft:'], ['-?\\d+', 'g'], ['^(chest|trapped_chest|barrel)$'],
  ['^(chest|trapped_chest)\\[.*type=(left|single)'], ['^barrel\\b'], ['^(?!stripped).*_(log|stem)$'], ['_ore$|^ancient_debris$'],
  ['^(cave_|void_)?air$'], ['_(log|stem)$'], ['^((cave_)?air|short_grass|tall_grass|snow|fern|.*_leaves|vine)\\b'], ['^(cave_)?air$'],
  ['^(cave_|void_)?air$|water|lava|torch|carpet|button|sign|rail|_door|gate|grass$|flower|chest|barrel|furnace|table|hopper|slab|stairs|farmland|path'],
  ['chest|barrel|furnace|smoker|table|_door|gate|ladder|lever|button|hopper|anvil|_bed|shulker'],
  ['shulker_box$|bundle$|^(elytra|totem_of_undying|nether_star|dragon_egg|heavy_core|beacon|enchanted_)'], ['^(water|milk|lava)_bucket$'],
  ['(^|_)book$|^writable_book$'],
  ['potion$|^(tipped_arrow|experience_bottle|glass_bottle|dragon_breath|brewing_stand|nether_wart|blaze_powder|fermented_spider_eye|glistering_melon_slice|ghast_tear|magma_cream)$'],
  ['_(helmet|chestplate|leggings|boots|horse_armor|nautilus_armor|harness)$|^(elytra|wolf_armor)$|_smithing_template$'],
  ['_(sword|spear)$|^(bow|crossbow|trident|mace|shield|arrow|spectral_arrow|wind_charge)$'],
  ['_(pickaxe|axe|shovel|hoe|bucket)$|^(bucket|shears|flint_and_steel|fishing_rod|compass|recovery_compass|clock|spyglass|brush|lead|name_tag|saddle|map|filled_map|torch|soul_torch|ender_eye|ender_pearl|firework_rocket|totem_of_undying)$'],
  ['_ore$|^raw_|_(ingot|nugget)$|^(coal|charcoal|diamond|emerald|lapis_lazuli|redstone|quartz|amethyst_shard|ancient_debris|netherite_scrap|flint|glowstone_dust|resin_clump)$|^(coal|iron|gold|copper|diamond|emerald|lapis|redstone|netherite)_block$'],
  ['(^|_)(rail|button|pressure_plate|piston|minecart|sculk_sensor|lightning_rod|redstone_lamp|copper_bulb)$|^(redstone_torch|repeater|comparator|observer|hopper|dropper|dispenser|lever|daylight_detector|target|tripwire_hook|note_block|tnt|crafter|trapped_chest|slime_block|honey_block|string|sculk_shrieker)$'],
  ['^(rotten_flesh|spider_eye|poisonous_potato|pufferfish|chorus_fruit|suspicious_stew)$'],
  ['_(seeds|sapling|propagule|fungus|egg)$|^(wheat|sugar_cane|bamboo|bone_meal|cactus|cocoa_beans|hay_block|egg|kelp|sugar|honeycomb|pumpkin|melon|torchflower|pitcher_pod|sea_pickle|composter|bee_nest|beehive)$'],
  ['(^|:)(flowers|small_flowers|leaves)$'],
  ['_(leaves|roots|mushroom|coral|coral_fan|tulip|bush|vines|carpet_moss)$|^(short_grass|tall_grass|fern|large_fern|vine|lily_pad|seagrass|dead_bush|moss_carpet|moss_block|glow_lichen|azalea|spore_blossom|hanging_roots|big_dripleaf|small_dripleaf)$'],
  ['_(log|wood|stem|hyphae|planks)$|^(stick|bamboo_block|stripped_bamboo_block|bamboo_mosaic)$'],
  ['^(bone|gunpowder|spider_eye|rotten_flesh|slime_ball|blaze_rod|breeze_rod|phantom_membrane|leather|rabbit_hide|rabbit_foot|feather|ink_sac|glow_ink_sac|shulker_shell|prismarine_shard|prismarine_crystals|nautilus_shell|turtle_scute|armadillo_scute|echo_shard|poisonous_potato|pufferfish)$|_head$|_skull$'],
  ['(^|_)(chest|shulker_box|sign|lantern|anvil)$|^(barrel|crafting_table|furnace|blast_furnace|smoker|cartography_table|fletching_table|smithing_table|grindstone|loom|stonecutter|lectern|enchanting_table|cauldron|ladder|scaffolding|item_frame|glow_item_frame|painting|armor_stand|flower_pot|campfire|soul_campfire|bell|jukebox|lodestone|respawn_anchor|end_crystal|bundle|beacon|conduit|end_rod|chain)$'],
  ['[;\\n]+'], ['^(?:(\\d+)\\s+(?:(stacks?|items?)\\s+)?(?:of\\s+)?)?(.+)$'], ['^(rest|the rest|everything|everything else|\\*)$'],
  ['^building blocks$'], ['\\s+'], ['^cooked food$'], ['^(cooked_\\w+|baked_potato|bread)$'], ['s$'], ['es$'], ['log|stem|wood|leaves|\\*$'],
  ['boat|raft'], ['type=double|(layers|candles|pickles|eggs|_amount)='], ['^(air|cave_air|water|lava)\\b'], ['axis=([xyz])'],
  ['^hopper\\[.*facing=(\\w+)'], [':[^;\\n]*\\bhere\\b'], ['(:[^;\\n]*)\\bhere\\b', 'g'], ['^(-?\\d+)\\s+(-?\\d+)\\s+(-?\\d+)$'],
  ['^(?:near|by|beside)\\s+(?:the\\s+)?(.+)$', 'i'],
  ['map$|_banner$|_head$|^(written_book|firework_|suspicious_stew|goat_horn|painting|decorated_pot|bee)'],
  ['^(chest|furnace|ground|job|helpers|keeper|replant)'], ['\\[(.*)]'], ['block_pos: ?\\[I; ?13, ?3, ?11]'], ['damage"?: ?7'],
  ['Slot: ?26b'], ['^Refused.*overwrite'], ['^NotLoaded.*x 100200 to 100210, z 200 to 203'], ['no option "replace"'], ['\\r?\\n'], ['^\\?+$'],
  ['\\?run=\\d+$'], ['oak log .* 12 blocks'], ['lacks 54 torches for 2 1 0; bring .*coal.*lacks 5 diamond for pantry'],
  // Built at run time: layout.ts, lib.ts, game.ts.
  ['^(white|orange|light_blue|light_gray|gray|red|black)_(wool|carpet|dye|bed|banner|candle)$|^candle$'], ['^.*_planks$'], ['^minecraft:.*_.*$'],
  ['(\\d+) oak_log'],
]

const IDS = ['', 'air', 'cave_air', 'void_air', 'stone', 'cobblestone', 'oak_log', 'stripped_oak_log', 'oak_planks', 'birch_stem',
  'iron_ore', 'raw_iron', 'iron_ingot', 'ancient_debris', 'chest', 'trapped_chest[facing=north,type=left]', 'chest[type=single,waterlogged=false]',
  'barrel', 'barrel[facing=up]', 'barrels', 'hopper[enabled=true,facing=down]', 'oak_leaves', 'water', 'water_bucket', 'enchanted_book', 'book',
  'writable_book', 'splash_potion', 'potion', 'diamond_pickaxe', 'diamond_sword', 'bow', 'bowl', 'leather_boots', 'elytra', 'redstone_torch',
  'powered_rail', 'rail', 'bread', 'cooked_beef', 'wheat_seeds', 'egg', 'poppy', 'short_grass', 'white_wool', 'light_blue_bed', 'candle',
  'minecraft:oak_planks', 'minecraft:flowers', 'skeleton_skull', 'bone', 'ender_chest', 'white_shulker_box', 'crafting_table', 'oak_boat',
  'type=double,facing=east', 'layers=3', 'axis=y', 'everything else', 'the rest', 'building blocks', 'cooked food', 'near the big_oak',
  'BY  The Barn', 'beside water', '64 oak log', '2 stacks of cobblestone', 'oak_planks x 12', 'torch 3', '3x torch', '10 -64 -3', '10 64',
  'a, b;c\nd', 'spots: here; more : over here', ':there', 'x: 1 y: -20 z: 300', 'a[x=1,b=2]', 'block_pos: [I; 13, 3, 11]', 'damage: 7',
  'Slot: 26b', 'Refused: will not overwrite', 'NotLoaded: x 100200 to 100210, z 200 to 203', 'no option "replace"', '??', 'u?run=12',
  'oak log, 3 of 12 blocks', 'lacks 54 torches for 2 1 0; bring 3 coal and lacks 5 diamond for pantry', 'line\r\nnext\nlast', '  spaced  out  ',
  '12 oak_log, 3 torch', 'glass_bottle', 'shears', 'furnace', 'beehive', 'vine', 'crossbow', 'saddle', 'quartz', 'iron_block', 'chorus_fruit']

for (const [pattern, flags = ''] of SCRIPTS) {
  const re = new RegExp(pattern, flags)
  const fits = IDS.filter((s) => (re.lastIndex = 0, re.test(s))), not = IDS.filter((s) => (re.lastIndex = 0, !re.test(s)))
  for (const s of new Set([fits, fits, fits, not, not].filter((a) => a.length).map(pick))) exec(pattern, flags, s)
}
for (const s of ['10 -64 -3 to 5', 'none', '-1x-2', '7']) all('-?\\d+', 'g', s)
for (const s of ['a, b;;c\nd', ',x,', '', 'solo']) split('[,;\\n]+', '', s, -1)
split('\\r?\\n', '', 'a\r\nb\n\nc', -1)
split('\\s+', '', '  a \t b  ', 2)
replace('(:[^;\\n]*)\\bhere\\b', 'g', 'a: here; b: there; c : right here', '$110 64 -3')
replace('\\[(.*)]', '', 'oak[axis=y]', '[$1]')
replace('\\s+', '', 'a   b c', '_')
replace('^minecraft:', '', 'minecraft:oak_log', '')

// ---------- corners of the language ----------

const CORNERS = [
  ['(a*)*', '', 'b'], ['(a*)b\\1+', '', 'baaaac'], ['(z)((a+)?(b+)?(c))*', '', 'zaacbbbcac'], ['(a|ab)(c|bcd)(d*)', '', 'abcd'],
  ['(?=(a+))a*b\\1', '', 'baaabac'], ['(?!(a)\\1)\\1b', '', 'aab'], ['(.*?)a(?!(a+)b\\2c)\\2(.*)', '', 'baaabaac'], ['(?<=(\\d+)(\\d+))$', '', '1053'],
  ['(?<=(\\d)(\\d+))x', '', '1053x'], ['(?<=\\1(a))x', '', 'aax'], ['(?<=(?:\\d{2})+)x', '', '123x'], ['(?<!abc)\\w{3}', '', 'abcdef'],
  ['(?<=^|,)[^,]*', 'g', 'a,b'], ['(?<y>\\d{4})-(?<m>\\d\\d)', '', 'on 2026-12-24'], ['(?<a>.)\\k<a>', '', 'abba'], ['\\k<a>(?<a>x)', '', 'xx'],
  ['\\k', '', 'k'], ['\\1(a)', '', 'aa'], ['(a)\\2', '', 'a\x02'], ['\\101', '', 'A'], ['\\8', '', '8'], ['\\c1', '', '\\c1'], ['[\\c1]', '', '\x11'],
  ['\\cJ', '', '\n'], ['x{,2}', '', 'x{,2}'], ['a{2', '', 'a{2'], [']', '', ']'], ['{', '', '{'], ['}{', '', '}{'], ['[]', '', 'a'], ['[^]', '', '\n'],
  ['[-a]', '', '-'], ['[a-]', '', '-'], ['[\\d-z]', '', '-'], ['[\\b]', '', '\b'], ['[--0]', '', '.'], ['a.c', '', 'a\u2028c'], ['a.c', 's', 'a\nc'],
  ['^b$', 'm', 'a\nb\nc'], ['^b$', '', 'a\nb\nc'], ['$', 'm', 'ab\ncd'], ['\\bfoo\\b', '', 'a foo_ foo'], ['\\B.', '', 'ab'],
  ['(?:(a)|b)*', '', 'aab'], ['(?:(x)*(y)*z)*', '', 'xyzzyz'], ['((a)|b){2,3}?c', '', 'ababc'], ['(a{2,}?){2}', '', 'aaaaaaa'], ['(?:a??){3}b', '', 'aaab'],
  ['(?:a*?)*?$', '', 'aaa'], ['(a*)+b', '', 'aaab'], ['(?:|a)*', '', 'aaa'], ['(?:a|)+?b', '', 'aab'], ['()*', '', ''], ['(){3,5}x', '', 'x'],
  ['a{0}b', '', 'ab'], ['(a){0}\\1', '', 'a'], ['[a-z]+', 'i', 'ABC'], ['ABC', 'i', 'xabc'], ['é', 'i', 'É'], ['ς', 'i', 'Σσ'], ['[ς]', 'i', 'σ'],
  ['ß', 'i', 'ẞ'], ['ß', 'iu', 'ẞ'], ['s', 'i', 'ſ'], ['s', 'iu', 'ſ'], ['[a-z]', 'iu', '\u212a'], ['[a-z]', 'i', '\u212a'], ['\\w', 'iu', 'ſ'],
  ['\\W', 'iu', 'ſk'], ['[^\\W]', 'iu', 'ſ'], ['\\b', 'iu', 'ſ'], ['\\u212a', 'i', 'k'], ['ǅ', 'i', 'ǆ'], ['(é)\\1', 'i', 'éÉ'], ['[^a]', 'i', 'A'],
  ['[^é]+', 'i', 'Éx'], ['.', '', '😀'], ['.', 'u', '😀'], ['^.$', 'u', '😀'], ['😀+', '', '😀\ude00'], ['😀+', 'u', '😀😀'],
  ['[😀-😂]', 'u', '😁'], ['[😀]', '', '😀'], ['\\ud83d', 'u', '😀'], ['\\ud83d', '', '😀'], ['\\ud83d\\ude00', 'u', '😀'], ['\\u{1F600}', 'u', '😀'],
  ['\\u{2}', '', 'uu'], ['(?<=.)x', 'u', '😀x'], ['(?<=(.))\\1', 'u', '😀😀'], ['𐐨', 'iu', '𐐀'], ['(𐐨)\\1', 'iu', '𐐨𐐀'], ['\\s+', '', ' \u00a0\ufeff\u3000x'],
  ['\\S+', '', '\u2028ab\u200b'], ['a|', '', 'b'], ['|a', '', 'a'], ['(?:)', 'g', 'ab'], ['x*', 'g', 'axxa'], ['(\\w)(?=(\\d))', 'g', 'a1b2c'],
]
for (const [pattern, flags, input] of CORNERS) {
  exec(pattern, flags, input)
  if (flags.includes('g')) all(pattern, flags, input)
}
for (const [p, f, s, from] of [['a', 'y', 'ba', 0], ['a', 'y', 'ba', 1], ['a', 'g', 'aaa', 2], ['a', 'g', 'aaa', 4], ['.', 'gu', '😀a', 1], ['', 'gu', '😀', 1], ['^a', 'g', 'aa', 1], ['(?<=a)b', 'y', 'ab', 1]])
  exec(p, f, s, from)
for (const t of ['$&', '$1$2', '$10', '$01', '$00', '$<y>', '$<x>', '$<', '$$', "$'-$`", '$9'])
  replace('(?<y>b)(c)?', 'g', 'abcab', t)
replace('(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)(k)', '', 'abcdefghijk', '$11$10$1a$011')
replace('x*', 'g', 'abc', '-')
replace('', 'gu', '😀', '-')
replace('', 'g', '😀', '-')
for (const [p, f, s, l] of [['', '', 'abc', -1], ['(-)|(\\+)', '', 'a-b+c', -1], ['x*', '', 'axxbc', -1], ['', 'u', '😀😀', -1], ['b', '', 'abc', 0], ['(b)', '', 'abcbd', 2], ['^', 'm', 'a\nb', -1], ['$', '', 'ab', -1], ['.', '', '', -1], ['', '', '', -1], ['(?<=,)', '', 'a,b,', -1]])
  split(p, f, s, l)

// ---------- what is refused ----------

for (const p of ['(', ')', '(?', '(?<', '(?<a', '(?<a>', '(?<1a>x)', '[', '[z-a]', '*', '+a', 'a**', 'a*??', '{1}', 'x{2,1}', '(?=a', '(?<=a)*', '\\', 'a)', '(?:)**', '^*', '\\b+', '|*', '(?<a>x)\\k<b>', '(?<a>x)\\k', '(?<a>x)[\\k]'])
  for (const f of ['', 'u']) agrees(p, f)
for (const p of ['(?=a)+', '\\c', '\\c_', '\\00', '\\07', '\\8', '\\x1', '\\u12', '\\q', '\\-', '[\\-]', '[\\q]', '{', '}', ']', 'a{', 'a{1,', '\\u{110000}', '\\u{}', '[\\w-a]', '[a-\\w]', '\\1', '(a)\\2', '\\/', '[\\c]', '\\k'])
  for (const f of ['', 'u']) agrees(p, f)
for (const f of ['gg', 'x', 'iI', 'gimsuy']) agrees('a', f)

// ---------- random ----------

const ALPHABET = 'aabbAB1 _-\néÉσς😀'
const text = () => Array.from({ length: below(9) }, () => pick([...ALPHABET])).join('')
const set = () => '[' + pick(['', '^']) + Array.from({ length: 1 + below(3) }, () => pick(['a', 'b', 'A', '1', ' ', 'é', 'a-z', '0-9', '\\w', '\\d', '\\s', '\\W', '-', 'σ', '😀', '\\n', '.'])).join('') + ']'
let groups = 0
function atom(depth) {
  switch (below(depth > 2 ? 7 : 12)) {
    case 0: case 1: return pick(['a', 'b', 'A', '1', ' ', '-', '_', 'é', 'σ', '😀', 'É'])
    case 2: return '.'
    case 3: return set()
    case 4: return pick(['\\d', '\\w', '\\s', '\\D', '\\W', '\\S', '\\n'])
    case 5: return pick(['^', '$', '\\b', '\\B', 'a', 'b'])
    case 6: return groups ? '\\' + (1 + below(groups)) : 'a'
    case 7: return (groups++, '(' + choice(depth + 1) + ')')
    case 8: return '(?:' + choice(depth + 1) + ')'
    case 9: return pick(['(?=', '(?!']) + choice(depth + 1) + ')'
    case 10: return pick(['(?<=', '(?<!']) + choice(depth + 1) + ')'
    default: return (groups++, '(' + choice(depth + 1) + ')')
  }
}
function sequence(depth) {
  let out = ''
  for (let n = below(4); n >= 0; n--) {
    const a = atom(depth)
    out += a
    if (below(3) === 0 && !/^(\^|\$|\\b|\\B|\(\?<?[=!])/.test(a)) out += pick(['*', '+', '?', '{2}', '{0,2}', '{1,}', '*?', '+?', '??', '{1,3}?'])
  }
  return out
}
const choice = (depth) => (below(4) === 0 ? sequence(depth) + '|' + sequence(depth) : sequence(depth))
const FLAGS = ['', '', '', 'i', 'u', 'iu', 'm', 's', 'ms']
const JUNK = [...'ab1(){}[]|*+?.^$\\-,=!<>:kcux0789dwsbBpq']

for (let i = 0; i < (big || 700); i++) {
  groups = 0
  const p = choice(0), f = pick(FLAGS), s = text()
  // A pattern that goes back and forth for ever does it in Node too, so texts stay short.
  if (halves(p, f, s)) continue
  if (i % 5 === 4) {
    const g = f + 'g'
    if (!compile(p, g)) agrees(p, g)
    else if (i % 10 === 4) replace(p, g, s, pick(['-', '$1', '[$&]', '$2$1']))
    else split(p, f, s, -1)
  } else exec(p, f, s)
}
for (let i = 0; i < (big ? big / 2 : 500); i++) agrees(Array.from({ length: 1 + below(8) }, () => pick(JUNK)).join(''), pick(['', '', 'u']))

if (big) mkdirSync(new URL('local/', import.meta.url), { recursive: true })
const name = big ? 'local/regex.txt' : 'regex.txt'
const out = lines.join('\n') + '\n'
writeFileSync(new URL(name, import.meta.url), out)
console.log(name, lines.length, 'cases', out.length, 'bytes')
