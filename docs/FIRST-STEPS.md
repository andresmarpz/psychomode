# The first ten minutes

From the jar to a script of your own. Do it in a single-player world: some servers forbid mods like this one, so ask
before you use it on one that is not yours.

## 1. Install

0. This is an alpha: make a new world for it, or a copy of one.
1. Install [Fabric Loader](https://fabricmc.net/use/installer/) for the Minecraft version that the README names, and
   start that profile once.
2. Put the Psychomode jar and [Fabric API](https://modrinth.com/mod/fabric-api) in `.minecraft/mods`.
3. Start the game and open a world.

Nothing else is needed. A message says once which key opens the panel, `J` at first. If a message says that a key does
two things, another mod uses it too: choose another key as in step 5.

## 2. Let it cut wood

1. Stand near some trees. Gather leaves logs that look like a part of a building, and asks before it takes those.
2. Press `J`. The panel lists the scripts. Hold the mouse over a Run button to read what its script does.
3. Press Run beside **Gather**, then close the panel with `J` or Escape: a script waits while a screen is open.

It walks to the trees and collects 32 logs. The corner of the screen shows what it does and how far it is.

## 3. Take the controls

Press any movement key. The script pauses at once and the character is yours. `H` gives the controls back, and it goes
on where it was. To end it, press `J` and then Stop, or type `/psycho stop`.

## 4. Change what it does

The `…` button beside a script opens its options and its log. For Gather, set the block to `sand` or
`birch_log`, or another number. It is best at what lies open; stone under the earth it may look for in vain. If a script
fails, the reason is there in red, above the options.

Good ones to try next:

- **Wall**: hold 36 cobblestone, look at the block where the wall should begin, and run it.
- **Guard**: runs beside other scripts, fights what attacks you and eats. Have a sword and food.
- **Areas**: marks where scripts may take from chests, gather or build, and where to keep out. Look at one corner and
  sneak, then at the opposite one and sneak.

The README lists all of them, and says which are experimental.

## 5. Settings

In the panel, under Settings: where the overlay is, how fast the head turns, and how many blocks are placed in a second.
The two keys are there too; a key that something else uses as well is yellow, and says what for.

## 6. Write one

1. In the panel, Open Folder opens `psychomode/scripts`.
2. Make a file `hello.ts` in it, with a text editor:

   ```ts
   // @name Hello
   // @description Looks around, jumps, and says where it is.
   // @param jumps number 3 How often it jumps
   const { x, y, z } = player.pos()
   ui.message(`I am at ${Math.round(x)} ${Math.round(y)} ${Math.round(z)}`)
   for (let i = 0; i < args.jumps; i++) {
     ui.status(`jump ${i + 1}`, (i + 1) / args.jumps)
     await player.press('jump', 2)
     await sleep(1)
   }
   ```

3. It appears in the panel. Save the file again after a change, and run it again; the game stays open.

`api.d.ts` in the same folder says what scripts can do, and the scripts beside it are examples. Don't import
`lib.ts` or `base.ts` in your own, as they may change with every version; copy what you need. A bundled script that you
edit stays as you left it when the mod is updated.

## 7. Let an agent write them

If you use an AI agent that knows MCP, Settings, Copy Agent Setup puts the entry for its configuration in the clipboard.
Then ask it for what you want done in the game. It sees the documentation, runs scripts and reads their logs. If you
don't use one, turn AI Agents off there.

An agent can also be started by what happens in the game: a script asks agents something, or one that an agent started
dies, fails, is stuck or ends a long job, and no agent is waiting for it. This works with
[OpenCode](https://opencode.ai). Turn on Wake Agents in the settings, then ask OpenCode to make an automation that
starts an agent when `psychomode` needs one. Each time costs a turn of its model: at most 3 a minute and 20 an hour.
This part is untested with a real model.

## When something is wrong

- **It stands still**: a screen is open, you have the controls (`H`), or another script has the character. The overlay
  says which.
- **"there is no way there"**: the place can't be reached without digging or building, which most scripts don't do
  unless an option allows it.
- **The panel says that the engine did not start**: the jar has no engine for your system, or something keeps it from
  being unpacked to `.minecraft/psychomode/native`; `logs/latest.log` says which.
