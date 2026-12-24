# How the character moves: what is left

The turning of the view is on `main` (`act/Wrist`, `act/Camera`, `act/Body.letGo`): no jumps in the walk and the wall.
What still looks like a machine is below, with what is known and what is only a guess. None of it has been changed yet.

How to measure: `dev/bench/motion.ts` in a game started with `up -Pfps=0`; the numbers and what they mean are in
`docs/BENCHMARKS.md`, "How it moves". `film=true` keeps pictures, `dev/bench/clips.mjs` makes clips of them. One change
at a time, and the same six jobs after each.

A trap in the figures: a frame of 4 ms after a hitch of 33 ms counts as a jump that nobody sees. Both jumps in the
zombie fights with the new turning were of that kind. Look at the frames in `run/motion/*.csv` before hunting for one.

## Nodding in fights

Known, from the frames and the code. While the view rests on a monster it is at 0.6 of its height for 60 % of the frames
and at 0.9, its eyes, for 35 % (skeleton: 57 % and 23 %), with hardly anything between. `Attack` aims by
`Sight.onEntity`, which begins at 0.6; while it waits, `guard` calls `player.look(foe)`, and `Look` goes to
`getEyePosition()`.

Written, never run: in `fight()` of `guard.ts`, look where a strike aims.

```ts
player.look({ x: foe.x, y: foe.y + foe.height * 0.6, z: foe.z }).catch(() => {})
```

`Look` itself should keep the eyes: that is right for villagers.

## Swinging between two monsters

Known, from the frames and the code: the view swings 41 to 64 degrees between two zombies, as `fight()` takes the
nearest anew each tick (`const [foe] = all`).

Written, never run: stay with one until another is clearly nearer, or can be struck when that one can't.

```ts
const [first] = all, same = all.find((e) => e.id === facing)
const foe = same && same.distance < first.distance + 1 && (same.distance < REACH || first.distance >= REACH) ? same : first
```

with `let facing = 0` before the loop and `facing = foe.id` after `calm = 0`. Both have to win the 40 fights as before:
10 each at 9 health against two zombies, two at an edge, a skeleton and one zombie.

With the new turning the view kept to one point of the skeleton for 8 to 20 % of the time in one set of runs and 0 to 3
% in the next, against 0 to 2 % before. Not looked into. A little slack in aiming at a monster may be the answer.

## Bobbing while building

Known: in the wall of 32 blocks the view turns back within 0.3 s 17 to 19 times in 14 s, as often as with the old
turning. A softer turn doesn't help, as it is sent to and fro.

A guess, not proven: the way and the hands take turns with the view. `Walk.steer` asks for it with priority 1, `Build`
with 10, so that it goes to the block, back to the way and to the next block. To find out, log who owns the camera in
each tick beside the yaw. `nav/` and `act/Body` are shared, and `Sweep`, if it lands, aims with priority 10 too.

## Smaller things

- Short keys: about a third of the presses in walk and wall last under 3 ticks. In some the back key is pressed at the
  start of a turn, as the legs go before the view has come round.
- A point straight below makes the yaw meaningless, and the view may spin for it. Seen in the records, not repaired.
- One walk of three took 25.3 s instead of 22.9, with four hitches in it. Whether they are the reason is not known.
- Not tried: the new turning on a server with delay, and what the player's eye says to the clips.
- When the limits hold, they could become a check in the suite: no jumps, at most 720 degrees a second.

## Guard at a drop

Commit `951a43b` on the local branch `guard-room`, never pushed by that name, not on `main` and not needed for the check
in `disturbed`: once on its way from a drop the guard goes on until two hits in a row would not throw it down. Its node
tests and `disturbed` passed once.

- At 700 ms and 9 health it is slain 9 times of 10 instead of falling: three hits of 3 health, 10 to 30 ticks apart, and
  it fights on at 3 health. Getting away may be better. Read the traces before designing anything.
- `footing.ts` counts a monster up to 9 blocks away. A skeleton shoots from about 15, and nobody has measured how far an
  arrow throws. A scene for it: the character on the last block, the skeleton 12 blocks away.
- A plain `summon zombie` may come with a spear, which killed the character within 2.6 s. Tests give `{IsBaby:0b}`,
  which prevents it; how the guard should deal with a spear is open.
