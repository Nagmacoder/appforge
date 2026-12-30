# Issues

Recorded while building. Each error is the one that appeared.

## Solved

**1. The planned way of getting structured answers would have failed on every call.** The design forced the model to call a tool. The documentation, read before writing the code, says Claude Opus 5.6 rejects forced tool use with a 400 error. *Fix:* leave the choice to the model, ask for the tool in the prompt, and send a correction if it does not call it. Tested in `packages/llm/test`.

**2. The first follow-up app had no usable example data.** The checks passed, but the notes said "employee has no Leave balance to choose, so the form was not submitted". Example balances were owned by administrators, the only people allowed to create them. *Fix:* owners are now the people who work with their own records. *Lesson:* a passing check that did nothing needs to say so.

**3. One test used up another's data.** "Cancel" never ran, because "Approve" had already moved the only waiting request. *Fix:* data resets before each step.

**4. Rules removed nearly all the example data.** In the inventory app every example withdrawal broke a rule, so all were dropped. *Fix:* values are moved to the edge of what the rule allows, and other links are tried. Tests now require at least six records.

**5. A database restart would have stopped the production API.** The inventory test failed only sometimes, with `error: terminating connection due to administrator command`. An idle connection raised an error that nothing handled. *Fix:* handle it, and test it by cutting every connection. *Lesson:* the failure looked like test noise and was a real fault.

**6. Repair was not told what went wrong.** For a page that crashed, the model received only "Overview did not open". Errors from inside the sandboxed frame did not reach the checker, so quiet errors could have passed too. *Fix:* the prototype records its own errors and the checker reads them.

**7. Opening a project showed "Something went wrong".** The cost query named `cost_usd`, a column in two joined tables. *Fix:* name the table. Found by the first full browser test. Type checks cannot see inside SQL.

**8. The production API did not compile.** `Type 'number' is not assignable to type 'string | boolean | string[] | TrustProxyFunction'`. This version of Fastify does not take a number of proxies. *Fix:* a function that counts them. The readiness check caught it.

**9. The rollback test could pass without testing anything.** It accepted three different error codes. *Fix:* it now requires the exact failure it causes.

**10. PostgreSQL refused to start in the build environment.** `could not access directory ... Permission denied`. It will not run as root, and its substitute account could not open a private folder. *Fix:* a clearer message, and a note in the README.

**11. The wrong browser version.** `Executable doesn't exist at .../chromium_headless_shell-1260`. *Fix:* `APPFORGE_CHROMIUM_PATH`.

**12. Setup failed on the first Windows computer.** `npm error code EALLOWSCRIPTS: --allow-scripts is not allowed in project-scoped installs`. pnpm passes its settings on to npm, and a newer npm refuses that one. *Fix:* setup removes them first. While there, four other Windows risks were corrected from reading the code: the database's text encoding, line endings in exported code, files briefly locked after use, and missing environment settings.

**13. The first real builds met an overloaded service.** Gemini's free tier answered one small request in 174 seconds, then returned `503 ... This model is currently experiencing high demand`. The tool gave up too early and showed the raw error. *Fix:* it moves to other models, waits longer between rounds, says so on screen, and every failed step has a **Try again** button.

**14. The first enterprise upgrade of a real app failed one check.** "Build pipeline" was red, with `Finished in 11ms on 0 files`. The lint tool skips folders that git ignores, and apps are saved in the ignored `data` folder. The automated tests used a folder elsewhere, so they missed it. *Fix:* the tool now checks those files anyway, and the tests run in the same place as real use. The next upgrade passed this check. *Lesson:* test in the real location.

## Open

| Issue | Impact |
|---|---|
| **Only one app has been built with a real model.** It was a leave request app, with one follow-up change and one successful upgrade. | Quality on other kinds of request, and how often the tool succeeds, are unknown. `pnpm evaluate` measures this. |
| Docker images were never built. | The Compose file and Dockerfiles could still fail. The readiness report shows this as not run. |
| The Helm chart was never linted, and the GitHub Actions file never ran. | "Build pipeline: passed" means the file parses and its commands exist and pass locally. |
| The security requirement was not fully checked on the Windows computer. | The report shows it as not run. The scans are also set up in the GitHub Actions file. |
| Upgrading again creates a fresh database schema, not a migration from the last one. | After going live, schema changes need a hand-written migration. |
| Requests under way are not counted against a balance until approved. | Two requests can each fit the balance. The second is refused at approval. |
| The prompts were written for Claude but used with Gemini. Claude and OpenAI models have not been tried for real. | Results with each may be better or worse. |
| Prices are written in the code. | Costs shown will be wrong if prices change. An unknown model shows "Cost unknown". |
| On Windows, AppForge once failed to restart with "The bundled PostgreSQL did not start on port 54329". The likely cause is that the old database was still running. | The leftover database has to be closed by hand before starting again. |
| macOS: not tried. | Something may need adjusting. |
