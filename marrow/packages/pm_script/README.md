# pm_script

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
kind. Property names are interned texts, so a lookup compares numbers: a short list, a table from 9 properties on.
Texts are `pm_text.Text`, so length and indexes are JavaScript's. A lone half of a surrogate pair still becomes U+FFFD when it is written in the source or crosses to the mod.

**Memory.** Each script has its own heap: vectors of things, named by index, with a mark and sweep collector. Blood's
ownership can't express the cycles a script makes, and reference counts would leak them. Nothing moves, so an index
stays valid; an arena that only grows would not survive a keeper that runs for hours. The collector runs only between
two instructions, where everything alive is in a register, cell or queue, so no code has to protect what it holds.
It traces with a list of its own, not by recursion. Stopping a script drops its heap.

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
| time of a `pump` | `budget_us`; the clock is looked at every 1000 instructions, and the next pump goes on |
| computing without waiting for anything | 20 s in all, then the script ends |
| calls in one another | 2000, then `RangeError` in the script |
| heap | 256 MB of each script, about counted |
| one array, one text | 4 million entries, 16 MB, so one instruction can't take all |
| source | 4 MB; 200 statements or expressions in one another, as the parser and compiler recurse |

An error of a script is a value that unwinds its frames; it never is a Blood trap. A trap would be a fault of the
engine, and would also leave the mod's mutex poisoned.

**Text.** Numbers and strings come from `pm_text`. `text.blood` still writes JSON strings itself, until `pm_text` has
JSON.

## The language so far

`const`, `let`, functions (declared, expressions without a name, arrows, `async`), `if`, `while`, `for (;;)`, `break`,
`continue`, `return`, literals of numbers, texts, templates, arrays and objects (also `{ a }` and `{ [k]: v }`),
members, indexes, calls, arithmetic, comparison, `&& || ??`, `?:`, assignment (also `+=` and the like), `++ --`,
`typeof`, `await`, `interface`, `type`, annotations, `as` and `!`. Of the library: `console`, `tick`, `ticks`, `args`,
the host functions, `length` and `push`.

The rest fails at load with a message that names it and its line: destructuring, spread, rest and default parameters,
`?.`, `for of`, `for in`, classes, `this`, `new`, `try`, `throw`, generators, regular expressions, `switch`, `do`,
`import`, `export`, `delete`, `in`, `instanceof`, bit operators, methods in object literals.

## Not done

- `wants` and `event` answer as if nobody listened; `on`, `next`, `until` and the rest of the prelude are not there.
- A pure engine can't read the scripts folder that `load` names. Imports will need the mod to hand the sources over.
- Nothing is compared with the Rust engine yet, and no speed is measured. Property access has no inline cache, and
  adding to a text copies it, so building a long text in a loop is quadratic.
