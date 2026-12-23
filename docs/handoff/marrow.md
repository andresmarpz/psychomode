# Handoff: Marrow comparison

Research only. No code, commits, branches, builds, test games or background processes came from this thread. The
uncommitted changes in the main checkout are not from it.

## Goal

The user asked: "what's this project and how does it compares to us? would it ever "fold us in" or are we a complement
to it?" about https://github.com/MarrowMC/marrow. That was answered; nothing is open.

## Conclusions (Marrow's main branch as read on 2026-12-23)

- Marrow is a mod loader for vanilla 1.7.10, 1.21.1 and 26.1.2, with mods written in Blood. It competes with Fabric, not
  with Psychomode. It is early: GitHub repo created 2026-12-22, 10 stars, 1,064 of 1,065 commits by one person, and its
  README lists live gameplay checks and FPS benchmarks as unfinished.
- We can't run together today. Its `AGENTS.md` bans Fabric and Mixin compatibility, and JavaScript outside its website.
  It also doesn't list 26.4, which we need.
- It is unlikely to take us in as a dependency or bundled mod. It could build its own version: both projects are MIT, so
  code can be reused either way if the licence notice is kept.
- The overlap is its bot and MCP server: move, look, dig, place, interact, attack, `goto`. The live `goto` steers straight
  at the target or along waypoints the caller gives. An A* planner exists, but I found no live caller. I found no live
  crafting action and no script runtime like ours.

## What it means for us

- Stay on Fabric and don't plan around Marrow. Our edge is survival play, the script library and the agent loop.
- Look again if it gets real users and supports current Minecraft versions. A port would mean replacing the Fabric
  entrypoint, the mixins and the direct Minecraft calls. That the Rust engine and scripts would mostly carry over is my
  estimate, not verified.
- Optional idea for roadmap section 4: number every event, so an agent can ask for "everything since N" and see what it
  missed. Marrow's bot does this (`events_since` in `packages/agent/bot/jobs.blood`). I have not checked whether the
  uncommitted agent work in the main checkout already does something like it.

## Not verified

I read Marrow's README, rules, bot code and parts of its agent, runtime and CLI code. I did not build or run it, so its
own claims about what works are untested. `WAVE5_HEADLESS_BOT.md` there is marked historical: don't take its list of
features as what exists.

## Lesson

Marrow's README and specs describe more than the live code does. The spec says `goto` uses A*; the code behind the HTTP
action doesn't. Rule: before comparing features, follow the call from the public entry point, not the documentation.

## Next steps

None needed. The event numbering above is the only thing worth picking up.
