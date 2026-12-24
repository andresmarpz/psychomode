**The first alpha of Psychomode: scripts in TypeScript that play Minecraft 26.4.1 through its own controls.** They walk, dig, build, fight, craft and use chests like a player. A movement key gives you the controls back at once. AI agents can write and run scripts too.

## Install

1. Install Fabric Loader 0.20 or newer for Minecraft 26.4.1.
2. Put the jar below and [Fabric API](https://modrinth.com/mod/fabric-api) in `.minecraft/mods`.
3. Open a world and press `J`.

The first ten minutes are in `docs/FIRST-STEPS.md`. One jar is for Windows, Linux and macOS.

## Before you use it

- **It is an alpha.** Use a new world, or a copy of one.
- **Ask first on servers.** Many forbid mods that play for you. It hides nothing.
- **Experimental:** Schematic builder, Materials, Organise chests, Keeper, and Wake Agents in the settings.
- **Never tried:** a Realm, other players near, servers with protected areas or anti-cheat, and playing on Linux or macOS.
- **Agents can connect from the start,** but only from this computer and with the token in `psychomode/agent.json`. Turn AI Agents off in the settings if you use none.
- The program for agents, `psychomode-mcp`, is not signed. An antivirus may ask about it.

If something goes wrong, the script's log in the panel says why; for a crash, please send `logs/latest.log`.
