# ux: the first ten minutes of a new player

`bf92697` repairs the panel, a script's page, the overlay, the settings and questions; its message lists what. Only `ui/`,
the language file, `docs/FIRST-STEPS.md` and one check in `dev/tests/panel.ts` changed, no shared file.

## Verified on `13dbbf2`

- Build with the Java tests; the live tests `panel` and `takeover` at 1x, once.
- `bundled` at 1x, but for one check: "keeps a librarian who has the book" failed in both runs. The test waits 10 ticks
  after it summons the villager, the server stood still for 1.2 s just then, and the script looked a second before the
  villager was there. It should wait until the villager is seen. All of `bundled` passed with the same screens on
  `bd26b17`, before the rebase.
- Every screen seen in the real jar with only Fabric API, at 1280 x 720 with GUI scale 2, 854 x 480, and 1280 x 960 with
  scale 4. The panel without an engine was seen with a made-up reason.
- The guide's steps with Gather (run from the panel, taken over, given back, stopped) and the script Hello.

## Not verified

- The panel by keyboard was tried once, with key events made by a script, before the repairs; the other screens were not.
- Wall and Guard were not run to their end as the guide has it, only by the live test. Open Folder, Edit File and Copy
  Agent Setup were not pressed.
- Other languages, and names of keys that are longer than a letter.

## Left, the worst first

1. Nothing in the game says that `J` opens the panel. Who does not read the guide sees no sign of the mod.
   `Psychomode.afterTick` could say it once, beside `tellClash`.
2. Errors are written for who writes scripts: "allow that with { dig: true, place: true }" (the walking), and the message
   in the corner begins with "NoPath:" or "Error:" (`Scripts.exit`; `run.failure().getMessage()` has it without).
3. Gather that finds nothing ends as "Done · 0 of 32", in green, with "Nothing more in reach; got 0". It could say that
   there are no trees within 48 blocks, and what to do.
4. That message is taller than Minecraft's places for messages, so for a new player, whose first place is taken by the
   hints how to walk, it covers the name and first line of the failed script in the overlay (`Overlay.draw`).
5. A type error of a misspelt function lists the whole type of `ui` before "Did you mean 'message'?".
6. A question longer than its room ends in dots; the rest is only in its tooltip, so not for who has no mouse.
