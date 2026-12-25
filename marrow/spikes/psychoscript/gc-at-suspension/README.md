# Does a collection at a suspension lose anything?

Before offering the collection in `rt_suspend` upstream, run this again. `node make.js` writes 41 programs and what
Node says for each. `gctest` (`main.blood`, built in a copy of their `blood/` folder) runs each file twice, the second
time saving and restoring the run at every suspension. For the test, replace `vm_gc_if_needed(mut rt.active_vm)` in
`rt_suspend` with `vm_gc_force(mut rt.active_vm)`.

On their `dev` 336a8a5 one program is unsupported (`#x`) and four lose values: an async generator nobody holds (one
and two `next()` waiting), a reassigned `arguments` (restore only) and a promise held only by its resolve function.
Their open #498 has the roots for the first three, #460 the one for the last.
