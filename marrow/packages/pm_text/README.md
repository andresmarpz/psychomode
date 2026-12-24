# pm_text

The parts of JavaScript's library that need no script values, in Blood, without C. Every answer is checked against
Node: `marrow/golden/TextGolden.mjs` wrote the golden files, `case_tables.mjs` the Unicode tables.

| File | What |
|---|---|
| `numbers.blood` | `number_to_str`/`push_number` (`String(n)`), `to_fixed`, `to_radix`, `to_number` (`Number(s)`), `parse_float`, `parse_int`, `is_space` |
| `text.blood` | `Text`, a JavaScript string, and its methods; `substitute` for the `$` patterns of `replace` |
| `regex_*.blood` | `Regex`, JavaScript's regular expressions |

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

## Regular expressions

`Regex.compile(pattern, flags)` once, then `exec` (from an index), `matches`, `all`, `replace`, `split`, `search`.
Flags `gimsuy`, groups, names, back references, lookahead and lookbehind, lazy and greedy, and the lenient grammar of
browsers without `u`. `lastIndex` is the engine's to keep. `RegexError.Syntax` and `.Unsupported` are a script's
`SyntaxError`; `.TooManySteps` and `.TooDeep` end the match.

**Refused** (`Unsupported`): the flags `d` and `v`, `\p{..}`, `(?i:..)`, two groups of one name, names past ASCII,
groups more than 100 deep, patterns over 20000 characters.

**Not as Node:** under `u`, Node sometimes finds a match between the halves of a pair (`/(?!.)/u` at 2 in `'a😀b'`).
The standard does not, and neither does this.

### How many steps to allow

Each call takes a `Budget`, which counts down and can be shared by several calls.

**About 100,000 steps are a millisecond.** Measured between 50,000 (groups repeated over a long text) and 280,000 a ms
in a release build. So a limit of 2,000,000 steps ends a runaway pattern within some 40 ms. It is enough for most
patterns over 1 MB of text, but one that has to try every place takes far more: `(\w+)_ore\b` uses 1.7 million for
100 KB.

- A step is one instruction or one way backed out of. Long runs of one character cost a step per four.
- A run of one character over a long text is charged after it is done: it can overshoot by the length of the text.
- `Budget.depth` (1,048,576 ways back, some 32 MB at most) is apart from the steps: `(a|b)*` holds about four per
  round, so it ends in `TooDeep` past some 250,000 rounds, where Node goes on. `[ab]*` needs one.
- Compiling is outside the budget: microseconds for the patterns of our scripts.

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
| compile a pattern of our scripts | 4 to 6 µs |
| 100 KB searched for a literal that is not there | 0.13 ms |
| 100 KB against `water\|lava\|torch\|…`, `^.*zebra`, `^.*?zebra` | 1.2 ms |
| 100 KB against `(\w+)_ore\b`, which has to try every place | 9 ms |
| 100 KB against `^(a\|b)*$` | 17 ms |

## Tests

```
node dev/game.mjs room <blood> --db <own> test packages/pm_text
node marrow/golden/RegexGolden.mjs 300000    # 450,000 cases to golden/local/; then test --release --timeout 600, and deletenode dev/game.mjs room <blood> --db <own> test --release packages/pm_text -k speed --show-output
```
