# Readiness report: Leave Desk

Checked 2026-12-29T19:58:56.175Z. Each line links to the output that supports it.

| Requirement | Result | What it covers |
|---|---|---|
| Authentication | Passed | Email and password, protected session cookies, CSRF tokens and sign-in limits. |
| Role-based access | Passed | Every role, record type and action tested against the real API. Anything not granted is refused. |
| Production database | Passed | PostgreSQL with committed migrations and constraints, applied to an empty database. |
| Separate services with a contract | Passed | OpenAPI contract, with the web client generated from it. |
| Automated tests | Passed | API tests on real PostgreSQL, and a browser test of the running app. |
| Build pipeline | Passed | GitHub Actions file. It is checked here, and first runs when you push to GitHub. |
| Security checks | Passed | Secrets, dependencies, static analysis and input validation. |
| Logging and error handling | Passed | Structured logs with request ids, one error format, health and readiness checks. |
| Audit trail | Passed | Written in the same transaction as each change, and cannot be edited. |
| Deployable on your own servers | Not run | Non-root Docker images with Compose. |
| Deployable to Kubernetes | Not run | Helm chart for any cloud. |

## Evidence

| Check | Result | Detail | Command |
|---|---|---|---|
| [API contract written](evidence/01-contract-write.log) | Passed | Passed | `npm run contract` |
| [Contract and web client match](evidence/02-contract.log) | Passed | Passed | `npm run contract:check` |
| [Contract check catches a mismatch](evidence/03-drift.log) | Passed | A deliberately changed client was rejected | `npm run contract:check, after altering the client` |
| [API type check](evidence/04-api-types.log) | Passed | Passed | `npm run typecheck (api)` |
| [Web type check](evidence/05-web-types.log) | Passed | Passed | `npm run typecheck (web)` |
| [API lint](evidence/06-lint.log) | Passed | Passed | `npm run lint (api)` |
| [Web lint](evidence/07-lint.log) | Passed | Passed | `npm run lint (web)` |
| [API build](evidence/08-api-build.log) | Passed | Passed | `npm run build (api)` |
| [Web build](evidence/09-web-build.log) | Passed | Passed | `npm run build (web)` |
| [Sign-in and people tests](evidence/10-test-auth.log) | Passed | 12 passed (12) | `npm test -- test/auth.test.ts` |
| [Permission and workflow tests](evidence/11-test-access.log) | Passed | 34 passed (34) | `npm test -- test/access.test.ts` |
| [Database, audit, input and operations tests](evidence/12-test-platform.log) | Passed | 12 passed (12) | `npm test -- test/platform.test.ts` |
| [Browser test of the running app](evidence/13-browser.log) | Passed | 7 steps passed | `npm test (e2e), against the built api and web` |
| [Secret scan (Gitleaks)](evidence/14-secrets.log) | Passed | Passed | `gitleaks dir . --redact --no-banner --max-archive-depth 0` |
| [Dependency scan (npm audit)](evidence/15-deps.log) | Passed | No high-severity problems. OSV-Scanner is not installed here; the pipeline runs it. | `npm audit --audit-level=high (api, web)` |
| [Static analysis (Semgrep)](evidence/16-sast.log) | Passed | Passed | `semgrep scan --config security/semgrep.yml --error --metrics off --disable-version-check --no-git-ignore api/src web/src` |
| [Pipeline file is valid](evidence/17-pipeline.log) | Passed | Parses, and every script it calls exists. The jobs themselves run on GitHub. | `read .github/workflows/ci.yml` |
| [Compose file is valid](evidence/18-compose-config.log) | Passed | Passed | `docker compose config --quiet` |
| [Starts from clean with Docker Compose](evidence/19-compose.log) | Not run | No Docker engine is running here, so the images were not built. |  |
| [Helm chart lints and renders](evidence/20-helm.log) | Not run | Helm is not installed here. |  |

A requirement counts as passed only when every check behind it ran and passed.

## Still needs people

- TLS certificates and a domain name
- Backups, and a practised restore
- Single sign-on, if you need it
- Monitoring and alerts
- Load testing
- A penetration test
- Privacy and data retention rules
- Moving any existing data in
