# Roadmap

What comes next, in order. A finished item is deleted here; the git log has it.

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
