# How threads work

Several threads, agents or people, work on Psychomode at once. One of them coordinates: it writes the tasks, reads what
comes back and alone writes to `main`. The rules for all work are in [AGENTS.md](../AGENTS.md); this is the way of one
task.

## You have a task

You do **one** task, and then you end. Nobody gives you a second one: what you find beside it goes into your report, not
into your branch. What you know when you end is lost, but for commits and the report.

1. **Begin.** Your worktree and branch are in the task. `git fetch`, then `git status --short`: stop and say so if it
   isn't clean. `git switch -c <branch> origin/main`, unless the task names another commit.
2. **Think first.** Read, and use unit tests and the stand-in game, before you ask for a test game: room is limited, and
   `build` and `up` wait for a place. Run them in the background.
3. **One slice at a time**: a feature, its test, a commit, a push of your own branch. Then the next.
4. **Say which shared files you change** (`act/`, `nav/`, `lib.ts`, `base.ts`, `guard.ts`), so that nobody else edits
   them meanwhile.
5. **Before the report** rebase on `origin/main`, and run at 1x the live tests that touch what you changed. The full
   suite is for the coordinating thread, once for all that lands together.
6. **Report** to the thread that gave the task, when it is done or when you are stuck by the rules in AGENTS.md:
   - branch and commit, pushed, seen with `git ls-remote`;
   - what changes for the player or the next developer;
   - what passed on exactly that commit, and how;
   - what is not verified;
   - which shared files changed;
   - what else you found.
7. **End.** `node dev/game.mjs down`, no commands left in the background, a clean worktree. If someone writes back, it
   is about this task.

Publish nothing: no tag, no release, no CI run by hand.

**A branch that stops before it lands** gets a `docs/handoff/<branch>.md`, on that branch: what is verified and how,
what is not, what is broken, what is next. No paths of a computer in it. Whoever lands the branch moves what still holds
into [STATUS.md](STATUS.md), [ROADMAP.md](ROADMAP.md) or [HOW-IT-WORKS.md](HOW-IT-WORKS.md), and deletes it.

## You give one

A thread knows nothing but its task and the repository, so the task holds all it needs. Check whether each part can be
checked by the thread alone. Two tasks that change the same shared file wait for each other.

```md
# Task: <what is better afterwards, in one line>

Branch `<name>`, cut from <origin/main, or a commit and why>. Read AGENTS.md and docs/THREADS.md first.

## Goal
What the player or developer gets, and why now.

## Known
What was seen, with test, commit and how often. Worlds or logs at hand. Suspects, called so. What was tried and failed.

## Limits
What not to change or add. Shared files that others have now, and what lands meanwhile. Decisions that stay.

## Done when
Checks with a clear yes or no: the test that fails without the change, the live tests at 1x and how often, the numbers
before and after. What to report if the cause isn't found after two measured tries.
```
