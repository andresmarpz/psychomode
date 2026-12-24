# Patches on Marrow

Applied by `node dev/game.mjs marrow build` to the commit in `../UPSTREAM`, in the order of their names.

**Development only.** `0001-fused-mods-provide-extern-services.patch` lets a fused mod call native code, so that test
games can run the Rust engine (`../packages/pm_engine`) until `pm_script`, pure Blood, takes over. Marrow refused the
feature (their issue 212): it is never released, never sent to them, and removed when `pm_script` runs scripts. Nothing
that we release may need it.

## Stand-ins in test games, to be removed

Not patches, but kept here to be seen with them. They are in `../testkit`, which only the pack for test games has.

| Stand-in | What it replaces | Remove when |
|---|---|---|
| `ui.hud`: only `actionbar`, the text of a `title` command this mod ran, shown once a second command behind it has changed `max_health` | the client's HUD | the pin has their #263 |

`psychomodeDev.command` is no stand-in: it is a tool of the tests, as `src/dev` is for Fabric.
