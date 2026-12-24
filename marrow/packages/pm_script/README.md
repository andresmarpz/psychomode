# pm_script

> **Stopgap, frozen. Do not extend it.** It is to be replaced by the official PsychoScript engine in Blood (`blood/` of
> [anomalyco/psychoscript](https://github.com/anomalyco/psychoscript)). What is written below about what is missing
> is from before the library was started.

The script engine in Blood, with no native code. It is a layer of `pm_host.Engine` (`pm_script.Engine.Blood(state)`);
the mod keeps the `pm_script.State` in a mutex between hooks.

**State: the first slice.** A thin path through every part. It is not the language of our scripts yet; see the end.

## Design

**From source to run.** Lexer → tree (one flat list of nodes) → name resolution → register bytecode. Types are
skipped by the parser and never become nodes. Name resolution finds the variables that an inner function uses: those
live in a cell on the heap, all others are registers, so a loop over locals touches no heap. Blood can't store
closures, so compiling to closures is not possible; an instruction is an enum with its operands, run by one `match`.

**Values.** A `Value` is 16 bytes and copied: `undefined`, `null`, a bool, an `f64`, or the place of a text, object,
cell or waiting function in the script's heap. Arrays, functions, errors and promises are objects of one struct with a
kind. Property names are interned texts, so a lookup compares numbers: a short list, a table from 9 properties on, and each place in the
source that names a property remembers where it found it last.
Texts are `pm_text.Text`, so length and indexes are JavaScript's. A lone half of a surrogate pair still becomes U+FFFD when it is written in the source or crosses to the mod.

**Memory.** Each script has its own heap: pools of things in blocks of 1024, named by index, with a mark and sweep
collector. Blood's ownership can't express the cycles a script makes, and reference counts would leak them. Nothing
moves, so an index stays valid. A collection goes in slices, at calls and rounds of loops, of at most about 0.8 ms of
work each, one for every 64 KB a script allocates: while marking, every write into the heap marks what it writes, and
the registers are looked at again before the sweep. It traces with a list of its own, not by recursion. A collection
also begins when the number of objects or texts is half way to its limit. Stopping a script drops its heap.
Text that grows by `+=` is kept in halves until somebody reads it.
**Calls and steps.** All state of a running script is data: a stack of activations and one vector of registers. No
script call is a Blood call, so the engine can leave after any instruction and come back: for a host call or a log line
(a `Step`), when the time is up, or for `stop`. It follows that **no function of the engine may call back into a
script**: `map`, `filter`, `sort` and their like will be written in the script language and compiled with the script.

**Async.** `await` only stands in an async function's own frame, so suspending copies that one frame into the heap and
pops it. Promises and the job queue follow the language's order of microtasks, including the extra turns when a
promise is resolved with a promise. `tick(n)` is a promise that a pump of a later tick resolves.

**Limits.** Scripts are foreign input.

| | |
|---|---|
| time of a `pump` | `budget_us`; the clock is looked at every 200 rounds of loops and calls, and the next pump goes on |
| computing without waiting for anything | 20 s in all, then the script ends |
| calls in one another | 10,000, then `RangeError` in the script |
| heap | 512 MB of each script, about counted; 2 million objects, 4 million texts |
| one array, one text | 10 million entries, 16 million code units |
| source | 4 MB; 200 statements or expressions in one another, as the parser and compiler recurse |

An error of a script is a value that unwinds its frames; it never is a Blood trap. A trap would be a fault of the
engine, and would also leave the mod's mutex poisoned: after one, the mod drops the `State` and makes a new one
with `State.new()`, and calls `load` again. All scripts are gone with it.

**Text.** Numbers and strings come from `pm_text`. `text.blood` still writes JSON strings itself, until `pm_text` has
JSON.

## The language so far

Variables with patterns; functions (named or not, arrows, `async`, `function*`, default and rest parameters); classes
with fields, `static` members and methods; `this`, `new`, `instanceof`; object literals with methods; `if`, the loops,
`switch`, `try`, `catch`, `finally`, `throw`; all the operators, `?.`, spread, `await`, `yield`; and TypeScript's
types, which are read over. Of the library: `console`, `tick`, `ticks`, `args`, `NaN`, `Infinity`, the errors, the
host functions, `length`, `push` and a generator's `next`. A regular expression can be written but has no methods yet.

`import` and `export` of names, also `import type`: the engine can't read files, so the mod hands over every `.ts` file
of the scripts folder with `pm_script.set_source(mut state, path, code)` (again when one changes, `remove_source` when
one goes), with `/` in the path. A file runs once, before those that import it. `load_fault(state, path, code)` says why
a script would not load. A test loads every bundled script, live test and benchmark this way; loading is all it shows,
as most of the library they use is not there yet.

The rest fails at load with a message that names it and its line: default imports and exports, `import * as`,
`export .. from`, `import()`, files that import each other, `extends` and `super`, getters
and setters, `yield*`, `async function*`, spread after `new`, a class as an expression, `var`, `enum`, `namespace`,
labels, holes in arrays.

Where it differs from the Rust engine:

- `new` works on a plain function; the Rust engine takes only classes. A class can be called without `new`.
- A class is written out as a function and assignments, so its methods are seen by `for in` over its `prototype`.
- A generator does not bind its parameters until it is first asked. It can't be spread or destructured yet.
- The message of an uncaught error has no `at ..` lines, as columns are not kept.
- Assigning to a `const` fails at load, where the Rust engine fails when the line runs.
## The golden file

`marrow/golden/script/*.ts` are programs; `marrow/golden/script.txt` is what the Rust engine says to them, written by
`pm_oracle rust-golden <psychomode.dll> <folder> <files>`. The tests of this package compare.
The barrier is under test: with `Limits.gc_stress` the collector takes one step between instructions, and every golden
program has to say the same. `Limits.gc_planted` leaves out one kind of barrier (property, array item, closure
variable, or the second look after a `delete`), and the test demands that each shows. Every new write into the heap
needs the barrier, and everything that moves entries of an array or object down needs `moved_down`.

## Speed

Measured on the shared Windows computer with `pm_oracle` (release), so give or take 30 %. The scripts are in
`marrow/golden/script_bench`; Node with `node golden/ScriptBench.mjs`.

| ns per operation | this | Rust engine | Node |
|---|---|---|---|
| a round of a loop with arithmetic | 57 | 31 | 3 |
| a property access, object of 3 names | 20 | 19 | 1 |
| a property access, object of 15 names | 20 | 18 | 1 |
| push, read or write of an array entry | 65 | 35 | 4 |
| a call of a small function | 71 | 58 | 4 |
| `+=` while a text grows to 100 KB | 92 | 75 | 17 |

With short-lived objects made over 10, 50 and 200 MB that stay alive, a slice of the collector took at most 2.1 ms and
a step with a budget of 1 ms at most 3.4 ms (once 8.5 ms). The Rust engine's longest steps were 7.5, 34 and 78 ms.
Not sliced: what one instruction does, the worst found being a `push` that moves an array of 9 million (35 ms).

## Not done

- `wants` and `event` answer as if nobody listened; `on`, `next`, `until` and the rest of the prelude are not there.
- Little is compared with the Rust engine's answers yet; not the errors it throws.
