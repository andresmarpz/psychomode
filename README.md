# Psychomode

A Fabric client mod that runs [Psychoscript](https://github.com/anomalyco/psychoscript) scripts inside Minecraft. Scripts
are TypeScript or JavaScript and play through the game's own controls: they look, walk, mine, build, craft, trade and
fight like a player. You start and stop them from a panel, see them in an overlay, and take the controls back at any
moment. AI agents can write and run scripts through a local MCP server.

## Install

Needs Minecraft 26.4.x on 64-bit Windows, Fabric Loader 0.20 or newer, Fabric API and Java 25. Put the jar in
`.minecraft/mods`.

Fabric mods are not allowed on every server, and automation on fewer. Ask before you use it on one that is not yours.

## Use

| | |
|---|---|
| `J` | Opens the panel: run, stop, options and log of each script |
| `H` | Takes the controls from the scripts, or gives them back |
| A movement key | Takes the controls at once while a script plays |
| `/psycho run <script>`, `stop`, `list`, `resume` | The same from the chat |

Keys are changed in Minecraft's controls. The corner of the overlay, the turning speed and the rest are in the panel
under Settings.

## Scripts

They are in `.minecraft/psychomode/scripts`; a file saved there appears in the panel. `api.d.ts` beside them documents
every function, and editors such as VS Code use it for completion.

```ts
// @name Tree cutter
// @description Cuts trees until there is enough wood.
// @param count number 32 How many logs
import { gather } from './lib.ts'

on('hurt', () => ui.toast('Ouch'))
await gather('*_log', args.count, { onProgress: (n) => ui.status(`${n} logs`, n / args.count) })
```

These come with it:

- **Guard** fights monsters that come close and eats, while other scripts wait.
- **Gather** collects blocks with the best tool.
- **Wall** builds a wall or floor from where you look.
- **Schematic builder** builds Litematica schematics, with scaffolding that it takes away again.
- **Librarian roller** replaces lecterns until a librarian sells the book you want.
- **Areas** marks where jobs may work, and for what.
- **Materials** gets everything for a schematic or a list: from the chests, by crafting, smelting and gathering.
- **Organise chests** puts what is in the chests where your rules say. **Find in chests** shows where something is.
- **Jobs** goes on with a job that was not finished, such as after a restart.

A bundled script you have edited is not touched by updates.

## AI agents

Settings, Copy Agent Setup puts an MCP server entry for the agent's configuration in the clipboard. It needs Node.js. The
agent gets six tools: `docs`, `run`, `status`, `stop`, `save` and `screenshot`. The server listens only on this computer
and wants the token in `psychomode/agent.json`; it can be turned off in the settings.

Scripts reach only the game, not files or the network. The exception are scripts marked `// @internals`: they can use
Minecraft's own classes through `java`, with everything a mod can do. That is off until you turn on Script Internals in
the settings, which goes for agents too.

## Other mods

A mod can give scripts more functions and events. It names a class under `"psychomode"` in the entrypoints of its
`fabric.mod.json`, and describes what it adds in a `psychomode.d.ts` at the top of its jar, which editors and agents then
see beside the rest:

```java
public final class MyScripts implements ScriptPlugin {
	@Override
	public void register(Registry registry) {
		registry.now("waypoint", call -> Waypoints.find(call.text(0)));   // myMod.waypoint('home') in a script
	}
}
```

The interfaces are in `dev.psychomode.plugin`. The mod works without Psychomode too, as the class is only used by it.

## Build

Needs JDK 25 and Rust. `gradlew build` makes the jar in `build/libs`; `gradlew runClient` starts a game with a test world.

MIT licensed; the licences of the libraries inside are in `THIRD-PARTY.md`.
