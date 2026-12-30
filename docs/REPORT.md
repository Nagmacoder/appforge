# AppForge: how it was built

## Status

All three stages work with a real AI model, on an ordinary Windows computer, using the free tier of Google Gemini.

| Stage         | Result with a real model                                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Understand | From one sentence about leave requests, the tool asked questions and wrote a spec with visible assumptions, for example that HR sets each person's leave balance.         |
| 2. Prototype  | Version 1 passed its automatic checks, with a purpose-built HR dashboard. One follow-up change, an emergency contact phone number, produced version 2, which also passed. |
| 3. Enterprise | A separate application was generated from version 2. 8 of 11 requirements passed, none failed and 3 could not be checked on this computer.                                |

**Not proven:** only one app has been built with a real model, so quality on other kinds of request is unknown. Security scans, Docker and Kubernetes were not fully checked. Details are in [ISSUES.md](ISSUES.md).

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

| Choice                            | Why                                                                                                                                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google Gemini 3.8 Flash           | It has a free tier, and no budget was set for this task. Two other Gemini models take over when it is busy. The tool also supports Claude and OpenAI models, chosen in one settings file. Only Gemini has been used for a real build. |
| TypeScript everywhere             | One language and one rules interpreter across tool, prototype and production app                                                                                                                                                      |
| React, Vite, Tailwind             | Fast builds, and widely known, so generated code is easy to take over                                                                                                                                                                 |
| Fastify, Zod, Drizzle, PostgreSQL | Checked inputs, typed queries, and a database most organisations accept                                                                                                                                                               |
| Playwright                        | Finds failures that only show when a page opens                                                                                                                                                                                       |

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

All thirteen are in [DECISIONS.md](DECISIONS.md). Three shaped the rest:

- **Start from working pages, not blank files.** Letting the model write everything gives more variety, but one bad page breaks the build. Starting from a complete app makes the model's work an improvement rather than a dependency.
- **Rules as data, not code.** This is what makes the enterprise step credible: the behaviour agreed in the prototype is the behaviour the server enforces. The cost is a limited set of rules.
- **Only count checks that ran.** The report would look better if skipped checks passed. It would also be wrong.

### Trade-offs

| Between                    | Chosen                       | Cost                                                                                           |
| -------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------- |
| Speed and quality          | Five checks on every version | Extra time on every build                                                                      |
| Cost and capability        | A free model                 | Slow at busy times, a daily limit, and prompts that were written for Claude rather than Gemini |
| Flexibility and guardrails | Guardrails                   | Only record-keeping business apps                                                              |

### Left out

File uploads, email, payments, outside connections, live updates, single sign-on, many-company hosting, and mobile apps. Each needs its own security work, and the brief values depth over breadth.

### With more time

1. Run all five evaluation prompts, and tune the prompts for Gemini from the results.
2. Create migrations between enterprise versions.
3. Add rules over many records, such as totals and overlaps.
4. Add file uploads and email.

## Issues encountered

Fourteen solved problems are in [ISSUES.md](ISSUES.md), with the real errors. The most instructive:

- **A test that failed only sometimes was a real fault.** A database restart would have stopped the production API.
- **The repair loop was blind.** Errors inside the preview never reached the checker, so the model was asked to fix a crash without being told what it was.
- **Passing checks hid empty ones.** Two builds passed while skipping steps. Checks now report what they could not do.
- **The free AI service was overloaded.** One small request took 174 seconds, and later ones returned error 503. The tool gave up too early. It now moves to other models, waits, explains the delay, and offers **Try again**.
- **The first real enterprise upgrade failed a check.** It was red because the lint tool had looked at 0 files. The tests had used a different folder from real use, so they missed it. After the fix, the same check passed.
- **Current documentation prevented a complete failure.** The first design was for Claude Opus 5.6, which rejects the way the tool planned to call it.

### Still open

The table in [ISSUES.md](ISSUES.md) lists each open problem and its impact. The largest is that only one app has been built with a real model.

### Where it fails today

- **Types of app:** games, live collaboration, payments, file handling and outside connections. The tool is told to say so and offer a smaller version. How reliably it does is not measured.
- **Rules:** totals across records, overlapping dates, and approval chains that depend on amounts.
- **Size:** up to 12 record types, 20 screens and 6 roles. Lists load at most 5,000 records in the enterprise app.
- **People:** one role each.

### Lessons

- Test the finished thing in a browser from the first day. The faults that mattered were invisible to type checks.
- Try very different specs early. One example app hides most faults.
- Arrange model access first, because it decides what can be proved.
- Test in the same place and on the same system people will use. Setup and the database each failed once on a real Windows computer, and one check failed because of where apps are saved.
