# pm_text

The parts of JavaScript's library that need no script values, in Blood, without C. Every answer is checked against
Node: `marrow/golden/TextGolden.mjs` wrote the golden files, `case_tables.mjs` the Unicode tables.

| File | What |
|---|---|
| `numbers.blood` | `number_to_str`/`push_number` (`String(n)`), `to_fixed`, `to_radix`, `to_number` (`Number(s)`), `parse_float`, `parse_int`, `is_space` |
| `text.blood` | `Text`, a JavaScript string, and its methods; `substitute` for the `$` patterns of `replace` |

## Strings: the decision

**Indices and lengths are UTF-16 exact.** A script gets the same answers as in Node, also for emoji in a chat message
or a sign, and a string may hold half a pair.

The engine holds a string as `pm_text.Text`: `.Ascii(str)` when every unit is under 128, `.Wide(Vec<u16>)` otherwise.
Block and item ids are ASCII, so the common case is a plain byte string.

- Build with `Text.from_str` (UTF-8 from the game), `Text.from_units`, `Text.from_unit`, `Text.from_code_point`; never
  write `.Wide(..)` yourself. `to_str()` goes back to UTF-8, half a pair becoming U+FFFD.
- `t.push(more)` is `+=`. `len`, `unit`, `point` are the cheap readers.
- Index arguments are `i64`: pass the script's number through `to_i64()`, which is `ToIntegerOrInfinity` (NaN is 0,
  infinities saturate). An end or a `from` that was not given is `std.i64.MAX`; see each method.
- `==` is `a.equals(b)`; `<`, `>` and `sort()` without a function are `a.compare(b)`.

## Left out

No script of ours uses these: `localeCompare`, `toLocale*`, `normalize`, `toPrecision`, `toExponential`,
`toLocaleString`, `split` without a separator (the engine answers `[t]`).

A radix other than 10 and a power of two is rounded as V8 rounds it, past 2^53.

## Speed

Release build, on a computer that others were building on:

| What | Time |
|---|---|
| a million `String(n)`, mixed / whole | 443 / 48 ms |
| a million `toFixed(1)` | 155 ms |
| a million `Number(s)` of short texts | 47 ms |
| 100 KB of ASCII to upper and back | 0.66 ms |
| 100 KB split at commas | 1.1 ms |
| 100 KB past ASCII to upper case | 0.28 ms |

## Tests

```
node dev/game.mjs room <blood> --db <own> test packages/pm_text
node dev/game.mjs room <blood> --db <own> test --release packages/pm_text -k speed --show-output
```
