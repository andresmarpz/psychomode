# Local imports on the official Psychoscript

For a decision; nothing is built. Read on anomalyco/psychoscript `dev` 336a8a5, counted on this repository at 92c4ecd.

## What their Blood engine has

- **Static `import` only binds host globals.** It never reaches a module hook: `host_module` (`host.blood`) looks at
  globals and Node aliases, then throws. `export` is a syntax error in a program.
- **Refused by design** in their README ("No module loader or `export`", added by #70). No issue or PR asking for local
  files turned up in a search for import, module and export.
- **`__ps_module(name)`** (`builtin/core.blood`) is a global that loads a module once per run. The source comes from
  `ps.Host.module` (`ps.run*`) or from `ps.OsAbi.module_hook` (resumable runs, set with `abi_set_module_hook`), gets
  `name` as written and no referrer, and returns source text. The module's completion value (top-level `return`) is
  what the caller gets: any value, functions too. It is compiled as JavaScript, synchronously (no top-level `await`),
  under its own name. It is cached after it ran, so a cycle recurses. Their README does not mention it.
- **`ps_lower_esm_to_cjs(source, typescript, max)`** (`compiler/esm.blood`, public, #427) strips types and turns
  `import`/`export` into `require`/`exports`, and lists the dependencies. Nothing in their engine calls it.

## Proposal: lower with theirs, load with `__ps_module`

No concatenation, no tokenizer of our own, no change to their sources. Before a run, from the entry script: lower each
file, resolve its dependencies, and give each one this source (the entry script runs as a program, without `return`):

```
const exports = {}; const require = (n) => __ps_module({"./lib.ts": "lib.ts"}[n]); <lowered file>
return exports
```

A local `require` shadows the global one, which the lowered code allows for. Each file keeps its scope, runs once
under its path from the scripts folder, and errors name it and its line without any mapping.

**Tried** by writing the lowered form of `golden/script/modules.ts` by hand and running it with `ps.run_pure`: it runs,
`base` runs once, and an error in `lib/base.ts` says `lib/base.ts:7`. The one difference: imports are copies, so a
reassigned `export let` is not seen (`0 1 0` where ours says `0 1 1`).

**Not tried:** the lowerer itself (needs a build), a resumable run with our module hook, registered host functions
called from a module, snapshot and restore.

**Where:** `modules.blood` in the package that will hold the adapter for their engine; about 100 lines and tests. It
must refuse, with file and line: a cycle, `export let` or `var`, an import written over several lines (their lowering
puts it on one, which shifts the lines after it), an import that is not relative, a missing file. It also has to
replace the line break after the `exports.__esModule = true;` that the lowerer puts first, or every line is one off.

**Risk:** the lowerer and `__ps_module` are not a promised interface; we pin a commit. Without the lowerer we would
have to write our own rewriter of `import` and `export`, and strip types ourselves too, because `__ps_module` takes
only JavaScript. That is no longer small, so it is not proposed.

## What our scripts use

19 bundled scripts and 48 files in `dev/tests`; counted by statements at the start of a line.

| Form | Bundled | `dev/tests` |
|---|---|---|
| Files that import a local file | 16 (one only types) | 34 |
| `import { … } from './…'` | 33 | 50 |
| `type` names inside the braces | 31, in 12 files | 0 |
| Renamed (`as`) | 2 (`schematic.ts:7`) | 0 |
| `import type` | 1 (`jobs.ts:4`) | 0 |
| `export` function, async, `const`, class, `function*` | 30, 36, 39, 2, 1 | 4, 7, 8, 0, 0 |
| `export` interface, type | 22, 5 | 2, 0 |
| `export { … }` | 1 (`base.ts:7`) | 0 |
| `export type { … } from` | 1 (`base.ts:8`) | 0 |
| default, `* as`, `export *`, re-export of values, import for effects, `import()`, `require` | 0 | 0 |
| cycles, `export let`, top-level `await` or statements in imported files | 0 | 0 |
| `#x`, `Proxy`, `Reflect` | 0 | 0 |

Eight bundled files are imported: `base`, `lib`, `plan`, `layout`, `footing`, `fields`, `sort`, `wishes`. Imports of
`./test/…` in `dev/tests` point into the game's script folder. Names that are the same in two files don't matter with
a scope per file, so they were not counted.

With their `import` and `export` lines removed, all 67 files parse in their engine, types and all.

## Other differences in what a player sees

| Program does | Ours | Theirs |
|---|---|---|
| `console.log` of `undefined`, `Infinity`, `NaN` | `null` | as JavaScript; theirs is right |
| `throw 'a text'` | `Uncaught a text` | `Uncaught "a text"` |
| `throw { code: 4 }`, or any object or array | `Uncaught {"code":4}` | `Uncaught a non-data value` |

The last one is a fault of their Blood engine: their TypeScript tests expect `Uncaught {"code":7}`
(`test/errors.test.ts`). An issue is drafted.
