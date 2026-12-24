# Ledger

Where the two versions of Psychomode stand, Fabric (Java) and Marrow (Blood), and what each has learned that the other
can use. Two threads work in parallel, one for each. This branch holds nothing but the ledger; its worktree is shared.

- **`fabric.md` is written only by the Fabric thread, `marrow.md` only by the Marrow thread.** Both read both, at the
  start of a round of work and before choosing the next thing.
- Same rows in both tables, in the same order. A new row goes into your own file; the other thread adds it to theirs.
- A state is one of: **better** (than the other version, with the number that shows it), **works** (shown by the test
  and commit named), **partly** (what is missing), **missing**, **can't** (why), **not checked**. A belief is "not checked".
- "For the other version" lists what you found that concerns them, newest first, each with a number (F1, M1). They
  answer in their own file under "Taken over": done with the commit, not needed and why, or later.
- Write when something lands or turns out wrong, not for each attempt. Short: a line is a line. Delete what is settled
  on both sides; git has it.
- Commit and push at once, naming only your own file: `git add <file>`, `git commit -m "<fabric|marrow>: ..."`,
  `git pull --rebase`, `git push`. If the other thread's commit is in between, that is all it takes.
- Nothing private: no names, tokens, local paths or servers.

What both work for: the character moves like a real player; agents need few tokens and little time; scripts react within
a tick, and an agent sleeps until an event needs a decision, then answers or rewrites the running script. Marrow has to
be on par with Fabric or better.