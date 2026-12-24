# Psychomode

A Fabric client mod that runs [Psychoscript](https://github.com/anomalyco/psychoscript) scripts inside Minecraft.
Scripts are TypeScript or JavaScript and play through the game's own controls: they look, walk, mine, build, craft,
trade and fight like a player. You start and stop them from a panel, see them in an overlay, and take the controls
back at any moment. AI agents can write and run scripts through a local MCP server.

**This is an alpha.** It has been tested much, but nearly all of it in a test game with one player. Try it in a world
that you have a copy of, and read [what is not tested](#what-to-expect-of-the-alpha) before you use it in one that
matters.

## Install

Needs Minecraft 26.4.1, Fabric Loader 0.20 or newer, Fabric API and Java 25, on 64-bit Windows, on Linux (x86-64, as new
as Ubuntu 22.04) or on macOS 11 or newer. Put the jar in `.minecraft/mods`.

Fabric mods are not allowed on every server, and automation on fewer. Ask before you use it on one that is not yours.

[The first ten minutes](docs/FIRST-STEPS.md) go from here to a script of your own.

## What to expect of the alpha

Tested in the game, on Windows in single-player: the panel, taking over, walking, digging, chests and other menus, and
agents that write and run scripts. Crafting, enchanting, fishing, boats and gliding work too, but fail now and then.
Mining under water often fails, and the character can drown.

Experimental, so stay near and look at what it does:

- **Schematic builder**: finishes small builds such as a hut. Of the two harder ones it was tried on, one of 149 blocks
  was left short, and one of 1085 had scaffolding left on it. Its log says what is missing.
- **Materials**, **Organise chests** and **Keeper** move your things between chests, and use every chest in the areas
  you mark. They passed their tests on small test bases, and have never run on a real one.
- **Wake Agents**: tried with a stand-in for the model. No real model has yet answered an event.

Never tried:

- a Realm, or playing beside other people; menus and walking were tried with delay on a test server of our own
- servers with protected areas or anti-cheat
- playing on Linux or macOS: there the engine and the program for agents pass their tests, but nobody has played with it

The API may still change between alphas, so a script of yours may need a change after an update. What is known to fail
is in [the status](docs/STATUS.md).

## Update

Put the new jar in the place of the old one, with the game closed. The [changelog](CHANGELOG.md) says what is new.

- Your own scripts, the settings, the marked areas and what is known of each world stay. The settings are in
  `config/psychomode.json`, all else in `psychomode`, both in `.minecraft`.
- A bundled script is replaced only when you have not changed it. One you have edited stays as it is, and one you have
  deleted stays away. If you edited `lib.ts` or `base.ts`, which others import, and a newer script fails, delete yours,
  take its line out of `installed` in `config/psychomode.json`, and start the game again.
- `api.d.ts`, `tsconfig.json`, `agent-tools.json` and `psychomode-mcp.exe` are always replaced.

Going back to an older version may lose sight of the marked areas; copy the folder `psychomode` before you update.

## Use

| | |
|---|---|
| `J` | Opens the panel: run, stop, options and log of each script |
| `H` | Takes the controls from the scripts, or gives them back |
| A movement key | Takes the controls at once while a script plays |
| `/psycho run <script>`, `stop`, `list`, `resume` | The same from the chat |
| `/psycho place set <name>`, `list`, `forget <name>` | Names where you stand, such as home, for scripts and agents |

Keys are changed in Minecraft's controls; the settings show when another mod uses one too. The corner of the overlay,
the turning speed and the rest are in the panel under Settings.

## Scripts

They are in `.minecraft/psychomode/scripts`; a file saved there appears in the panel.
[`api.d.ts`](src/main/resources/psychomode/api.d.ts) beside them documents every function, and editors such as VS Code
use it for completion. When you start a script, type errors in it appear in its log; it runs all the same.

```ts
// @name Potato farmer
// @description Harvests ripe potatoes and plants them again.
// @param range number 16 How far to look
const ripe = await world.find('potatoes[age=7]', { range: args.range, limit: 200 })
let done = 0
for (const at of ripe) {
  await player.goTo(at, { within: 1 })
  await player.mine(at)
  await until(() => inventory.count('potato') > 0, 40)   // picked up, within 2 seconds
  await player.place(at, 'potatoes')
  ui.status(`${++done} of ${ripe.length}`, done / ripe.length)
}
```

A script can rely on what is in `api.d.ts`. `lib.ts` and `base.ts` belong to the scripts that come with the mod and may
change with every version: copy what you need from them instead of importing it.

These come with it:

- **Guard** fights monsters that come close and eats, while other scripts wait.
- **Gather** collects blocks with the best tool. It leaves what looks built alone, and asks when nothing else is left.
- **Wall** builds a wall or floor from where you look.
- **Schematic builder** builds Litematica schematics, with scaffolding that it takes away again. It asks before it digs
  anything away, and takes from chests only when you set how near they must be, and only in areas marked for storage.
- **Areas** marks where jobs may take from chests, gather, build or trade, and where to keep out.
- **Librarian roller** replaces lecterns until a librarian sells the book you want.
- **Find in chests** shows which chests have an item, as far as they were looked into, and marks them.
- **Jobs** goes on with a job that was not finished, such as after a restart.
- **Materials** gets what a schematic or a list needs: from the chests, by crafting, smelting and gathering.
  Experimental.
- **Organise chests** puts what is in the chests where your rules say, and tells where everything is. Experimental.
- **Keeper** keeps enough of things in certain chests, harvests and plants fields, and empties furnaces. Experimental.

The last three, and Jobs when it goes on with one of them, work in the areas that you mark with **Areas**, and ask
before they begin. They are examples as much as tools: read them, copy them, change them.

## AI agents

Settings, Copy Agent Setup puts an MCP server entry for the agent's configuration in the clipboard. It starts
`psychomode-mcp.exe`, which comes with the mod, so nothing else needs to be installed. The agent gets eight tools:
`docs`, `run`, `status`, `answer`, `send`, `stop`, `save` and `screenshot`. The server listens only on this computer and
wants the token in `psychomode/agent.json`; it can be turned off in the settings.

With Wake Agents in the settings, which is off at first, a question, a death or a failed script can start an agent
through an automation of OpenCode. No real model has handled one yet, so this is untested.

What an agent writes is checked for type errors first, and neither run nor saved while it has any.

Scripts reach only the game, not files or the network. The exception are scripts marked `// @internals`: they can use
Minecraft's own classes through `java`, with everything a mod can do. That is off until you turn on Script Internals in
the settings, which goes for agents too.

## Other mods

A mod can give scripts more functions and events. It names a class under `"psychomode"` in the entrypoints of its
`fabric.mod.json`, and describes what it adds in a `psychomode.d.ts` at the top of its jar, which editors and agents
then see beside the rest:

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

Needs JDK 25 and Rust. `gradlew build` makes the jar in `build/libs`. With Node, `node dev/game.mjs up` starts a hidden
game in a test world, and `node dev/game.mjs test` runs all live tests in games of its own.
[How it works](docs/HOW-IT-WORKS.md) says where to begin for each change, and [AGENTS.md](AGENTS.md) has the rules.

MIT licensed; the licences of the libraries inside are in `THIRD-PARTY.md`.
