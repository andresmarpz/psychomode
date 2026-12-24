## Adding a call

Every function of `api.d.ts` is already named (`names.blood`) and fails with `NotThere` until its part answers it.
Edit only `api_<first word>.blood`, for example `world.time`; `args` are the script's arguments:

1. In `<part>_call`: `"world.time" => .Some(done(num(marrow.Core.tick().to_f64()))),` (values and errors: `calls.blood`).
2. A call the script awaits: `.Some(wait(mut c, data, c.tick + n))`; end it in `<part>_job`, undo it in `<part>_drop`.
3. An event: `emit(mut c, "name", value)` in `<part>_tick` (a new `_tick` is listed in `watch`, `calls.blood`).
4. A test in `api_tests.blood`, which drives the call through `pm_host.Engine.Scripted` and the simulated game:
   `let state = calling("world.time", 0u64, Vec.new<pm_host.Value>())`, `let h = Host.new("")`, then
   `provide { marrow.SimHost(sim) } { drive_scripted(state, mut h) }`, and `shown(...given[0u64], 0u64)` is the answer.

Run `node dev/game.mjs marrow mod`, then in a game (`marrow up`) `node dev/game.mjs marrow run <file.ts>`.
A service that `Game` lacks also goes into the `needs` of the hooks (`engine.blood`) and `caps` (`marrow.blood`).

## Actions: calls that use the character

A call goes through `act(mut c, uses, data, until)` (`body.blood`) instead of `wait` when it moves the character or
uses its hands: walking, looking, mining, placing, using, eating, pressing keys, clicking in a menu, moving items.
`uses` is what it needs, of `USES_HANDS`, `USES_LEGS` and `USES_HEAD`. A call that only reads needs none of this.

- Its `<part>_job` is asked each tick only while the script has the character. While the player has the controls, or a
  script with a higher priority the character, it is not asked: keys are let go at once, and it goes on when the turn
  comes back. That holds for background scripts too.
- Count ticks with `j.age`, which stands still meanwhile, never with `c.tick`. Look at the game again each time: after
  a pause the character may be elsewhere and the menu closed.
- Say the keys anew each tick with `press_keys`; what is not asked again is let go.
- A newer action of the same script that uses the same ends the older one with `Replaced`; death ends it with `Died`.
- To finish, return `.Some(value)` from `<part>_job`; to give up, `.Some(pm_host.Value.Error { name, message })`, which
  the script's call throws.
- `<part>_drop` runs once when the job goes, however it went, also after it succeeded: let go there of what the job
  holds (a stack on the cursor, what is kept in `Calls`), and do nothing if there is nothing left.

## Schematics

`schematic.*` reads from `config/psychomode/schematics/` in the game folder, not from `schematics/` as on Fabric: a
Marrow mod reaches no other folder. Files of more than 1 MiB can't be read. There are no Litematica placements, and
`save` is not there. `packages/pm_schematic` reads the files; its README says where it differs from Java.

## The hands

`player.hold`, `inventory.swap` and `wear` and `container.close` answer at once and are done over the next ticks
(`hands.blood`): Marrow clicks only in an open screen, so the inventory is opened, clicked and closed. A script must
not see that half done, and `answer` (`calls.blood`) sees to it in one place; no call has to:

- an awaited call of `player`, `inventory`, `container` or `ui` is answered only when `hands_busy` is false;
- a `container.*` call that answers at once finds no menu while the inventory is open;
- what reads the inventory takes `expected(c, slot)` and `expected_slot(c)`, not the game: they tell how it will be.

A new call that uses the hands, reads the inventory or opens a menu goes into one of those parts and needs nothing
else. One in another part has to be added to `needs_hands`. A job that goes on by itself (a walk that places blocks)
asks `hands_busy` before it acts. Who reads the inventory reads it with `expected`.

The hands also give way. What moves the character and answers at once is refused while the player has the controls or
another script has the character (`acts_at_once` in `calls.blood`; add a new one there). While clicks are still to be
made, the script that asked holds the character (`hands_claim`), so that a movement key takes it over. The click
sequence under way then ends at once: what is on the cursor goes back, the inventory is closed and no more is done.
`take`, `put` and `trade` are actions (`act`): they finish or undo the one move under way and go on when it is the
script's turn again.
