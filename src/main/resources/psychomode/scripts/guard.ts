// @name Guard
// @description Fights monsters that come close or shoot, keeps away from creepers, and eats. Other scripts wait meanwhile.
// @param range number 5 How near a monster may come
// @param retreat number 10 Health at which it backs off and eats
// @param creepers boolean true Shoot creepers with a bow
// @background
import { safer, type Column } from './footing.ts'

// These are left alone: they do nothing by themselves, or are too much for a sword.
const PEACEFUL = ['enderman', 'zombified_piglin', 'piglin', 'warden', 'wither', 'ender_dragon', 'shulker']
/** Hurt from afar. The second kind can't be walked up to. */
const SHOOTERS = ['skeleton', 'stray', 'bogged', 'parched', 'pillager', 'witch'], FLYERS = ['blaze', 'ghast', 'breeze', 'phantom', 'vex']
const PRIORITY = 10
const FREE = ['air', 'short_grass', 'tall_grass', 'fern', 'snow', '*_flower', 'dandelion', 'poppy', 'torch', '*_carpet']
const FALLS = [...FREE, 'water', 'lava', 'fire', 'magma_block', 'cactus', 'void_air', 'cave_air', 'powder_snow']

function threats() {
  return world.entities({ hostile: true, range: 16, visible: true }).filter((e) => !PEACEFUL.includes(e.type) && !e.tame)
}
const shoots = (e: Entity) => SHOOTERS.includes(e.type) || FLYERS.includes(e.type)
/** Those it could not get at: how near each came, and the health it had then. */
const unreached = new Map<number, { near: number; health: number }>()
/** Whether it is worth stopping other work for. One it could not get at is, once it comes nearer or something hurts. */
function matters(e: Entity) {
  const left = unreached.get(e.id)
  if (left) {
    const { health } = player.state()
    if (e.distance > left.near - 0.7 && health >= left.health) {
      left.health = health
      return false
    }
    unreached.delete(e.id)
  }
  return e.distance < (e.type === 'creeper' ? 7 : shoots(e) ? 14 : args.range)
}
const canShoot = () => inventory.count('bow') > 0 && inventory.count('arrow') > 0

/** The height of firm ground near a height, or undefined. */
function ground(x: number, y: number, z: number, steps: number[]) {
  return steps.map((d) => Math.floor(y + 0.5) + d).find((h) => !world.is({ x, y: h - 1, z }, FALLS) && world.is({ x, y: h, z }, FREE) && world.is({ x, y: h + 1, z }, FREE))
}

/** The direction away from all of them, the near ones most, as an angle in the plane. */
function awayFrom(all: Entity[]) {
  const me = player.pos()
  let x = 0, z = 0
  for (const e of all) {
    const d = Math.max(0.5, e.distance) ** 3
    x += (me.x - e.x) / d
    z += (me.z - e.z) / d
  }
  return Math.atan2(z, x)
}

/** The keys that go in a direction, whichever way it looks. */
function keysTo(angle: number, yaw: number) {
  const side = Math.round(((((angle * 180) / Math.PI - 90 - yaw) % 360) + 360) / 45) % 8
  return [['forward'], ['forward', 'right'], ['right'], ['back', 'right'], ['back'], ['back', 'left'], ['left'], ['forward', 'left']][side]
}

/** How far a hit can throw it: a deep hole that near behind it is as bad as one right there. A wall in between holds it. */
function thrownDown(x: number, y: number, z: number, angle: number) {
  const h = Math.floor(y + 0.5)
  for (const d of [0.8, 1.6, 2.4, 3.2]) {
    const at = (down: number) => ({ x: Math.floor(x + Math.cos(angle) * d), y: h - down, z: Math.floor(z + Math.sin(angle) * d) })
    if (!world.is(at(0), FREE)) return false
    if ([1, 2, 3, 4].every((down) => world.is(at(down), FALLS))) return true
  }
  return false
}

/** What is in the columns around, looked up once in a while, as it is asked for many of them. */
let columns = new Map<string, Column>(), columnsAt = -100, columnsY = 0
function column(x: number, z: number): Column {
  const y = Math.floor(player.pos().y + 0.5)
  if (ticks() - columnsAt > 40 || y !== columnsY) {
    columns = new Map()
    columnsAt = ticks()
    columnsY = y
  }
  const key = `${x} ${z}`, known = columns.get(key)
  if (known) return known
  const is: Column = ground(x, y, z, [0, 1, -1]) !== undefined ? 'floor' : !world.is({ x, y, z }, FREE) ? 'wall' : [1, 2, 3, 4].every((down) => world.is({ x, y: y - down, z }, FALLS)) ? 'hole' : 'low'
  columns.set(key, is)
  return is
}

/** The keys for a step away from them without turning around, where there is ground to step on and to be thrown to. */
function stepBack(all: Entity[]) {
  const { x, y, z, yaw } = player.state()
  const away = awayFrom(all)
  for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.7, -1.7]) {
    const a = away + turn
    if (![0.8, 1.6].every((d) => ground(Math.floor(x + Math.cos(a) * d), y, Math.floor(z + Math.sin(a) * d), [0, -1]) !== undefined) || thrownDown(x, y, z, a)) continue
    return keysTo(a, yaw)
  }
  return null
}

/** The keys for a step straight up to one, where the ground is open. */
function stepUp(foe: Entity) {
  const { x, y, z, yaw } = player.state(), a = Math.atan2(foe.z - z, foe.x - x)
  if (![0.8, 1.6].every((d) => ground(Math.floor(x + Math.cos(a) * d), y, Math.floor(z + Math.sin(a) * d), [0, -1]) !== undefined)) return null
  const keys = keysTo(a, yaw)
  return keys[0] === 'forward' ? [...keys, 'sprint'] : keys
}

/** Runs off from them, until they are far enough or so many ticks have passed. */
async function run(all: Entity[], far: number, ticks: number) {
  const me = player.pos(), away = awayFrom(all)
  for (const turn of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1]) {
    const x = Math.floor(me.x + Math.cos(away + turn) * 7), z = Math.floor(me.z + Math.sin(away + turn) * 7)
    const y = ground(x, me.y, z, [0, 1, -1, -2])
    if (y === undefined) continue
    await Promise.race([
      player.goTo({ x, y, z }, { seconds: 6 }).catch(() => {}),
      until(() => all.every((e) => (world.entity(e)?.distance ?? 99) > far), ticks),
    ])
    return
  }
}

/** How far off the nearest is. Arrows reach further, so those that shoot count as nearer. */
const nearest = () => Math.min(99, ...threats().map((e) => shoots(e) ? e.distance - 7 : e.distance))
/** Eating takes 32 ticks, in which a zombie comes 4 blocks nearer, and then the weapon has to charge again. */
const QUIET = 7, CLOSE = 4.5
/** Until then there is no use in trying to eat. */
let nothing = 0

/** Eats, and breaks it off when something comes too near. */
async function eat() {
  const from = ticks()
  let done = false, ate = false
  player.eat().then((x) => { ate = !!x }, () => {}).finally(() => { done = true })
  await until(() => done || nearest() < (ticks() - from < 24 ? CLOSE : 3), 250)
  if (done && !ate) nothing = ticks() + 100
  // Whatever needs the hands ends it; this has nothing to do.
  if (!done) await Promise.race([player.goTo(player.pos(), { within: 2, dig: 'bedrock' }).catch(() => {}), tick(3)])
}

async function shoot(target: Entity) {
  let drawing = true
  const drawn = player.use({ item: 'bow', ticks: 22 }).finally(() => { drawing = false })
  while (drawing) {
    const e = world.entity(target)
    if (!e) break
    // An arrow drops about this much on its way.
    await Promise.race([player.look({ x: e.x, y: e.y + e.height * 0.7 + e.distance ** 2 * 0.006, z: e.z }), tick(3)])
    await tick()
  }
  await drawn
}

/** How near one has to be to be struck, from feet to feet. */
const REACH = 3.2
/** So many ticks without a hit and without coming nearer, and one is not going to get here. */
const PATIENCE = 30

async function fight() {
  const weapon = inventory.count('*_sword') ? '*_sword' : inventory.count('*_axe') ? '*_axe' : null
  /** Whom it is striking at, or 0. */
  let striking = 0
  /** Whom it waits for to come within reach, since when, how near that one came, and when it last looked. */
  let awaited = 0, since = 0, closest = 0, seen = 0
  // It stops when nothing is near any more, and never follows far.
  for (let calm = 0; calm < 10;) {
    const me = player.state()
    const menu = container.state()
    if (me.dead || menu && !menu.script) return
    const all = threats().filter(matters)
    const [foe] = all
    if (!foe) {
      calm++
      await tick()
      continue
    }
    calm = 0
    const close = all.filter((e) => e.distance < 5 && !(SHOOTERS.includes(e.type) && e.distance > 2))
    const creeper = all.find((e) => e.type === 'creeper')
    if (creeper?.fuse && creeper.distance < 6) {
      await run([creeper], 7, 20)
      continue
    }
    // A hit throws it, and with a drop behind it that is the end: first of all it gets away from there.
    const inwards = me.onGround ? safer(me, all, column) : null
    if (me.health <= args.retreat && !inwards && !all.some((e) => shoots(e))) {
      if (me.food < 20 && ticks() >= nothing && nearest() >= QUIET) {
        await eat()
        continue
      }
      // One or two are better struck, which throws them back: whoever runs is caught again while eating.
      if (close.length > (weapon ? 2 : 0)) {
        await run(all, 10, 60)
        continue
      }
    }
    if (!close.length && !inwards && canShoot() && (foe.type !== 'creeper' || args.creepers)) {
      if (foe.distance > 4) {
        await shoot(foe)
        continue
      }
    }
    if (FLYERS.includes(foe.type) && foe.distance > 4) {
      await run([foe], 16, 40)
      continue
    }
    // One that can't come, such as over a gap, would be waited for without end, and the job below with it.
    if (!shoots(foe) && !inwards) {
      if (foe.id !== awaited || ticks() - seen > 10 || foe.distance < closest - 0.5) {
        awaited = foe.id
        since = ticks()
        closest = foe.distance
      }
      const stuck = ticks() - since
      if (stuck > PATIENCE) {
        if (stuck < 7 * PATIENCE && canShoot() && (foe.type !== 'creeper' || args.creepers)) await shoot(foe)
        else {
          const up = foe.type !== 'creeper' && stuck < 2 * PATIENCE && stepUp(foe)
          if (up) await player.press(up.filter((k) => k !== 'sprint'), 2)
          else unreached.set(foe.id, { near: closest, health: me.health })
        }
        seen = ticks()
        continue
      }
    }
    seen = ticks()
    if (weapon) player.hold(weapon)
    // One that was thrown back is out of reach for a while: whoever stands here meanwhile gets the next strike.
    const struck = all.find((e) => e.id === striking)
    if (foe.distance < 4 && (!striking || foe.distance < REACH && (struck?.distance ?? 99) > REACH)) {
      const { id } = foe
      striking = id
      player.attack(foe).then((hit) => { if (hit) since = ticks() }).catch(() => { /* it moved out of reach, or another came nearer */ }).finally(() => { if (striking === id) striking = 0 })
    } else if (!striking) {
      player.look(foe).catch(() => {})
    }
    if (inwards) {
      const keys = keysTo(Math.atan2(inwards.z - me.z, inwards.x - me.x), player.state().yaw)
      player.press(keys[0] === 'forward' ? [...keys, 'sprint'] : keys, 3).catch(() => { /* the next step takes over */ })
      await tick()
      continue
    }
    // The arm reaches further than theirs: a step back while the weapon charges, and up to those that shoot.
    const back = close.some((e) => e.distance < (e.type === 'creeper' ? 3.4 : 2.5)) ? stepBack(close) : null
    if (back) await player.press(back, 2)
    else if (SHOOTERS.includes(foe.type) && foe.distance > 2.5) {
      // It backs off as fast as one walks: a way that is planned anew every second stops each time, and never gets there.
      const up = stepUp(foe)
      if (up) {
        player.press(up, 3).catch(() => { /* the next step takes over */ })
        await tick()
      } else await player.goTo(foe, { within: 2, seconds: 1.2 }).catch(() => {})
    }
    else await tick()
  }
}

// It looks at its options each time, so there is nothing to break off.
on('retarget', (to) => { Object.assign(args, to) })

/** For how many rounds something has stood near without coming, such as behind a fence. */
let waited = 0
let kept = 0
while (true) {
  await tick(3)
  const me = player.state()
  const menu = container.state()
  // The player's own menu is theirs.
  if (me.dead || me.paused || menu && !menu.script) continue
  const hungry = me.food <= 14 || (me.health < 16 && me.food < 20)
  if (threats().some(matters)) {
    ui.status('Fighting')
    // Whoever opened it goes on afterwards, or finds it closed.
    if (menu) container.close()
    await withBody(fight, { priority: PRIORITY })
    kept++
  } else if (hungry && !menu && ticks() >= nothing && (nearest() >= QUIET || ++waited > 30)) {
    waited = 0
    ui.status('Eating')
    await withBody(eat, { priority: PRIORITY }).catch(() => {})
  }
  ui.status(kept ? `Watching · ${kept} fights` : 'Watching')
}
