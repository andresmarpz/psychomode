// Psychomode: everything a script can use. Scripts are TypeScript or JavaScript, run inside the game, and play through
// the game's own controls: they look, walk, click and hold keys like a player. This file is replaced on every start.
//
// Top-level await works, and a script ends when its code does; `await forever()` keeps it going for its events.
// What a script returns is its last expression at the top level; one inside a block, such as of if or for, is lost.
// Calls marked async must be awaited, one after another or together: two actions of one script run at the same time
// when they use different things (legs, hands), so it can walk and build. A newer action that needs the same thing
// replaces the older, which fails with "Replaced".
// Errors have a name to tell them apart: Unreachable, NoPath, NoItem, NoTool, NoTable, NoRecipe, NoMenu, NoScript,
// NoFile, NoClass, NoWorld, NotLoaded, Full, Gone, Stuck, Unsafe, Refused, Replaced, Stopped, Died, Timeout, TooMany,
// NotAllowed.
// A call that does one thing fails with such an error when it can't: goTo, look, mine, place, interact, hold, craft. One
// that does as much as it can says how much that was, and doesn't fail: build, take, put, drop, trade, and attack and eat.
//
// The comment at the top of a script describes it to the player:
//   // @name Tree farmer
//   // @description Cuts trees and plants them again.
//   // @param radius number 16 How far to look for trees
//   // @param tool choice(axe|hand) axe What to cut with
//   // @background     goes on while the player has the controls
//   // @library        only for other scripts to import, as in: import { greet } from './my-tools.ts'
//   // @internals      uses `java`, at the end of this file, which the player has to allow
// Types of parameters are number, boolean, text and choice(a|b|c); scripts read them from `args`.
//
// Names of blocks, items and entities go without "minecraft:". Where many can match, a name may have "*" ("*_log"), be
// a tag ("#logs"), have block properties ("wheat[age=7]"), or be a list of names. A name that the game and its mods don't
// have is a TypeError that says what may have been meant; so is a property or a value that the block never has. A "*" or
// a tag that matches nothing is no error. Items and blocks may differ: "potato" is the item, "potatoes" the block.
// What is called `block` is always the bare id, "oak_log", and `state` always the text with properties, "oak_log[axis=y]".
// So compare `block` with a name, and look for a property in `state`. Where a call takes a `state`, a bare id will do.
// This file is all that a script can rely on. lib.ts, base.ts and the other scripts that come with the mod are for each
// other, and what they export may change with every version: copy what you need into a file of your own.
// When the player presses a movement key they take the controls: actions wait until they give them back.

/** The options of this run, by the names of the @param lines. */
declare const args: Record<string, any>

interface Pos { x: number; y: number; z: number }
/** A name, a "*" pattern, a "#tag", or a list of them. */
type Names = string | string[]
/** A position, or its three numbers in a list. */
type At = Pos | [number, number, number]

// ---------- time ----------

/** Waits for the next game tick, or a number of them; there are 20 in a second. */
declare function tick(ticks?: number): Promise<number>
/** Waits for the next frame on the screen. */
declare function frame(): Promise<void>
/** Waits a number of seconds. */
declare function sleep(seconds: number): Promise<void>
/** Never ends: keeps a script alive for its events. */
declare function forever(): Promise<never>
/** Ticks since the script started. */
declare function ticks(): number
/** Checks every tick until test gives something truthy, and returns it; null after `ticks` ticks. Without a limit it waits for ever. */
declare function until<T>(test: () => T | Promise<T>, ticks?: number): Promise<T | null>
/** Runs fn every so many ticks, never overlapping. The returned function stops it. */
declare function every(ticks: number, fn: () => unknown): () => void

// ---------- events ----------

interface Events {
  /** A line in the chat; without a sender it is from the game. */
  chat: { text: string; sender: string | null }
  hurt: { health: number; lost: number }
  death: Pos
  respawn: Pos
  /** More of an item came into the inventory. */
  item: { id: string; count: number; total: number }
  /** A menu opened or closed. */
  menu: { open: boolean }
  /** The text above the hotbar. */
  actionbar: { text: string }
  /** The player pressed a key while no screen was open: "g", "f6", "left.shift". */
  key: { key: string }
  /** A block near enough to be loaded changed: what it is now, and what it was before. */
  block: Pos & { block: string; state: string; before: { block: string; state: string } }
}
/** Calls fn for each event of a type, one at a time. Other types are what scripts.send sends, or an agent. The result stops it. */
declare function on<K extends keyof Events>(type: K, fn: (event: Events[K]) => unknown): () => void
declare function on(type: string, fn: (event: any) => unknown): () => void
/** The next event of a type, or null after `ticks` ticks. Without a limit it waits for ever. */
declare function next<K extends keyof Events>(type: K, ticks?: number): Promise<Events[K] | null>

// ---------- player ----------

interface Item {
  id: string
  count: number
  /** What is left of it. */
  durability?: number
  /** Given in an anvil. */
  name?: string
  enchantments?: Record<string, number>
  /** Such as "strong_healing". */
  potion?: string
  /** In a shulker box or a bundle. */
  contents?: Item[]
}
interface Entity extends Pos {
  /** For the calls below; changes when it is loaded again, unlike uuid. */
  id: number
  uuid: string
  type: string
  distance: number
  height: number
  hostile: boolean
  /** Blocks in a tick. */
  motion: Pos
  name?: string
  health?: number
  baby?: boolean
  held?: Item
  /** Of pets. */
  tame?: boolean
  /** Of a dropped item or in a frame. */
  item?: Item
  /** Of a sheep. */
  color?: string
  sheared?: boolean
  /** Of what can be ridden: which way it points, and the ids of who sits on it. */
  yaw?: number
  riders?: number[]
  /** Of a creeper: about to explode. */
  fuse?: boolean
  /** Of a villager. */
  profession?: string
  level?: number
}

declare const player: {
  state(): {
    x: number; y: number; z: number; yaw: number; pitch: number; speed: number
    /** The place of the block that its feet are in, in whole numbers; on a slab the one above. */
    at: Pos
    health: number; maxHealth: number; food: number; air: number; armor: number; level: number
    onGround: boolean; inWater: boolean; inLava: boolean; onFire: boolean; sneaking: boolean; sprinting: boolean
    using: boolean; sleeping: boolean; gliding: boolean; flying: boolean; dead: boolean; motion: Pos
    /** A boat, horse or the like. player.press('sneak') gets off, and steers with the movement keys. */
    riding: Entity | null
    /** The float of the fishing rod; `bite` is when to pull it in with player.use(). */
    fishing: (Pos & { bite: boolean; water: boolean }) | null
    slot: number; held: Item | null; offhand: Item | null
    mode: 'survival' | 'creative' | 'adventure' | 'spectator'; dimension: string; name: string
    effects: { id: string; level: number; ticks: number }[]
    /** How charged the weapon is, from 0 to 1. */
    attack: number
    /** The player has the controls. */
    paused: boolean
  }
  /** Where the feet are; cheaper than state. */
  pos(): Pos
  /** What the crosshair is on. */
  target(): (Pos & { block: string; state: string; face: string }) | { entity: Entity } | null

  /** Turns to a block, an exact point, an entity or an angle. */
  look(at: At | Entity | number | { yaw: number; pitch?: number }): Promise<true>
  /**
   * Walks there, around what is in the way: it jumps, swims, climbs, opens doors and shuts them behind it, and does not
   * fall, burn or drown. Goes to the nearest of several positions. Without `y`, to any height there. An entity is followed
   * until it is reached.
   *
   * `build`, `avoid`, `built`, `aim` and `scaffolding` are made for the schematic builder and not stable: they may
   * change with every version.
   */
  goTo(to: At | At[] | (Pos & { state: string })[] | { x: number; z: number } | Entity | number, options?: {
    /** How near is near enough, in blocks. When left out: in that block, or beside it if nobody can stand there. */
    within?: number
    /** Ends where the hand can get at one of the blocks, to mine or use it. */
    touch?: boolean
    /** Not stable. Ends where one of the blocks can be placed; the list is as for `player.build`. */
    build?: boolean
    /** Ends in the middle of the block. */
    exact?: boolean
    sprint?: boolean
    /**
     * May dig through what is in the way: true for anything, the names of the blocks, or their positions. Never true
     * where something is built.
     */
    dig?: boolean | Names | At[]
    /** May place blocks to climb or cross: true for dirt, stone and the like, or the names of the blocks. */
    place?: boolean | Names
    /** Not stable. Where `place` had better put none, as something else belongs there; it does so to save a long way. */
    avoid?: At[]
    /** Gives up after so many, with Timeout; 600 when left out. */
    seconds?: number
  }): Promise<Pos & {
    /** Blocks put down to stand on. */
    placed: Pos[]
    mined: number
    /** Not stable. How many of the blocks to `build` it placed on the way; it does so when it also may dig or place. */
    built: number
    /** Not stable. The block that can be placed from here, with `build`, or that the hand can get at, with `touch`. */
    aim?: Pos
  }>
  /** Not stable. Blocks that `goTo` with `place` has put down to stand on since the script started. */
  scaffolding(): Pos[]
  /** Holds keys for some ticks: "forward+jump"; forward, back, left, right, jump, sneak, sprint, attack, use. */
  press(keys: string | string[], ticks?: number): Promise<true>

  /** Breaks a block within reach with the best tool there is, and returns its id. */
  mine(at: At, options?: {
    /** False keeps what is in the hand; a name takes that. */
    tool?: boolean | string
    /** Fails with NoTool when nothing in the inventory would make it drop. */
    drop?: boolean
  }): Promise<string>
  /** Places one block within reach. It comes out as asked, "oak_stairs[facing=east]", or fails with NoItem, Unreachable or Refused. */
  place(at: At, state: string): Promise<true>
  /**
   * Places many blocks, several a second, each as soon as it is within reach: also while goTo walks past them. Blocks
   * next to each other in the list should be so in the world. "water" and "lava" are poured from buckets. Ends when all
   * are there, or when for `patience` ticks (10) none could be placed; `left` counts those, and `missing` has the items
   * that ran out. `anyOrder` is faster: it goes by what is nearest to where you look, not by the list.
   */
  build(blocks: (Pos & { state: string })[], options?: { patience?: number; anyOrder?: boolean }): Promise<{ placed: number; left: number; total: number; missing: string[]; refused: string[] }>
  /**
   * Right-clicks a block or an entity within reach. `menu` waits until its menu is open; `item` is held for it: a
   * "bucket" takes up a source of water or lava.
   */
  interact(at: At | Entity | number, options?: { menu?: boolean; item?: string }): Promise<true>
  /** Writes up to 4 lines on the side of a sign that it stands at. */
  write(at: At, lines: string[]): Promise<true>
  /** Hits an entity within reach once the weapon is charged; false when it is already dead. */
  attack(entity: Entity | number, options?: { charge?: boolean }): Promise<boolean>
  /** Clicks the use button, or holds it for some ticks: 20 draw a bow fully. -1 holds it until the item is used up. */
  use(options?: { item?: string; ticks?: number }): Promise<boolean>
  /** Eats that, or the food that wastes least; false when there is none or it is not hungry. */
  eat(item?: string): Promise<boolean>
  /** Takes an item into the hand, or what is in a slot from 0 to 35. Fails with NoItem. */
  hold(item: Names | number): true
  /**
   * Says something to everybody, in up to 256 characters. Where others play, all scripts together may send 5 at once and
   * then one every 3 seconds; more fails with TooMany. The same goes for commands, counted for themselves.
   */
  chat(text: string): void
  command(command: string): void
  respawn(): void
  /** Gets out of bed. player.interact with a bed goes into it. */
  wake(): void
}

/**
 * The character belongs to one script at a time: while an action of its runs, or for as long as it takes it. A script
 * with a higher priority interrupts one with a lower, which goes on afterwards where it was. It is 0 when nothing is said,
 * and Guard has 10: a job that must not be interrupted by a fight would take more, and seldom should.
 */
declare const body: {
  /** Prefer withBody, which also lets go when something fails. */
  take(priority?: number): Promise<true>
  free(): void
}
/** Runs fn while this script alone has the character: the usual way to keep it for several actions. */
declare function withBody<T>(fn: () => T | Promise<T>, options?: { priority?: number }): Promise<T>

// ---------- items ----------

interface Recipe {
  id: string
  count: number
  /** The block it is made at, such as crafting_table, furnace or stonecutter; null in the inventory. */
  at: string | null
  /** How long a furnace takes. */
  ticks: number
  ingredients: { any: string[]; count: number }[]
}

declare const inventory: {
  /** What is carried: slots 0-8 are the hotbar, 9-35 the rest. Armor and the other hand are in worn(). */
  items(): (Item & { slot: number })[]
  /** What is worn: slots 36-39 are boots to helmet, 40 is the other hand. */
  worn(): (Item & { slot: number })[]
  /**
   * How many are carried, as in items(). With `plain`, only those that container.put by name and inventory.craft take:
   * stacks as their item is made, without a name, enchantments, wear or anything in them.
   */
  count(item: Names, options?: { plain?: boolean }): number
  /** Empty slots. */
  free(): number
  /** Swaps a slot with a hotbar slot, or with 40, the other hand. */
  swap(slot: number, hotbar: number): void
  /** Puts on armor, or an item from a slot, in place of what is worn there. With Marrow, by name only as for `put`. */
  wear(item: Names | number): void
  /** Throws items away, or what is in a slot; all when no count is given. Returns how many. With Marrow, by name as `put`. */
  drop(item: Names | number, count?: number): number
  /** Crafts at least so many, at a crafting table within reach if it takes one. Returns how many it made. */
  craft(item: Names, count?: number): Promise<number>
  /**
   * All recipes for an item, also ones the recipe book does not have yet. With Marrow on a server, only the ones it has.
   */
  recipes(item: Names): Recipe[]
  /**
   * The steps to make items from what is in the inventory, or from `have`, through everything they are made of. They go
   * once what is `missing` is there too: that is what to find, such as logs for a chest. `left` is what remains in the
   * end. `at` are the blocks it may use, better ones first: crafting_table and furnace when left out.
   * With Marrow on a server it knows only the unlocked recipes, so `missing` may name what could be made.
   */
  plan(items: Record<string, number>, options?: { have?: Record<string, number>; at?: string[] }): {
    steps: { id: string; count: number; at: string | null; ticks: number; uses: Record<string, number> }[]
    missing: Record<string, number>
    left: Record<string, number>
  }
  /** What is known of an item without having it. `food` is how much it fills, `worn` where it is put on. */
  about(item: string): { id: string; name: string; stack: number; durability?: number; food?: number; fuel?: true; block?: string; worn?: string; tags: string[] }
  /** The text of a book in a slot; null when there is none. */
  read(slot: number): { title: string | null; author: string | null; pages: string[] } | null
  /**
   * Writes a book and quill in the hotbar, and signs it when there is a title. With Marrow it returns before the book is
   * closed, and a page has to fit the page of the book, 14 lines, or it is left as it was.
   */
  write(slot: number, pages: string[], title?: string): void
  /** Only in creative mode: puts any item in a slot, or empties it. */
  create(slot: number, item?: string, count?: number): void
}

interface Trade { index: number; cost: Item; cost2: Item | null; result: Item; uses: number; maxUses: number; soldOut: boolean }

/** The menu that is open: a chest, a furnace, a villager. Open one with player.interact(at, { menu: true }). */
declare const container: {
  /** Its own slots, without the player's. Null when none is open. */
  state(): { type: string; title: string; size: number; items: (Item & { slot: number })[]; trades?: Trade[]; level?: number; xp?: number
    /** Whether a script opened it. Leave one alone that the player did. */
    script: boolean
    /** Of a furnace or brewing stand, from 0 to 1. */
    progress?: number
    burning?: boolean
    /** Of a brewing stand: how often it can still brew. */
    fuel?: number
    /** Of an anvil, in levels. */
    cost?: number
    /**
     * For container.button: what a stonecutter makes, or the levels an enchantment costs and the one it shows. With
     * Marrow on a server, a stonecutter's are left out.
     */
    choices?: string[] | { cost: number; enchantment: string | null; level: number }[]
  } | null
  /**
   * Moves items out of it, or what is in one of its slots; all when no count is given. Returns how many it moved: fewer,
   * or 0, when there are no more or no room is left. With Marrow, by name as `put`.
   */
  take(item: Names | number, count?: number): Promise<number>
  /**
   * Moves items into it, or what is in a slot of the inventory, as inventory.items() has it; to a certain slot of the menu
   * if asked. Returns how many it moved, as `take` does. Slots: a furnace has 0 for
   * what is cooked, 1 for fuel and 2 for the result; an anvil 0 and 1, result 2; a smithing table 0 to 2, result 3; an
   * enchanting table 0 for the item, 1 for lapis; a stonecutter 0, result 1; a brewing stand 0 to 2 for bottles, 3 for
   * the ingredient, 4 for blaze powder.
   * With Marrow, by name only a stack with no name, enchantments, damage or contents of its own moves (0 when there is
   * no other): say such a one by its slot.
   */
  put(item: Names | number, count?: number, options?: { slot?: number }): Promise<number>
  /** The name an anvil gives; take slot 2 then. */
  rename(name: string): void
  /** Buys from a villager, by the index of the trade. Returns how often it could, 0 when it is sold out or too dear. */
  trade(index: number, times?: number): Promise<number>
  /**
   * Clicks a slot by its number in the whole menu: first its own, as in state(), then the player's 9-35, then the hotbar.
   * `take` and `put` are easier, and wait for the server.
   */
  click(slot: number, options?: { button?: number; mode?: 'pickup' | 'quick_move' | 'swap' | 'throw' | 'pickup_all' }): void
  /** A button of the menu, such as an enchantment (0-2) or a stonecutter's recipe. */
  button(id: number): void
  close(): void
}

// ---------- world ----------

interface Region {
  min: Pos
  size: Pos
  /** Each `state` there is in it, once. */
  palette: string[]
  /** Indices into the palette; x goes first, then z, then y. */
  data: Int32Array
  /** The id of a block, "oak_log"; null outside. */
  block(x: number, y: number, z: number): string | null
  /** The block with its properties, "oak_log[axis=y]"; null outside. */
  state(x: number, y: number, z: number): string | null
}
/**
 * What an area looks like from above. Every column is looked at from the sky down to the ground and no further, so
 * it doesn't tell of caves, cellars dug into rock, ores, or what stands below an overhang. `from` and `to` are its
 * corners and the heights that were looked at. A height is that of the space above a block, as in world.height: who
 * stands on the ground has the feet there.
 *
 * Natural or built goes by the id of the block and the dimension. So what players made of blocks that nature has too,
 * such as a hut of dirt, a wall of stone or logs, counts as land or as a tree, and hides what is under it; and what the
 * game built, such as a village, counts as built. Trees and plants are neither ground nor built, and are left out.
 */
interface Survey {
  from: Pos
  to: Pos
  /**
   * The area as text, a character for each column, with coordinates at the edges and a legend above:
   * `console.log(survey.map)`. It has 15,000 characters at most, enough for 100 x 130 columns. Of a larger area each
   * character stands for 2 x 2 columns, 3 x 3 and so on, and the legend says so; survey a part of it to see that
   * closely.
   */
  map: string
  /** Where no chunk is loaded: nothing is known of these columns, and nothing else here tells of them. */
  unloaded: { from: { x: number; z: number }; to: { x: number; z: number } }[]
  /** What is built, each being blocks that touch, the largest first. Fields, paths and rails are apart from the rest. */
  built: {
    /** Its lowest corner. */
    from: Pos
    size: Pos
    blocks: number
    /** The three most common blocks in it, and how many. */
    main: Record<string, number>
    /** What holds things, or is to work, sleep or ride at, and how many blocks: a bed has two. */
    has?: Record<string, number>
    /** It comes up to the edge of the area, or to where nothing is loaded, so there may be more of it. */
    cut?: true
  }[]
  /** Those that the game knows of: a server tells only of the ones near the player. Marrow gives no profession or level. */
  villagers: (Pos & { id: number; profession?: string; level?: number; baby?: true; name?: string })[]
  /** Of Litematica, also disabled ones, that reach into the area; null when the installed version can't be asked. */
  placements: Placement[] | null
  /** Only when asked for. A column is at `(z - from.z) * width + x - from.x` of each. */
  columns?: {
    width: number
    /**
     * A letter for each: "." land, "~" water, "!" lava, "#" built, "=" built in or over water, "?" not loaded, "_" no
     * ground down to `from.y`, "%" already inside of the ground at `to.y`, so not looked at.
     */
    kinds: string
    /** Heights, -9999 where there is none. The ground is also there below water and below what is built. */
    ground: Int32Array
    /** The surface of water or lava. Ice on water counts as water. */
    water: Int32Array
    /** What that stands on, mostly the ground; water - bed is how deep it is. */
    bed: Int32Array
    /** The top of what is built. */
    built: Int32Array
  }
}

/** Copies a box of blocks at once: far faster than asking for each. */
declare function region(from: Pos, to: Pos): Region

declare const world: {
  /** The id of a block, such as "oak_log"; "void_air" where nothing is loaded. */
  block(at: At): string
  /** The block with its properties, such as "oak_log[axis=y]". */
  state(at: At): string
  is(at: At, block: Names): boolean
  loaded(at: At): boolean
  light(at: At): { block: number; sky: number }
  biome(at: At): string
  /** `server` is its address, or null in a single-player world. */
  info(): { server: string | null; difficulty: 'peaceful' | 'easy' | 'normal' | 'hard'; minY: number; maxY: number }
  /**
   * Looks over an area, as before a build: land, water, what is built, villagers. Without `y` it sees all from the sky
   * down; in the Nether give both corners one below its roof. It works beside the game and holds nothing up. A million
   * columns at most. For the exact blocks of a small box there is region().
   */
  survey(from: At | { x: number; z: number }, to: At | { x: number; z: number }, options?: { columns?: boolean }): Promise<Survey>
  /** The height just above the highest block or water at a place. */
  height(x: number, z: number): number
  /** The first block on the line between two points, and where it is hit; null when nothing is in between. */
  ray(from: At, to: At, options?: { fluids?: boolean }): (Pos & { block: string; state: string; face: string; point: Pos }) | null
  /** What is written on a sign; null when there is none. */
  sign(at: At): { front: string[]; back: string[] } | null
  time(): { time: number; day: number; dark: boolean; raining: boolean; thundering: boolean }
  /** The names of everybody online. */
  players(): string[]
  /** Whether nothing is between the player's eyes and a block or an entity. */
  sees(at: At | Entity | number): boolean
  /**
   * Finds blocks, nearest first, without holding the game up: 16 of them within 48 blocks, or `limit` and `range`, which is
   * 256 at most. `visible` leaves out those out of sight. Ores are only
   * ever found when they are in sight. `open` leaves out those with no free side, and tells with `sky` how much light of
   * the sky gets to them, 0 in a cave, and with `dry` whether a side is free that is not under water.
   */
  find(block: Names, options?: { range?: number; limit?: number; visible?: boolean; open?: boolean; near?: At; minY?: number; maxY?: number }): Promise<(Pos & { block: string; state: string; distance: number; sky?: number; dry?: boolean })[]>
  /** Entities, nearest first; `range` is 32 and `limit` 64 when left out. */
  entities(options?: { type?: Names; range?: number; hostile?: boolean; visible?: boolean; limit?: number }): Entity[]
  /** An entity as it is now, or null when it is gone. */
  entity(entity: Entity | number): Entity | null
  /**
   * Waits until the server has answered all that was asked of it so far, and gives true; false when it has not after
   * `ticks` ticks (200 when left out). The game shows a block as gone at once, but what it drops comes from the server: after
   * this it is there. Blocks and items that were used take it a tick or two and the way there and back, all else, such as
   * clicks in menus, attacks and commands, 2 to 3 seconds. A block that it still mines, as it was late, is waited for too. With nothing to wait for it is true at once. Steps do not count.
   */
  settled(ticks?: number): Promise<boolean>
}

// ---------- schematics ----------

/**
 * `unknown` lists blocks this game does not have; they are left out. `supports` are places where it has nothing, but a
 * block of it would fall or break without one there, such as behind a sign in the air.
 */
interface Schematic { id: number; from: Pos; to: Pos; blocks: number; materials: Record<string, number>; unknown: string[]; supports: Pos[] }

/** `at` is where it was put, `from` and `to` the corners of the room it takes. */
interface Placement { name: string; file: string; at: Pos; rotation: 0 | 90 | 180 | 270; mirror: 'none' | 'left_right' | 'front_back'; enabled: boolean; from: Pos; to: Pos }

/** Litematica's schematics and vanilla structures, from the schematics folder. */
declare const schematic: {
  files(): string[]
  /** What is placed in the world with Litematica, if it is installed. */
  placements(): Placement[]
  /**
   * Reads one where it goes in the world: one of placements(), or a file with a place. Without `at` it is where it
   * stood when `save` wrote it, and fails when the file doesn't say that, or that was in another dimension.
   */
  open(source: { file: string; at?: At; rotation?: 0 | 90 | 180 | 270; mirror?: 'none' | 'left_right' | 'front_back' }): Promise<Schematic>
  /**
   * Writes the blocks between two corners, with signs, banners and the like, to a .litematic in the schematics folder,
   * which Litematica opens too: `await schematic.save('town/house', { x: 1, y: 60, z: 1 }, { x: 20, y: 80, z: 20 })`.
   * 4,000,000 blocks at most. It fails with NotLoaded when a part of the area is not loaded, as that would be air in
   * the file, and with Refused when there is such a file, unless `overwrite` is set.
   *
   * What chests, barrels and shulker boxes hold is in it only with `contents`, and only of those that were opened since
   * the world was joined, as it was then; `unseen` has the others. `entities: false` leaves out villagers, animals,
   * frames and all others; players are never in it. The file says where it stood: think of that before the player
   * shares it.
   */
  save(file: string, from: At, to: At, options?: { overwrite?: boolean; contents?: boolean; entities?: boolean }): Promise<{
    /** For `open`. */
    file: string
    /** The corners as they were saved, from the lowest one: heights that the world doesn't have are left out. */
    from: Pos
    to: Pos
    /** Without air. */
    blocks: number
    /** Those that the game knows of: a server tells only of the ones near the player. */
    entities: number
    unseen?: Pos[]
  }>
  /**
   * The block it has at a place in the world, with the properties that placing it decides; null outside of it or where
   * it says nothing.
   */
  state(schematic: Schematic, at: At): string | null
  /**
   * What is not yet as in the schematic, from the bottom up in rows there and back; up to `limit` (256) blocks.
   * "wrong" and "extra" ones have to be mined first. `item` is what makes the block, a bucket for water and lava.
   * `left` counts all, and `items` what they take. `extra: false` leaves out what is only too much, `fluid` asks for
   * only water and lava or none, and `ready` for blocks that have something to be placed against and would stay. With `near` the
   * nearest come first, a layer counting as four blocks. `now` is what is there instead, of "wrong" and "extra" ones.
   */
  todo(schematic: Schematic, options?: { limit?: number; minY?: number; maxY?: number; extra?: boolean; fluid?: boolean; ready?: boolean; near?: At }): {
    left: number; unloaded: number; items: Record<string, number>
    blocks: (Pos & { block: string; state: string; kind: 'missing' | 'wrong' | 'extra'; item?: string; now?: { block: string; state: string } })[]
  }
}

// ---------- the screen ----------

declare const ui: {
  /** What the script is doing, shown in the overlay, and how far it is from 0 to 1. */
  status(text: string, progress?: number): void
  /** A short notice for the player; agents get it in the log. */
  toast(title: string, text?: string): void
  /** A line in the chat only the player sees. With Marrow it shows as a notice, like toast's. */
  message(text: string): void
  /** Outlines blocks or an entity in the world. With Marrow what is behind a wall is dashed, and there is no label. */
  highlight(what: At | At[] | Entity, options?: { color?: string; seconds?: number; label?: string; through?: boolean }): void
  /** Removes this script's highlights. */
  clear(): void
  /** What the server shows on the screen. */
  hud(): {
    title: string | null; subtitle: string | null; actionbar: string | null
    bosses: { name: string; progress: number }[]
    sidebar: { title: string; lines: { text: string; score: number }[] } | null
  }
  /** Asks the player and returns their answer, or null when they close the question. */
  ask(question: string, answers?: string[]): Promise<string | null>
}

/**
 * The AI agent that is connected, if there is one. A script reacts at once and an agent within seconds, so a script does
 * the work and asks for what it can't decide itself: a new target, another plan. It never depends on an answer. What other
 * people wrote in the game goes in `data`, not in the text.
 */
declare const agent: {
  /**
   * Asks the agent and gives its answer, or `otherwise` when none came within so many seconds (3600 at most) or agents
   * are off. The answer is what a model wrote: check it before relying on it.
   *
   *   const next = await agent.ask('No more oak here. Where to?', { data: player.pos(), seconds: 60, otherwise: null })
   */
  ask(question: string, options: { seconds: number; otherwise: any; data?: unknown }): Promise<any>
  /**
   * Tells the agent something and goes on. It wakes one that waits for the script, though not again within 10 seconds:
   * what is told meanwhile comes together. For all else there is console.log.
   */
  tell(text: string, data?: unknown): void
}

/** Lines in the script's log. */
declare const console: { log(...values: unknown[]): void; warn(...values: unknown[]): void; error(...values: unknown[]): void }

declare const scripts: {
  list(): { name: string; title: string; description: string; state: string | null; status: string | null }[]
  /** Starts another script beside this one, by the name of its file. One that runs already is stopped and begins anew. */
  run(name: string, args?: Record<string, any>): string
  /**
   * Runs another script as a part of this one and gives its result, or fails with its error. It has the character
   * together with this script, and stops when this one does, or by scripts.stop(name).
   */
  call(name: string, args?: Record<string, any>): Promise<any>
  /** Stops a script, or this one. */
  stop(name?: string): boolean
  /**
   * Sends an event to a script that runs, which gets it with on(type, fn); it fails when that one doesn't listen for it.
   * With "*" it goes to all that listen. "retarget" gives a script new values for its options, checked as at its start.
   */
  send(script: string, type: string, value?: unknown): void
}

/**
 * What all scripts together remember of this world or server, such as what is in the chests. Every world has its own.
 * What is set replaces what was there, so give each thing a key of its own. It may be out of date: look again before
 * you rely on it. It holds 250,000 letters; then chests and failures from longest ago go, and when that is
 * not enough, `set` throws `Full`. `get()` copies all of it: in a loop, ask for single keys.
 *
 * The mod keeps its own things here too. Never set "areas" or a key that begins with "place ", "chest ", "failed ",
 * "job ", "furnace ", "helpers ", "replant ", "keeper ", "organise " or "guard ": use `places` and the functions below.
 */
declare const memory: {
  get(key: string, otherwise?: any): any
  get(): Record<string, any>
  /** Without a value it is forgotten. */
  set(key: string, value?: any): void
  /**
   * What was seen in chests, by scripts and by the player, those seen last first; with `item` only chests
   * that have it. It is a hint, so look again. Knowing what is in a chest is no leave to take it: it may be anybody's.
   * Take only where `places.allows(chest, 'storage')`. Chests in an area to keep out of are left out.
   */
  chests(options?: { item?: Names }): SeenChest[]
  /**
   * Notes that something did not work at a place, for this and other scripts: `memory.failed(chest, 'open', 'no way')`.
   * It is forgotten after a day, and there are 500 at most. Try such a place last, but do try it: things change.
   */
  failed(at: Pos & { dimension?: string }, what: string, why: string): Failure
  /** What is known of it, or null. */
  failure(at: Pos & { dimension?: string }, what: string): Failure | null
  /** Forgets that it failed. */
  worked(at: Pos & { dimension?: string }, what: string): void
}

/** `time` is the last time, in seconds since 1970, and `times` how often since it last worked. */
interface Failure { why: string; time: number; times: number }

interface SeenChest extends Pos {
  dimension: string
  block: string
  /** Slots, and how many of them are taken. */
  size: number
  used: number
  /** How many of each; the name begins with the id: "enchanted_book mending 1". */
  items: Record<string, number>
  /** When, in seconds since 1970. */
  seen: number
}

interface Place extends Pos {
  name: string
  dimension: string
  /** When it was set, in seconds since 1970; areas have none. */
  time?: number
  /** Only of an area that the player marked: what for, and its corners. x, y and z are the middle of its floor. */
  use?: string
  from?: Pos
  to?: Pos
}

/**
 * Places of this world with a name, for all scripts, agents and the player, who has `/psycho place set home`. Areas that
 * the player marked are found by their names too. A name says where something is, not that a script may dig there.
 */
declare const places: {
  /** Without a position it is where the player stands. A place of that name moves; an area's name is refused. */
  set(name: string, at?: Pos & { dimension?: string }): Place
  /** Or null. It may be in another dimension, where goTo does not lead: `if (home?.dimension === player.state().dimension)`. */
  get(name: string): Place | null
  list(): Place[]
  /** Whether there was one. */
  forget(name: string): boolean
  /**
   * Whether the player has marked an area for this use around a block, with the script Areas. False where there is none,
   * and in one to keep out of: `if (places.allows(chest, 'storage'))` before taking anything.
   */
  allows(at: At | (Pos & { dimension?: string }), use: 'storage' | 'gather' | 'farm' | 'build' | 'trade'): boolean
}

/** What a script remembers from one run to the next, in any world. */
declare const store: {
  get(key: string, otherwise?: any): any
  get(): Record<string, any>
  /** Without a value it is forgotten. */
  set(key: string, value?: any): void
}

// ---------- beside the language ----------

// All of JavaScript is there, and these; but no timers (use sleep and every), files or network.
declare function structuredClone<T>(value: T): T
declare function atob(text: string): string
declare function btoa(text: string): string
declare const crypto: { randomUUID(): string; getRandomValues<T>(array: T): T }
declare const URL: any, URLSearchParams: any, Headers: any, TextEncoder: any, TextDecoder: any, Buffer: any
// ---------- the game's internals ----------

/**
 * An object of Java. It has all fields and methods of its class by their real names, private ones too:
 * `mc.player.getHealth()`, `mc.options.fov`. Where a method and a field have the same name it is the method; java.get
 * and java.set reach the field. One of several overloads is chosen by the arguments, or by name:
 * `random["nextInt(int, int)"](1, 6)`. Lists and arrays have `[0]`, and for...of goes through anything that Java can go
 * through. The same object is always === itself; Java's own comparison is `a.equals(b)`.
 *
 * null, booleans, numbers and text are the script's own values, not objects; a long too big for a number stays one.
 * To Java, a number becomes the type that is wanted, a text also an enum constant, Identifier or Component, a
 * { x, y, z } a BlockPos or Vec3, a list an array or List, and a function any interface with a single method.
 */
interface JavaObject { [member: string]: any; [Symbol.iterator](): Iterator<any>; toString(...args: any[]): string }
/** A class: its static members, its nested classes, and `new` for its constructors: `BlockPos.new(1, 64, 1)`. */
interface JavaType extends JavaObject { 'new'(...args: any[]): JavaObject }

/**
 * Minecraft itself, for what the rest of this file can't do. Only for scripts with `// @internals` in the comment at
 * the top, and only when the player allows it in the settings; otherwise it fails with NotAllowed. Prefer the functions
 * above: they play like a player, while this can break the game, or what a server allows. Calls run on the client
 * thread, and Java's exceptions are errors by their class's name.
 *
 *   const mc = java.type('net.minecraft.client.Minecraft').getInstance()
 *   mc.gui.hud.setTitle('Hello')
 *   const events = java.type('net.fabricmc.fabric.api.client.message.v1.ClientReceiveMessageEvents')
 *   events.GAME.register((message) => console.log(message.getString()))
 */
declare const java: {
  /** A class by its full name. */
  type(name: string): JavaType
  /** Full names of classes of the game and its mods with a part or a "*" pattern in them, the shortest first. */
  search(name: string, limit?: number): Promise<string[]>
  /** The members of an object or class as written in Java; with a filter also inherited ones that have it in their name or type. */
  describe(object: JavaObject | string, filter?: string): string
  /** A field, also where a method has its name. */
  get(object: JavaObject, field: string): any
  set(object: JavaObject, field: string, value: unknown): void
  has(object: JavaObject, member: string): boolean
  /** Java's instanceof. */
  is(object: unknown, type: JavaType | string): boolean
  /** Everything in a collection, array, stream or map (as [key, value]), as a list of the script. */
  list(object: JavaObject): any[]
  /** An array of Java: java.array('int', [1, 2]). */
  array(type: JavaType | string, values: unknown[]): JavaObject
  /**
   * An object of an interface that calls the script: a function where it has a single method, or one by name for each.
   * A function given directly does the same. Java does not wait for it: the function runs a moment later, like the ones of
   * `on`, and Java gets `returns` at once, or false, 0 or null. When the script ends it does nothing any more.
   */
  callback(type: JavaType | string, fn: ((...args: any[]) => unknown) | Record<string, (...args: any[]) => unknown>, returns?: unknown): JavaObject
  /**
   * Calls a method on another thread and gives its result: that of an Executor, such as
   * `mc.getSingleplayerServer()` for the objects of its world, or a background one with null, for what takes long.
   */
  run(executor: JavaObject | null, object: JavaObject, method: string, ...args: unknown[]): Promise<any>
  /** What a CompletableFuture gives in the end. */
  wait(future: JavaObject): Promise<any>
  /**
   * Runs fn and lets go of the objects it got, but for what it returns. Objects are kept until the script ends, so this
   * is for work that goes through thousands again and again. fn can't be async.
   */
  scope<T>(fn: () => T): T
  release(...objects: JavaObject[]): void
}
