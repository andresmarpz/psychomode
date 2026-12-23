// @library
// How the character moves, in figures: what psychomodeDev.motion recorded of each frame, seen as a watcher sees it.
// Knows nothing of the game, so that src/test/scripts/motion.test.ts can plant faults in it.

export interface Frame {
  ms: number; tick: number; yaw: number; pitch: number; x: number; y: number; z: number; keys: number; screen: number
  /** The nearest monster, or -1, and where its middle is from the eyes. */
  mob: number; mobYaw: number; mobPitch: number; distance: number
}

export interface Figures {
  seconds: number
  /** Frames a second, and how many took so long that they say nothing. */
  fps: number; hitches: number
  /** The highest speed of the view, in degrees a second, and how fast it changed, in thousands of degrees a second each second. */
  speed: number; acceleration: number
  /** How often the speed changed by more than JUMP in a 60th of a second, and the most it did, in degrees a second. */
  jumps: number; jump: number
  /** How often the view went one way and back again within TURN_BACK. */
  flicker: number
  /** Of the time a monster near by moved across the view, how much the view was fixed to it, and the longest such time in seconds. */
  lock: number; locked: number
  /** Presses of a movement key that lasted less than SHORT ticks, and of how many. */
  taps: number; presses: number
  /** How often it stood still for a moment between two steps, with nothing else to do. */
  stops: number
}

/** More than this in a 60th of a second, in degrees a second, looks like a jump and not like a hand. */
export const JUMP = 300
const TURN_BACK = 300, SWING = 3, SHORT = 3, LOCK = 0.5, WINDOW = 200, CROSSES = 1, HITCH = 50
const ATTACK = 1 << 7, USE = 1 << 8

const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180

export function parse(text: string): Frame[] {
  const [head, ...lines] = text.trim().split(/\r?\n/), names = head.split(',')
  return lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [names[i], +v])) as unknown as Frame)
}

/** An angle without the jump from 180 to -180. */
function unwrapped(angles: number[]) {
  let at = angles[0] ?? 0
  return angles.map((a, i) => (at += i ? wrap(a - angles[i - 1]) : 0))
}

/** The frames at which an angle went SWING degrees one way and as far back within TURN_BACK. */
function turnsBack(a: number[], ms: number[]) {
  const pivots: number[] = []
  let way = 0, far = 0
  for (let i = 1; i < a.length; i++) {
    const from = a[i] - a[far]
    if (way === 0 ? Math.abs(from) >= SWING : from * way > 0) {
      way = Math.sign(from)
      far = i
    } else if (way !== 0 && Math.abs(from) >= SWING) {
      let before = far
      while (before > 0 && Math.abs(a[before] - a[far]) < SWING) before--
      if (Math.abs(a[before] - a[far]) >= SWING && ms[i] - ms[before] <= TURN_BACK) pivots.push(far)
      way = -way
      far = i
    }
  }
  return pivots
}

export function figures(frames: Frame[]): Figures {
  const ms = frames.map((f) => f.ms), yaw = unwrapped(frames.map((f) => f.yaw)), pitch = frames.map((f) => f.pitch)
  let speed = 0, acceleration = 0, jumps = 0, jump = 0, hitches = 0
  let last: [number, number] | null = null
  for (let i = 1; i < frames.length; i++) {
    const dt = (ms[i] - ms[i - 1]) / 1000
    // A menu hides the view, and in a frame that took too long nobody can tell how it moved.
    if (dt * 1000 > HITCH || dt <= 0) hitches++
    if (dt * 1000 > HITCH || dt <= 0 || frames[i].screen) { last = null; continue }
    // Near the zenith a turn of the yaw moves the picture little.
    const v: [number, number] = [(yaw[i] - yaw[i - 1]) * Math.cos((pitch[i] * Math.PI) / 180) / dt, (pitch[i] - pitch[i - 1]) / dt]
    speed = Math.max(speed, Math.hypot(...v))
    if (last) {
      // For the same time however often it draws, though what is quicker than a frame can't be seen in it.
      const change = Math.hypot(v[0] - last[0], v[1] - last[1]) / (dt * 60)
      jump = Math.max(jump, change)
      acceleration = Math.max(acceleration, change * 60 / 1000)
      if (change > JUMP) jumps++
    }
    last = v
  }

  const flicker = new Set([...turnsBack(yaw, ms), ...turnsBack(pitch, ms)]).size

  // Fixed to a monster: it crosses the view, and the view keeps its distance to it to half a degree.
  let crossing = 0, fixed = 0, locked = 0, since = -1
  for (let i = 0, from = 0; i < frames.length; i++) {
    while (ms[i] - ms[from] > WINDOW) from++
    const some = frames.slice(from, i + 1)
    let on = false
    if (from > 0 && some.every((f) => f.mob === frames[i].mob && f.mob >= 0 && !f.screen)) {
      const spread = (of: (f: Frame) => number) => { const all = some.map((f) => wrap(of(f) - of(frames[i]))); return Math.max(...all) - Math.min(...all) }
      if (Math.hypot(spread((f) => f.mobYaw), spread((f) => f.mobPitch)) >= CROSSES) {
        crossing++
        on = spread((f) => f.yaw - f.mobYaw) <= LOCK && spread((f) => f.pitch - f.mobPitch) <= LOCK
        if (on) fixed++
      }
    }
    if (on && since < 0) since = ms[from]
    if (on) locked = Math.max(locked, ms[i] - since)
    else since = -1
  }

  let taps = 0, presses = 0
  for (let key = 0; key < 7; key++) {
    let down = -1
    for (const f of frames) {
      const held = !!(f.keys & (1 << key))
      if (held && down < 0) down = f.tick
      else if (!held && down >= 0) {
        presses++
        if (f.tick - down < SHORT) taps++
        down = -1
      }
    }
  }

  // Tick by tick, as that is how it moves.
  const ticks: Frame[] = []
  for (const f of frames) if (ticks.at(-1)?.tick === f.tick) ticks[ticks.length - 1] = f; else ticks.push(f)
  let stops = 0, still = 0, busy = false, moved = false
  for (let i = 1; i < ticks.length; i++) {
    const a = ticks[i - 1], b = ticks[i], far = Math.hypot(b.x - a.x, b.z - a.z) / Math.max(1, b.tick - a.tick)
    if (far < 0.03) {
      still++
      if (b.screen || b.keys & (ATTACK | USE)) busy = true
    } else if (far > 0.08) {
      if (moved && still >= 2 && still <= 40 && !busy) stops++
      moved = true
      still = 0
      busy = false
    }
  }

  const seconds = frames.length > 1 ? (ms[ms.length - 1] - ms[0]) / 1000 : 0
  return { seconds, fps: seconds ? (frames.length - 1) / seconds : 0, hitches, speed, acceleration, jumps, jump, flicker, lock: crossing ? fixed / crossing : 0, locked: locked / 1000, taps, presses, stops }
}

/** One line of a table. */
export const line = (f: Figures) => `${f.seconds.toFixed(1)} s | ${f.speed.toFixed(0)}°/s | ${f.acceleration.toFixed(1)}k°/s² | ${f.jumps} jumps, most ${f.jump.toFixed(0)}°/s | ${f.flicker} back | lock ${(f.lock * 100).toFixed(0)} %, ${f.locked.toFixed(1)} s | ${f.taps} of ${f.presses} keys short | ${f.stops} stops | ${f.fps.toFixed(0)} fps, ${f.hitches} hitches`
