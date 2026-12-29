# Evaluation

**Not run yet.** It needs a real model, and no API key was available when the tool was built. `pnpm evaluate` runs the five prompts and replaces this file with the results.

## What was tested without a model

These tests use hand-written specs. They show that the tool works, not that a model writes good specs.

| Spec | What it tries | Prototype checks | Enterprise checks |
|---|---|---|---|
| Leave requests, with balance | Approval, own records, a rule across two records | Passed | Passed |
| Inventory | Stock that changes with a step, two rules, undo | Passed | Passed |
| Project tracker | Four linked record types, tasks inside tasks | Passed | Passed |
| Awkward names | SQL keywords as ids, quotes and HTML in names, every field type | Passed | Passed |

Docker Compose and Helm were not run for any of them.
