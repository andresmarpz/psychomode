# A script's memory in their Blood engine, without a heap budget

With `max_heap_bytes` set, their Blood engine walks the whole heap far too often: the keeper job made 2,652 calls in
120 s against all 20,132 in 11 s without one (our fix for the walk at each suspension in, no #457). Their open #457
addresses that. Until it is in, the other way is to set no budget, have the mod ask `heap_bytes()` every few seconds
and stop a script that is too big. That needs `fix/blood-suspend-measure`, without which every suspension measures
anyway.

## What one ask costs

One resume with `heap_bytes()` after it, median of 500, on a scratch build of their engine on a full computer:

| Reachable | Ask |
|---|---|
| 5 MB (50,000 small objects) | 2 ms |
| 50 MB (470,000) | 19 ms |
| 5 MB, after 1,000,000 objects were made and dropped | 8 ms |

The cost follows the number of object slots, dead ones too, not only what is reachable. At 50 MB one ask is a third of
a tick: ask seldom, and less often the larger the last answer was.

## What it leaves open

- **One stretch that allocates without end.** Nothing asks while the script computes; over the C interface the size
  reads 0 during a call. 800,000 kept objects (87 MB) were built in 0.55 s. A limit per stretch bounds the time, and so
  the growth: their `slice_ms` once it counts per stretch (`fix/blood-slice-stretch`, not yet run).
- **Object and string counts.** By reading, `max_objects` and `max_strings` compare counters and walk nothing. Blood
  sets neither by default. They bound the number, not the bytes: a few huge strings or arrays pass. Not run.
- **The number is what is reachable.** The process holds more: dead objects until a collection, and the tables never
  shrink. A heap of 51 MB reachable had a peak working set of 50 MB in one run, the loop with 200 dropped objects a
  round 188 MB (with collection at suspensions) or 494 MB (without) at 44 KB reachable.
- **Between two asks** a script can pass the size we would stop it at, by what it allocates in that time.
