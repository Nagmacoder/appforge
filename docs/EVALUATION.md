# Evaluation

## With a real model

One app has been built through the interface, with Google Gemini's free tier on Windows. The other four evaluation prompts have not been run. `pnpm evaluate` runs all five and replaces this file.

| Case           | First build       | Follow-up change                                  | Enterprise upgrade                                                                    | Problems met                                                          |
| -------------- | ----------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Leave requests | Passed its checks | Emergency contact number added, passed its checks | First try: 7 passed, 1 failed, 3 not run. After a fix: 8 passed, 0 failed, 3 not run. | Error 503 from the overloaded service, then a fault in the lint check |

## What was tested without a model

These tests use hand-written specs. They show that the tool works, not that a model writes good specs.

| Spec                         | What it tries                                                   | Prototype checks | Enterprise checks |
| ---------------------------- | --------------------------------------------------------------- | ---------------- | ----------------- |
| Leave requests, with balance | Approval, own records, a rule across two records                | Passed           | Passed            |
| Inventory                    | Stock that changes with a step, two rules, undo                 | Passed           | Passed            |
| Project tracker              | Four linked record types, tasks inside tasks                    | Passed           | Passed            |
| Awkward names                | SQL keywords as ids, quotes and HTML in names, every field type | Passed           | Passed            |

Docker Compose and Helm were not run for any of them.
