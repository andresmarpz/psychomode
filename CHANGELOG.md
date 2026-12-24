# Changelog

## Not released yet

- Scripts can look over an area with `world.survey`: land, water, what is built and villagers, also as a text map.
- Scripts can save an area as a `.litematic` with `schematic.save`. `schematic.open` puts it back where it stood.
- `schematic.placements()` also gives the room that each one takes.

## 0.1.0-alpha.1

The first release, for Minecraft 26.4.1.

- Scripts in TypeScript or JavaScript play through the game's own controls: they look, walk, dig, build, fight, craft,
  smelt, trade, and use chests and other menus. `api.d.ts` beside them documents every function.
- A panel (`J`) to run, stop and set up scripts, an overlay that says what they do, and `/psycho` in the chat.
- A movement key gives you the controls at once; `H` gives them back.
- Type errors in a script are told when it starts, without anything to install.
- A memory of each world: marked areas, places with a name, what was seen in chests, and what failed where.
- Eleven scripts come with it. Schematic builder, Materials, Organise chests and Keeper are experimental.
- AI agents write and run scripts through a local MCP server, with eight tools. Scripts can ask them questions.
- Experimental and off at first: what happens in the game can start an agent, through OpenCode.
- Other mods can give scripts more functions and events.

Never tried: a Realm, other players near, servers with protected areas or anti-cheat, and playing on Linux or macOS.
What is known to fail is in `docs/STATUS.md`.
