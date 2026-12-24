# pm_host

What a mod knows of a script engine: `Engine`, the values that cross it and the steps it takes. `lib.blood` documents
the protocol; `Engine.Scripted` stands in for an engine in tests.

## What an engine has to do

Whatever stands behind `pm_host.Engine` has to run the same scripts in the same way. This is read from
`native/src/engine.rs`, `prelude.js` and `java.js`, from the golden programs and from the scripts themselves.

### The proof

`marrow/golden/script/*.ts` (with `lib/`) and `marrow/golden/script.txt`, which the Rust engine wrote: what each
program logs, then `exit <ok> <value>`. They cover classes, generators, spread and patterns, optional chaining,
operators and coercions, the library (arrays, strings, maps, objects, JSON, regular expressions, promises), the
prelude, imports, uncaught errors of each kind, and garbage made while values are moved about.

### What the scripts use

69 files (bundled scripts, live tests, their helpers, benchmarks):

- TypeScript, types stripped and never checked here. `import` in 47 files, static and relative (`./lib.ts`), also
  `import type`. Classes in 2, generators in 1. No enums, getters, private names, labels or `for await`.
- `async`/`await` in 63, optional chaining in 36, spread in 34, `??` in 28. 93 regular expression literals.
- Library, most used first: `Math` (`min`, `floor`, `max`, `ceil`, `round`, `hypot`, `abs`), `Set`, `Map`,
  `Error`, `Object` (`keys`, `entries`, `fromEntries`), `JSON.stringify`, `Date.now`, `Promise.race` and `all`,
  `catch`, `finally`; array `filter`, `map`, `find`, `some`, `every`, `sort`, `reduce`, `flatMap`, `at`; string
  `split`, `startsWith`, `replace`, `replaceAll`, `match`; `toFixed`.

### Running a script

- A script is one module with top-level `await` and `return`. Its arguments are the global `args`. Its exit carries
  its completion value; a promise is awaited, a function value crosses as its source text.
- Imports are resolved by the engine from the scripts folder, and a changed file is read again at the next start.
- A name ending in `.js` is JavaScript, any other TypeScript.
- Calls still pending when the program returns are abandoned, and their continuations never run. A script stays
  alive by awaiting something (`forever()`).

### Host calls

`load` gets one line per function: `s path` is answered at once, `a path` gives a promise. A function that returns
`Value.Error` throws. Several asynchronous calls may be open at once. A call nobody waits for any more (the script
ended or was stopped) is told to the mod as `Step.Cancel`.

The engine's own globals: `tick(n)`, `frame()`, `forever()`, `ticks()`, `console.log/info/debug/warn/error` (levels
0, 0, 0, 1, 2), and from the prelude `on`, `next`, `until`, `every`, `sleep`, `withBody`, `region`. `java.js` adds
`java`, stand-ins for the game's objects, which needs objects whose properties the host answers. Marrow has no JVM.

### Events

A script listens from its first `on` or `next` of a type; `wants` says whether any script does. Events that come while
it is busy are kept, at most 512 of a type, the oldest dropped. One listener takes them in order and awaits each
handler before the next.

### Time and limits

- `pump(frame, budget_us)` never holds the game much past the budget, whatever a script computes. The Rust engine
  moves a stretch of compute longer than 1 ms to a worker thread; host calls still run on the game's thread.
- A stretch of compute over 20 s ends the script. Heap at most 512 MiB, source at most 4 MiB.
- `stop` and `pause` work at any time, also on a script that is computing.

### Errors

An uncaught error ends the script with `ok` false and `{kind, message, line, column, suggestions}`. The message reads
`TypeError: …`; `line` is in the script. A compile error arrives the same way, as the exit. Something thrown that is no
error reads `Uncaught …`. In the log, text shows as it is, an error as `name: message`, anything else as JSON.

### What `Engine` assumes of the engine behind it

- **It never calls into the mod.** Every host call, also one answered at once, leaves the engine as `Step.Call` in the
  middle of the script's statement and goes on with `answer`. An engine whose immediate calls are a callback that has
  to return a value (as `ps.Host.call` in the official Blood runtime) can't do that: the mod would have to be reachable
  from inside the engine's layer, and this service would change.
- `Step.Log` arrives as the script logs, not when the run stops.
- The engine reads imported files itself (`load` only gets the folder).
- `pump` takes microseconds and can leave a script in the middle of computing, to go on at the next one.
- `Value` crosses as data, with `Bytes` and `Ints` apart, and keeps the order of map fields.
