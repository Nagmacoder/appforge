# Decisions

Recorded while building. "Changed" marks a departure from the original build prompt.

| # | Decision | Alternatives | Reason | Consequence |
|---|---|---|---|---|
| 1 | The confirmed spec, as checked JSON, is the source of truth for both outputs | Let the model write code straight from the chat | The user can correct it, it can be compared between versions, and both outputs agree | The tool can only build what the spec can express |
| 2 | **Changed.** Every screen starts as a complete standard page produced from the spec. The model rewrites only the few that benefit. | The model writes every page | A build no longer depends on every page being right, and costs less | Apps look alike unless the model customises them |
| 3 | Permissions, workflows and business rules are data, read by one small interpreter shared by prototype and production | The model writes rules as code, once for the browser and once for the server | The two cannot drift apart, and no model-written code runs on a server | Rules beyond the language (totals over many records, overlapping dates) cannot be built. They go under "Not included". |
| 4 | Enterprise generation uses no model at all | Use it for custom rules and adapting pages, as the build prompt suggested | Decision 3 made it unnecessary. The result is repeatable and free. | Pages the model wrote carry over unchanged |
| 5 | Prototypes run only in the browser, in a sandboxed frame on another port, with network access blocked | A container per prototype; WebContainers | No Docker needed, quick, and generated code never runs in the tool | Prototype data resets on reload |
| 6 | After three failed repairs a new page falls back to the standard one, and the user is told. A failed change leaves the last version in place. | Fail the whole build | The user gets a working app, honestly described | Some custom layouts are lost |
| 7 | **Changed.** One model call plans a change and says what kind it is | A cheap model classifies first | Planning needs the full picture anyway, so a second call only added delay | The cheap model is unused for now |
| 8 | **Changed.** Small changes apply at once. A change that removes data, a role or a screen waits for approval. | Confirm everything | Quick for safe changes, careful with the rest | An unwanted addition has to be undone with Restore |
| 9 | PostgreSQL comes with the tool, through an npm package | Require Docker | Fewer things to install, and still real PostgreSQL for the enterprise tests | Cannot run as root. The package is a beta release. |
| 10 | **Changed.** Enterprise checks run as ordinary processes, not in containers | Containers with limits | The server code comes only from this repository's templates and checked data. Model-written pages are compiled, and run only in a browser. | Relies on decision 3 staying true |
| 11 | A requirement passes only if every check behind it ran and passed | Count a skipped check as passed | A missing scanner must not look like a clean result | Reports show "Not run" on computers without Docker or Helm |
| 12 | npm audit when OSV-Scanner is missing | Mark it as not run | Real evidence on every computer | Two different sources. The report names which was used. |
| 13 | Support any service that uses OpenAI's chat format, asking for JSON rather than tools | A separate connection for each company | One small connection covers OpenAI, Gemini and local models | Answers are checked after they arrive, so weaker models may need more attempts |
