// @internals
// Saves an area that it builds to a .litematic, opens it again and compares; with Litematica installed, that has to
// read it too.
import { arena, check, command, done, error, settled } from './test/check.ts'

await arena()
const from = { x: 190, y: 99, z: 191 }, to = { x: 204, y: 106, z: 203 }, FILE = 'test/saved.litematic'
command(
  'fill 191 101 192 194 102 195 glass', 'fill 192 101 193 193 102 194 water',
  // Walled in, or their water flows on while the area is saved and compared.
  'fill 195 101 191 199 101 193 glass',
  'setblock 196 101 192 oak_stairs[facing=west,half=top,waterlogged=true]', 'setblock 197 101 192 stone_slab[type=double]', 'setblock 198 101 192 oak_fence[waterlogged=true]',
  'setblock 196 101 195 chest[facing=south]', 'item replace block 196 101 195 container.3 with diamond 11', 'item replace block 196 101 195 container.26 with iron_pickaxe[enchantments={efficiency:2},damage=7]',
  'setblock 199 101 195 chest[facing=south,type=right]', 'setblock 200 101 195 chest[facing=south,type=left]',
  'item replace block 199 101 195 container.1 with oak_log 5', 'item replace block 200 101 195 container.2 with birch_log 6',
  'setblock 202 101 195 barrel[facing=up]', 'item replace block 202 101 195 container.0 with dirt 3',
  `setblock 191 101 199 oak_sign[rotation=5]{front_text:{messages:["One","two ü","",""]}}`, 'setblock 192 101 199 red_banner[rotation=8]{patterns:[{pattern:"minecraft:cross",color:"white"}]}',
  'setblock 194 101 199 cave_air', 'setblock 195 101 199 lever[face=floor,facing=east,powered=true]', 'setblock 197 101 199 white_bed[facing=east,part=foot]', 'setblock 198 101 199 white_bed[facing=east,part=head]',
  'setblock 203 102 201 stone', 'summon item_frame 203 102 202 {Facing:3b,Item:{id:"minecraft:clock",count:1}}',
  'summon villager 201.5 101 198.25 {NoAI:1b,VillagerData:{profession:"minecraft:farmer",level:2,type:"minecraft:plains"}}',
  'tp @s 197.5 101 197.5',
)
await settled()
await until(() => world.is([203, 102, 201], 'stone') && world.entities({ type: ['villager', 'item_frame'] }).length === 2, 100)

const Litematic = java.type('dev.psychomode.api.Litematic'), folder = java.type('net.fabricmc.loader.api.FabricLoader').getInstance().getGameDir().resolve('schematics')
const read = (file: string) => java.type('net.minecraft.nbt.NbtIo').readCompressed(folder.resolve(file), java.type('net.minecraft.nbt.NbtAccounter').unlimitedHeap())
/** The only region of a file. */
const regionOf = (file: string) => { const all = read(file).getCompoundOrEmpty('Regions'); return all.getCompoundOrEmpty(java.list(all.keySet())[0]) }
/** Its block entity, or its entity of a kind, as the text that the game writes. */
const tile = (file: string, x: number, y: number, z: number) => java.list(regionOf(file).getListOrEmpty('TileEntities')).find((t) => t.getIntOr('x', -1) === x - from.x && t.getIntOr('y', -1) === y - from.y && t.getIntOr('z', -1) === z - from.z)
const entity = (file: string, id: string) => java.list(regionOf(file).getListOrEmpty('Entities')).find((e) => e.getStringOr('id', '') === `minecraft:${id}`)

const saved = await schematic.save(FILE, to, from, { overwrite: true })
const now = region(from, to)

await check('it tells what it saved', () => {
  const solid = now.data.filter((i) => !/^(cave_|void_)?air$/.test(now.palette[i])).length
  return JSON.stringify([saved.file, saved.from, saved.to, saved.blocks, saved.entities, saved.unseen]) === JSON.stringify([FILE, from, to, solid, 2, undefined]) || [saved, solid]
})
await check('every cell is there with all its properties', () => {
  const r = regionOf(FILE), cells = java.list(Litematic.cells(r))
  const names = java.list(r.getListOrEmpty('BlockStatePalette')).map((s) => {
    const p = s.getCompoundOrEmpty('Properties'), keys = java.list(p.keySet()).sort()
    return s.getStringOr('Name', '').replace('minecraft:', '') + (keys.length ? `[${keys.map((k) => `${k}=${p.getStringOr(k, '')}`)}]` : '')
  })
  const sorted = (s: string) => s.replace(/\[(.*)]/, (_, p) => `[${p.split(',').sort()}]`)
  const wrong = [...now.data].map((v, i) => [sorted(now.palette[v]), names[cells[i]]]).filter(([a, b]) => a !== b)
  return names[0] === 'air' && names.length > 12 && cells.length === now.data.length && !wrong.length || [names, wrong.slice(0, 5)]
})
const again = await schematic.open({ file: FILE })
await check('opened without a place it is where it stood', () => JSON.stringify([again.from, again.to, again.unknown]) === JSON.stringify([from, to, []]) || [again.from, again.to, again.unknown])
await check('nothing is left to do', () => { const t = schematic.todo(again); return t.left === 0 && t.unloaded === 0 && again.blocks > 200 || t })
await check('a block more, one less and one turned are found', async () => {
  command('setblock 195 104 195 stone', 'setblock 197 101 192 air', 'setblock 196 101 192 oak_stairs[facing=east,half=top,waterlogged=true]')
  await settled()
  const t = schematic.todo(again), kinds = t.blocks.map((b) => b.kind).sort().join()
  command('setblock 195 104 195 air', 'setblock 197 101 192 stone_slab[type=double]', 'setblock 196 101 192 oak_stairs[facing=west,half=top,waterlogged=true]')
  await settled()
  return kinds === 'extra,missing,wrong' && schematic.todo(again).left === 0 || t
})
await check('elsewhere it needs a place, and is not the same', async () => {
  const other = await schematic.open({ file: FILE, at: { x: 190, y: 100, z: 191 } })
  return other.from.y === 100 && schematic.todo(other).left > 100 || other
})
await check('a sign, a banner and who is there', () => {
  const sign = `${tile(FILE, 191, 101, 199)}`, banner = `${tile(FILE, 192, 101, 199)}`, farmer = entity(FILE, 'villager'), frame = entity(FILE, 'item_frame')
  const pos = java.list(farmer.getListOrEmpty('Pos')).map((d) => +`${d}`.replace('d', ''))
  return sign.includes('two ü') && banner.includes('cross') && `${pos}` === '11.5,2,7.25' && `${farmer}`.includes('farmer') && `${frame}`.includes('clock') && /block_pos: ?\[I; ?13, ?3, ?11]/.test(`${frame}`) || [sign, banner, pos, `${farmer}`, `${frame}`]
})

const items = (file: string, x: number) => { const t = tile(file, x, 101, 195); return t.contains('Items') ? `${t.getListOrEmpty('Items')}` : null }
await check('what chests hold is not known, and not called empty', async () => {
  const got = [196, 199, 200, 202].map((x) => items(FILE, x))
  const asked = await schematic.save('test/contents', from, to, { overwrite: true, contents: true })
  return got.every((i) => i === null) && asked.unseen?.length === 4 && items(asked.file, 196) === null || [got, asked]
})
await check('what a script has seen in them is, when asked for', async () => {
  for (const x of [196, 199]) {
    const at = { x, y: 101, z: 195 }
    await player.goTo(at, { touch: true })
    await player.interact(at, { menu: true })
    await until(() => container.state()!.items.length === 2, 40)
    container.close()
    await tick(3)
  }
  const asked = await schematic.save('test/contents', from, to, { overwrite: true, contents: true }), plain = await schematic.save('test/plain', from, to, { overwrite: true })
  const [one, right, left, barrel] = [196, 199, 200, 202].map((x) => items(asked.file, x) ?? 'none')
  return JSON.stringify(asked.unseen) === '[{"x":202,"y":101,"z":195}]' && barrel === 'none' && /diamond/.test(one) && /Slot: ?3b/.test(one) && /Slot: ?26b/.test(one) && /efficiency/.test(one) && /damage"?: ?7/.test(one)
    && /oak_log/.test(right) && /Slot: ?1b/.test(right) && !/birch/.test(right) && /birch_log/.test(left) && /Slot: ?2b/.test(left) && !/oak/.test(left) && items(plain.file, 196) === null || [asked, one, right, left, barrel]
})
await check('a chest set in the place of one that was seen is another', async () => {
  command('setblock 196 101 195 air')
  await settled()
  command('setblock 196 101 195 chest[facing=south]')
  await settled()
  const asked = await schematic.save('test/contents', from, to, { overwrite: true, contents: true })
  return asked.unseen!.some((c) => c.x === 196) && items(asked.file, 196) === null && !asked.unseen!.some((c) => c.x === 199) || asked
})
await check('without entities when asked', async () => { const s = await schematic.save('test/bare', from, to, { overwrite: true, entities: false }); return s.entities === 0 && regionOf(s.file).getListOrEmpty('Entities').size() === 0 || s })
await check('mistakes are told, and nothing is replaced', async () => {
  const far = { x: 100200, y: 100, z: 200 }
  const got = [
    await error(() => schematic.save(FILE, from, from)), await error(() => schematic.save('../out', from, to)), await error(() => schematic.save('test/far', far, { x: 100210, y: 101, z: 203 })),
    await error(() => schematic.save('test/big', from, { x: 5000, y: 300, z: 5000 })), await error(() => schematic.save('test/bare', from, to, { replace: true } as any)), await error(() => schematic.open({ file: 'hut.nbt' })),
    await error(() => schematic.open({ file: FILE, rotation: 90 })),
  ]
  const wanted = [/^Refused.*overwrite/, /^TypeError.*name of a file/, /^NotLoaded.*x 100200 to 100210, z 200 to 203/, /^RangeError/, /no option "replace"/, /where it stood/, /^TypeError.*at: /]
  return got.every((g, i) => wanted[i].test(g)) && !schematic.files().some((f) => /out|far|big/.test(f)) && schematic.todo(await schematic.open({ file: FILE })).left === 0 || got
})

let litematica: any = null
try { litematica = java.type('fi.dy.masa.litematica.schematic.LitematicaSchematic') } catch {}
if (!litematica) console.log('     Litematica is not here, so it was not asked')
else {
  const file = litematica.createFromFile(folder.resolve('test'), 'saved.litematic')
  await check('Litematica reads every block of it', () => {
    const c = file.getSubRegionContainer('saved'), W = now.size.x, D = now.size.z, wrong: any[] = []
    const Blocks = java.type('dev.psychomode.api.Blocks')
    now.data.forEach((v, i) => {
      const s = Blocks.text(c.get(i % W, Math.floor(i / W / D), Math.floor(i / W) % D))
      if (s !== now.palette[v]) wrong.push([now.palette[v], s])
    })
    return wrong.length === 0 && file.getBlockEntityMapForRegion('saved').size() === 6 && file.getEntityListForRegion('saved').size() === 2 || [wrong.slice(0, 5), file.getBlockEntityMapForRegion('saved').size(), file.getEntityListForRegion('saved').size()]
  })
  await check('saved again by Litematica it no longer says where it stood', async () => {
    const wrote = file.writeToFile(folder.resolve('test'), 'again', true), e = await error(() => schematic.open({ file: 'test/again.litematic' }))
    return wrote && e.includes('where it stood') && schematic.todo(await schematic.open({ file: 'test/again.litematic', at: from })).left === 0 || e
  })
  await check('placed where it stood it covers the area', () => {
    const manager = java.type('fi.dy.masa.litematica.data.DataManager').getSchematicPlacementManager(), Placement = java.type('fi.dy.masa.litematica.schematic.placement.SchematicPlacement')
    const p = Placement.createFor(file, from, 'saved', true, true)
    manager.addSchematicPlacement(p, false)
    const mine = schematic.placements().find((q) => q.name === 'saved')
    manager.removeSchematicPlacement(p)
    return JSON.stringify([mine?.from, mine?.to]) === JSON.stringify([from, to]) || mine
  })
}
await arena()
done()
