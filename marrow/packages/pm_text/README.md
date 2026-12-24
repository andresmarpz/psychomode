# pm_text

The parts of JavaScript's library that need no script values, in Blood, without C. Every answer is checked against
Node: `marrow/golden/TextGolden.mjs` wrote the golden files, `case_tables.mjs` the Unicode tables.

| File | What |
|---|---|
| `numbers.blood` | `number_to_str`/`push_number` (`String(n)`), `to_fixed`, `to_radix`, `to_number` (`Number(s)`), `parse_float`, `parse_int`, `is_space` |
| `text.blood` | `Text`, a JavaScript string, and its methods; `substitute` for the `$` patterns of `replace` |
| `regex_*.blood` | `Regex`, JavaScript's regular expressions |
| `json.blood` | `json_read` (a flat list of nodes), `JsonWriter`, `json_quote`, `json_spaces` |
| `date.blood` | `date_fields`, `date_utc`, `date_to_iso`, `date_parse`, `time_clip` |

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

**About 100,000 steps are a millisecond.** Measured between 40,000 (groups repeated over a long text) and 280,000 a ms
in a release build; a debug build does some 20,000. So a limit of 2,000,000 steps ends a runaway pattern within some 40 ms. It is enough for most
patterns over 1 MB of text, but one that has to try every place takes far more: `(\w+)_ore\b` uses 1.7 million for
100 KB.

- A step is one instruction or one way backed out of. Long runs of one character cost a step per four.
- A run of one character over a long text is charged after it is done: it can overshoot by the length of the text.
- `Budget.depth` (1,048,576 ways back, some 32 MB at most) is apart from the steps: `(a|b)*` holds about four per
  round, so it ends in `TooDeep` past some 250,000 rounds, where Node goes on. `[ab]*` needs one.
- Compiling is outside the budget: microseconds for the patterns of our scripts.

### A match over several turns

`begin(input, from)`, then `go_on(input, pending, budget)` until it says `.Done` with what `exec` would have said;
`.Later` means that the budget ran out, and is no error. So a tick can give a match its few milliseconds and take it up
again in the next. The text has to stay the same. Only `exec` can be done this way: `all`, `replace`, `split` and
`search` still end in `TooManySteps`. How many turns a script gets is the engine's to say, and `TooDeep` stays an error.
Passing over 16 places where no match can begin costs one step.

## JSON
`json_read(text)` is `JSON.parse` without a reviver: one `JsonNode` per value in the order of the text, a container
before what it holds, with `key` and `end` (where the next one outside it begins). A name can be there twice: the engine
sets them in order, which keeps JavaScript's place and value. So does a name that is a number, which JavaScript moves
to the front: that is the engine's object to do.

`JsonWriter` writes as `JSON.stringify` does: `begin_object`, `key`, a value, `end`. Which values are left out,
`toJSON`, a replacer and cycles are the engine's. Both ways 512 levels are the limit (`TooDeep`, a script's
`RangeError`); `.Syntax { at }` is a `SyntaxError`.

## Dates

A moment is milliseconds since 1970 in UTC; `Date.now()` and the time zone come from the host. `date_parse` reads the
one format the language prescribes and says NaN to the others that browsers guess at (`"Dec 24 2026"`). With
`local` set, the text had a time and no zone: take the host's offset off.

## Left out

No script of ours uses these: `localeCompare`, `toLocale*`, `normalize`, `toPrecision`, `toExponential`,
`toLocaleString`, the local-time methods of `Date` and its `toString`, `split` without a separator (the engine answers `[t]`).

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
| read 118 KB of JSON (9,001 values) / and write it again | 1.3 / 2.7 ms |
| 100,000 `toISOString` | 28 ms |

## Tests

```
node dev/game.mjs room <blood> --db <own> test packages/pm_text
node marrow/golden/RegexGolden.mjs 300000    # 450,000 cases to golden/local/; then test --release --timeout 600, and deletenode dev/game.mjs room <blood> --db <own> test --release packages/pm_text -k speed --show-output
```
