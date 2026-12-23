#!/usr/bin/env node
// The schematics of this repository, for tests and benchmarks of the builder, as vanilla structure files.
//
//   node dev/schematics.mjs [folder]     writes them, into run/schematics when no folder is given
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

/** Blocks by their place, as "oak_stairs[facing=east]". What is not set is left out, so it says nothing of that place. */
function plan() {
  const cells = new Map()
  const set = (x, y, z, block) => cells.set(`${x} ${y} ${z}`, { x, y, z, block })
  const fill = (x1, y1, z1, x2, y2, z2, block) => {
    for (let y = y1; y <= y2; y++) for (let z = z1; z <= z2; z++) for (let x = x1; x <= x2; x++) set(x, y, z, block)
  }
  /** Four walls without floor and ceiling. */
  const walls = (x1, y1, z1, x2, y2, z2, block) => {
    fill(x1, y1, z1, x2, y2, z1, block)
    fill(x1, y1, z2, x2, y2, z2, block)
    fill(x1, y1, z1, x1, y2, z2, block)
    fill(x2, y1, z1, x2, y2, z2, block)
  }
  const door = (x, y, z, kind, facing, hinge = 'left') => {
    for (const [up, half] of ['lower', 'upper'].entries()) set(x, y + up, z, `${kind}[facing=${facing},half=${half},hinge=${hinge},open=false]`)
  }
  return { cells, set, fill, walls, door }
}

/** A hut of all the kinds of blocks that have to be placed with care, for the quick test. */
function hut() {
  const { cells, set, fill, walls, door } = plan()
  fill(0, 0, 0, 6, 0, 6, 'cobblestone')
  walls(0, 1, 0, 6, 3, 6, 'oak_planks')
  fill(1, 1, 1, 5, 3, 5, 'air')
  door(3, 1, 0, 'oak_door', 'south')
  for (const x of [0, 6]) set(x, 2, 3, 'glass_pane')
  fill(0, 4, 0, 6, 4, 6, 'oak_slab[type=bottom]')
  set(1, 1, 5, 'chest[facing=north]')
  set(5, 1, 5, 'oak_stairs[facing=south,half=bottom]')
  set(5, 1, 1, 'crafting_table')
  set(1, 2, 1, 'wall_torch[facing=east]')
  set(5, 3, 3, 'oak_log[axis=z]')
  return cells
}

/** Two storeys with stairs, panes, doors, furniture and a gable roof. */
function house() {
  const { cells, set, fill, walls, door } = plan()
  const X = 15, Z = 11
  fill(1, 0, 1, X, 0, Z, 'cobblestone')
  for (const [floor, wood] of [[1, 'oak_planks'], [5, 'spruce_planks']]) {
    walls(1, floor, 1, X, floor + 3, Z, wood)
    fill(2, floor, 2, X - 1, floor + 2, Z - 1, 'air')
    fill(2, floor + 3, 2, X - 1, floor + 3, Z - 1, 'oak_planks')
    for (const x of [1, X]) for (const z of [1, Z]) fill(x, floor, z, x, floor + 3, z, 'oak_log[axis=y]')
    for (const x of [4, 7, 12]) for (const z of [1, Z]) fill(x, floor + 1, z, x, floor + 2, z, 'glass_pane')
    for (const x of [1, X]) fill(x, floor + 1, 5, x, floor + 2, 7, 'glass')
  }
  // Hinges at the walls: the game sets two doors side by side in no other way.
  door(9, 1, 1, 'oak_door', 'south', 'right')
  door(10, 1, 1, 'oak_door', 'south')
  // Stairs up along the back wall, and the hole they come out of.
  for (let i = 0; i < 4; i++) {
    set(4 + i, 1 + i, Z - 1, 'oak_stairs[facing=east,half=bottom]')
    if (i) fill(4 + i, 1, Z - 1, 4 + i, i, Z - 1, 'cobblestone')
  }
  fill(3, 4, Z - 1, 6, 4, Z - 1, 'air')
  fill(8, 1, 3, 8, 3, 8, 'birch_planks')
  door(8, 1, 5, 'birch_door', 'east')
  set(13, 1, 10, 'furnace[facing=north]')
  set(12, 1, 10, 'crafting_table')
  set(14, 1, 10, 'chest[facing=west]')
  fill(2, 1, 3, 2, 3, 3, 'bookshelf')
  set(12, 5, 3, 'white_bed[facing=east,part=foot]')
  set(13, 5, 3, 'white_bed[facing=east,part=head]')
  for (const [x, z, facing] of [[2, 5, 'east'], [14, 4, 'west'], [9, 7, 'east']]) set(x, 3, z, `wall_torch[facing=${facing}]`)
  set(2, 5, 5, 'lantern[hanging=false]')
  // The roof, one block over the walls on all sides, and what closes its ends.
  for (let i = 0; i < 6; i++) {
    fill(0, 8 + i, i, X + 1, 8 + i, i, 'dark_oak_stairs[facing=south,half=bottom]')
    fill(0, 8 + i, Z + 1 - i, X + 1, 8 + i, Z + 1 - i, 'dark_oak_stairs[facing=north,half=bottom]')
    if (i > 0) for (const x of [1, X]) fill(x, 8 + i, i + 1, x, 8 + i, Z - i, 'spruce_planks')
  }
  fill(0, 14, 6, X + 1, 14, 6, 'dark_oak_slab[type=bottom]')
  return cells
}

/** Four floors high, with a ladder all the way up. */
function tower() {
  const { cells, set, fill, walls, door } = plan()
  const TOP = 24
  fill(0, 0, 0, 8, 0, 8, 'stone_bricks')
  walls(0, 1, 0, 8, TOP, 8, 'stone_bricks')
  fill(1, 1, 1, 7, TOP, 7, 'air')
  for (let y = 6; y <= TOP; y += 6) fill(1, y, 1, 7, y, 7, 'spruce_planks')
  for (let y = 1; y <= TOP; y++) set(4, y, 7, 'ladder[facing=north]')
  for (let y = 3; y < TOP; y += 6) for (const [x, z] of [[0, 4], [8, 4], [4, 0]]) fill(x, y, z, x, y + 1, z, 'glass_pane')
  door(4, 1, 0, 'spruce_door', 'south')
  for (let i = 0; i <= 8; i += 2) for (const [x, z] of [[i, 0], [i, 8], [0, i], [8, i]]) set(x, TOP + 1, z, 'stone_brick_wall')
  for (const [x, z] of [[1, 1], [7, 1]]) set(x, TOP + 1, z, 'torch')
  return cells
}

/** Rows of redstone between two walls and under a roof: every part has a direction or a setting. */
function machine() {
  const { cells, set, fill } = plan()
  const X = 17, Z = 17
  fill(0, 0, 0, X, 0, Z, 'smooth_stone')
  for (const x of [0, X]) fill(x, 1, 0, x, 5, Z, 'polished_andesite')
  fill(1, 1, 0, X - 1, 5, Z, 'air')
  for (let i = 0; i < 8; i++) {
    const x = 1 + 2 * i
    set(x, 1, 1, 'chest[facing=north]')
    set(x, 1, 2, 'hopper[facing=north]')
    set(x, 2, 2, 'hopper[facing=down]')
    set(x, 1, 3, 'comparator[facing=north,mode=' + (i % 2 ? 'subtract]' : 'compare]'))
    set(x, 1, 4, 'redstone_wire')
    set(x, 1, 5, `repeater[facing=north,delay=${1 + i % 4}]`)
    set(x, 1, 6, 'polished_andesite')
    set(x, 1, 7, 'redstone_wall_torch[facing=south]')
    set(x, 1, 8, 'redstone_wire')
    set(x, 1, 9, 'redstone_lamp')
    set(x, 2, 9, 'redstone_wire')
    set(x, 1, 11, `observer[facing=${i % 2 ? 'south' : 'up'}]`)
    set(x, 1, 13, 'sticky_piston[facing=up]')
    set(x, 1, 14, 'polished_andesite')
    set(x, 2, 14, `lever[face=floor,facing=${i % 2 ? 'east' : 'north'}]`)
    set(x, 1, 15, `dispenser[facing=${['up', 'south', 'west', 'east'][i % 4]}]`)
    set(x, 1, 16, 'rail[shape=east_west]')
  }
  fill(0, 6, 0, X, 6, Z, 'smooth_stone_slab[type=bottom]')
  return cells
}

export const SCHEMATICS = { hut, house, tower, machine }

// ---------- the file ----------

const int = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b }
const text = (s) => { const b = Buffer.from(s), n = Buffer.alloc(2); n.writeUInt16BE(b.length); return Buffer.concat([n, b]) }
/** Numbers, texts, lists and objects as the game stores them: each its type and what is in it. */
function tag(value) {
  if (typeof value === 'number') return [3, int(value)]
  if (typeof value === 'string') return [8, text(value)]
  if (Array.isArray(value)) {
    const all = value.map(tag)
    return [9, Buffer.concat([Buffer.from([all[0]?.[0] ?? 0]), int(all.length), ...all.map(([, b]) => b)])]
  }
  return [10, Buffer.concat([...Object.entries(value).flatMap(([k, v]) => { const [type, b] = tag(v); return [Buffer.from([type]), text(k), b] }), Buffer.from([0])])]
}

function structure(cells) {
  const all = [...cells.values()], names = [...new Set(all.map((c) => c.block))]
  const palette = names.map((n) => {
    const [, id, properties] = n.match(/^(\w+)(?:\[(.*)])?$/)
    return { Name: `minecraft:${id}`, ...(properties && { Properties: Object.fromEntries(properties.split(',').map((p) => p.split('='))) }) }
  })
  const size = ['x', 'y', 'z'].map((k) => Math.max(...all.map((c) => c[k])) + 1)
  // Without a version, as the names are those of the game it is built with.
  const root = { size, palette, blocks: all.map((c) => ({ state: names.indexOf(c.block), pos: [c.x, c.y, c.z] })) }
  return gzipSync(Buffer.concat([Buffer.from([10, 0, 0]), tag(root)[1]]))
}

export function write(folder) {
  mkdirSync(folder, { recursive: true })
  for (const [name, make] of Object.entries(SCHEMATICS)) writeFileSync(join(folder, `${name}.nbt`), structure(make()))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  write(process.argv[2] ?? join(fileURLToPath(import.meta.url), '..', '..', 'run', 'schematics'))
  for (const [name, make] of Object.entries(SCHEMATICS)) console.log(name, [...make().values()].filter((c) => c.block !== 'air').length)
}
