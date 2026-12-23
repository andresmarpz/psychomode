# Roadmap

What comes next, in order. A finished item is deleted here; the git log has it.

## 1. Extensible

- **Internals.** `java` gives a script Minecraft's own classes, fields, methods and events by their real names. It is as
  powerful as a mod, so it is off until the player turns it on in the settings, and only for scripts that say
  `// @internals`. Everything else keeps the promise that scripts reach only the game.
  - Java objects stay in Java; a script holds a handle. Handles end with the run, or earlier with `java.scope`.
  - Calls run on the client thread. `java.run` is for other threads, such as the server of a single-player world.
  - A function given to Java is called back as an event of the script, never in the middle of Java's own work, so what
    it returns to Java is fixed beforehand.
  - Agents find their way with `java.search` and `java.describe`.
- **Other mods.** A Fabric entrypoint `psychomode` registers functions, events and their part of `api.d.ts`, which is
  merged for editors and for the agents' docs.
- **Scripts on scripts.** `scripts.call` runs another script and gives its result. Agents see the options of saved
  scripts and what libraries export.

## 2. Complete

Go through `api.d.ts` as the writer of any automation would. Candidates to check: armour, sleeping, riding, boats,
elytra, fishing, anvil, enchanting, smithing, brewing, signs and books, raycasts, scoreboard and boss bars. What only one
bundled script can do now, but many need, goes to `lib.ts`: scaffolding, taking down, stocking up.

## 3. Right

- A way down from a height without blocks, and no way for a script to fall to its death.
- The schematic builder finishes several different builds of 1000 blocks and more.
- Tested end to end: guard, wall, gather, librarian, highlights, commands, autostart, errors in the panel, the Node proxy.
- Native libraries for Linux and macOS.

## 4. Verified

With [Tear](https://github.com/anomalyco/tear): the wire format from both sides, the planner's promises (no lava, no
deep fall, nothing dug that holds the body, each step possible), and who holds the character.

## 5. Polished

Read everything once for simplicity; measure ticks and frames; run beside other mods and in a clean setup; CI; README.
