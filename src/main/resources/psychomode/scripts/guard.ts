// @name Guard
// @description Fights monsters that come close, shoots creepers, and eats. Other scripts wait meanwhile.
// @param range number 5 How near a monster may come
// @param retreat number 10 Health at which it backs off and eats
// @param creepers boolean true Shoot creepers with a bow
// @background

// These are left alone: they do nothing by themselves, or are too much for a sword.
const PEACEFUL = ['enderman', 'zombified_piglin', 'piglin', 'warden', 'wither', 'ender_dragon', 'shulker']
const PRIORITY = 10
const FREE = ['air', 'short_grass', 'tall_grass', 'fern', 'snow', '*_flower', 'dandelion', 'poppy', 'torch', '*_carpet']
const FALLS = [...FREE, 'water', 'lava', 'fire', 'magma_block', 'cactus', 'void_air', 'cave_air', 'powder_snow']

const eyes = (e: Entity) => ({ x: e.x, y: e.y + e.height * 0.85, z: e.z })

function threats() {
  return world.entities({ hostile: true, range: 16, visible: true }).filter((e) => !PEACEFUL.includes(e.type) && !e.tame)
}

/** Backs away from something, looking at it, to where there is firm ground. */
async function backOff(from: Entity, ticks: number) {
  const me = player.pos()
  const away = Math.atan2(me.z - from.z, me.x - from.x)
  for (const turn of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1]) {
    const x = Math.floor(me.x + Math.cos(away + turn) * 5), z = Math.floor(me.z + Math.sin(away + turn) * 5)
    const y = [0, 1, -1, -2].map((d) => Math.floor(me.y + 0.5) + d).find((y) => !world.is({ x, y: y - 1, z }, FALLS) && world.is({ x, y, z }, FREE) && world.is({ x, y: y + 1, z }, FREE))
    if (y === undefined) continue
    let there = false
    const walk = player.goTo({ x, y, z }, { minutes: 0.1 }).then(() => { there = true }, () => { there = true })
    for (let i = 0; i < ticks && !there; i++) {
      const e = world.entity(from)
      if (e) player.look(e).catch(() => {})
      await tick()
    }
    return
  }
  await player.look(from)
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

async function fight() {
  const weapon = inventory.count('*_sword') ? '*_sword' : inventory.count('*_axe') ? '*_axe' : null
  // It stops when nothing is near any more, and never follows far.
  for (let calm = 0; calm < 10;) {
    const me = player.state()
    if (me.dead) return
    const all = threats()
    const creeper = all.find((e) => e.type === 'creeper' && e.distance < 7)
    if (creeper) {
      calm = 0
      if (args.creepers && creeper.distance > 4 && inventory.count('bow') && inventory.count('arrow')) await shoot(creeper)
      else await backOff(creeper, 12)
      continue
    }
    const foe = all.find((e) => e.type !== 'creeper' && e.distance < args.range)
    if (!foe) {
      calm++
      await tick()
      continue
    }
    calm = 0
    if (me.health <= args.retreat && foe.distance < 4) {
      await backOff(foe, 10)
      if (me.food < 20) await player.eat()
      if (player.state().health <= args.retreat / 2) continue
    }
    if (weapon) player.hold(weapon)
    if (foe.distance > 3) {
      await Promise.all([player.look(eyes(foe)), tick(2)])
      continue
    }
    try {
      await player.attack(foe)
    } catch { /* it moved out of reach */ }
  }
}

let kept = 0
while (true) {
  await tick(3)
  const me = player.state()
  if (me.dead || me.paused || container.state()) continue
  const near = threats().some((e) => e.distance < (e.type === 'creeper' ? 7 : args.range))
  const hungry = me.food <= 14 || (me.health < 16 && me.food < 20)
  if (near) {
    ui.status('Fighting')
    await withBody(fight, { priority: PRIORITY })
    kept++
  } else if (hungry) {
    ui.status('Eating')
    const ate = await withBody(() => player.eat(), { priority: PRIORITY }).catch(() => false)
    if (!ate) await tick(100)
  }
  ui.status(kept ? `Watching · ${kept} fights` : 'Watching')
}
