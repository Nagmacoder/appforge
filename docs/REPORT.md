# AppForge: how it was built

## Status

Stages 1, 2 and 3 work end to end in automated browser tests that use hand-written model answers. **No real model has been run yet**, because the build environment had no API key. The quality of questions, specs and custom pages is therefore unmeasured. Docker images and the Helm chart are also untested. Details are in [ISSUES.md](ISSUES.md).

## Strategy

### Approach

```
prompt > questions > spec > user confirms > prototype > follow-up changes
                      |
                      +----------------------> enterprise application
```

1. **Prompt to spec.** The model lists what is unclear and asks up to five questions. It then writes a spec: roles, data, permissions, workflows, rules, screens, features and assumptions. Code checks the spec for contradictions, such as a step nobody can use, and sends problems back to the model. The server refuses to build an unconfirmed spec.
2. **Spec to code.** Types, example data and a working page for every screen are produced directly from the spec. The model then rewrites up to four pages where a purpose-built layout helps.
3. **Run and preview.** Five checks run in order: import rules, types, build, every screen as every role in a browser, then real actions. Failures go back to the model up to three times. The result is shown in a sandboxed frame with no network access.
4. **Enterprise.** Tested templates and the same spec produce a separate web app, API and database, which is then tested as a running system.

### Technology

| Choice                            | Why                                                                                     |
| --------------------------------- | --------------------------------------------------------------------------------------- |
| Claude Opus 5.6                   | Specs and code depend on reasoning across the whole app. One setting changes the model. |
| TypeScript everywhere             | One language and one rules interpreter across tool, prototype and production app        |
| React, Vite, Tailwind             | Fast builds, and widely known, so generated code is easy to take over                   |
| Fastify, Zod, Drizzle, PostgreSQL | Checked inputs, typed queries, and a database most organisations accept                 |
| Playwright                        | Finds failures that only show when a page opens                                         |

### How the two paths differ

|             | Prototype           | Enterprise                                           |
| ----------- | ------------------- | ---------------------------------------------------- |
| Purpose     | Agree what to build | Run it for real                                      |
| Data        | In memory           | PostgreSQL with migrations and constraints           |
| Sign-in     | Simulated           | Passwords, sessions, CSRF protection, sign-in limits |
| Permissions | In the browser      | On the server, for every request                     |
| Model used  | Yes                 | No                                                   |

**Shared:** the spec, the pages, the interface components, and the interpreter for permissions, workflows and rules.

**The upgrade adds:** real authentication, server-side roles, the database, an OpenAPI contract with a generated client, API and browser tests, a GitHub Actions pipeline, security scans, structured logs, an append-only audit trail, Docker and Kubernetes files, and an exportable repository.

### Built and reused

Built for this project: the spec and its checks, the rules interpreter, both generators, the check and repair loop, the readiness report, the interface and all templates. Reused: the libraries above, embedded-postgres, Gitleaks, Semgrep, OSV-Scanner and npm audit.

## Thought process

### Main decisions

All twelve are in [DECISIONS.md](DECISIONS.md). Three shaped the rest:

- **Start from working pages, not blank files.** Letting the model write everything gives more variety, but one bad page breaks the build. Starting from a complete app makes the model's work an improvement rather than a dependency.
- **Rules as data, not code.** This is what makes the enterprise step credible: the behaviour agreed in the prototype is the behaviour the server enforces. The cost is a limited set of rules.
- **Only count checks that ran.** The report would look better if skipped checks passed. It would also be wrong.

### Trade-offs

| Between                    | Chosen                             | Cost                                          |
| -------------------------- | ---------------------------------- | --------------------------------------------- |
| Speed and quality          | Five checks on every version       | A few seconds per build with these small apps |
| Cost and capability        | The strongest model, for few calls | Dearer calls, though a limit applies          |
| Flexibility and guardrails | Guardrails                         | Only record-keeping business apps             |

### Left out

File uploads, email, payments, outside connections, live updates, single sign-on, many-company hosting, and mobile apps. Each needs its own security work, and the brief values depth over breadth.

### With more time

1. Measure with a real model, and tune the prompts from the results.
2. Create migrations between enterprise versions.
3. Add rules over many records, such as totals and overlaps.
4. Add file uploads and email.

[AUTHOR TO COMPLETE: your own reasoning, and anything you would weigh differently.]

## Issues encountered

Twelve solved problems are in [ISSUES.md](ISSUES.md), with the real errors. The most instructive:

- **A test that failed only sometimes was a real fault.** A database restart would have stopped the production API.
- **The repair loop was blind.** Errors inside the preview never reached the checker, so the model was asked to fix a crash without being told what it was.
- **Passing checks hid empty ones.** Two builds passed while skipping steps. Checks now report what they could not do.
- **Current documentation prevented a complete failure.** The planned way of calling the model is not accepted by it.

### Still open

The table in [ISSUES.md](ISSUES.md) lists each open problem and its impact. The largest is the missing run with a real model.

### Where it fails today

- **Types of app:** games, live collaboration, payments, file handling and outside connections. The tool is told to say so and offer a smaller version. How reliably it does is not measured.
- **Rules:** totals across records, overlapping dates, and approval chains that depend on amounts.
- **Size:** up to 12 record types, 20 screens and 6 roles. Lists load at most 5,000 records in the enterprise app.
- **People:** one role each.

### Lessons

- Test the finished thing in a browser from the first day. The faults that mattered were invisible to type checks.
- Try very different specs early. One example app hides most faults.
- Arrange model access first, because it decides what can be proved.

[AUTHOR TO COMPLETE: your own lessons.]
