# AppForge

Describe an app in plain language. AppForge asks what it needs to know, shows you a spec to correct and confirm, builds a working prototype with a live preview, and can turn it into a separate production application.

It is for one person on their own computer. It has no sign-in, so do not put it on a server or a shared network.

## Before you start

- Node 22 or later, and git
- pnpm 10: `npm install -g pnpm@10`
- A model API key: Anthropic, or see [Other models](#other-models)

PostgreSQL is included. Use an ordinary account: not root, and on Windows not a PowerShell window opened as administrator.

## Set up and run

```
pnpm run setup
```

This installs everything and creates `.env`. Put your key in it as `ANTHROPIC_API_KEY`, then:

```
pnpm smoke:model     # one small call, to check the key
pnpm start
```

Open http://localhost:4000. For a tour, follow [docs/DEMO.md](docs/DEMO.md).

To look around without a key, set `APPFORGE_PROVIDER=scripted` in `.env`. The tool then replays hand-written answers about a leave request app, whatever you type. Never present that as real output.

## Settings (`.env`)

| Name | Default | Meaning |
|---|---|---|
| `ANTHROPIC_API_KEY` | | Your key |
| `APPFORGE_STRONG_MODEL` | `claude-opus-5-6` | Writes specs and code |
| `APPFORGE_FAST_MODEL` | `claude-haiku-5-5` | Reserved for cheap steps. Nothing uses it yet. |
| `APPFORGE_MAX_JOB_COST_USD` | 5 | No new model call starts once a step has spent this much |
| `DATABASE_URL` | | Your own PostgreSQL instead of the included one. The account must be able to create databases. |
| `APPFORGE_PORT`, `APPFORGE_PREVIEW_PORT`, `APPFORGE_PG_PORT` | 4000, 4100, 54329 | Ports |
| `APPFORGE_DATA_DIR` | `data` | Where projects and the database live |
| `APPFORGE_CHROMIUM_PATH` | | An installed Chromium, if the download is blocked |

## Other models

Set these in `.env`. The prompts were written for Claude and have not been tuned for other models. Weaker models may need more repairs or fail.

**Google Gemini**, which has a free tier with low daily limits. Free-tier content may be used by Google to improve its products, so do not enter confidential information.

```
APPFORGE_PROVIDER=openai
OPENAI_API_KEY=your-gemini-key
OPENAI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
APPFORGE_STRONG_MODEL=gemini-3.8-flash
APPFORGE_FAST_MODEL=gemini-3.8-flash
APPFORGE_REQUESTS_PER_MINUTE=5
```

**OpenAI**, paid: set `APPFORGE_PROVIDER=openai`, `OPENAI_API_KEY`, and both model names. Leave `OPENAI_BASE_URL` empty.

The cost limit needs to know the price. For models other than the two defaults, set `APPFORGE_PRICE_INPUT` and `APPFORGE_PRICE_OUTPUT` (US dollars per million tokens). Without them, each step stops after 40 model calls instead.

## Optional extras

The readiness report marks a check "Not run" when its program is missing. Install any of these to fill it in: Docker, Gitleaks, Semgrep, OSV-Scanner, Helm.

## Commands

| Command | What it does |
|---|---|
| `pnpm start` | Build the interface and run |
| `pnpm dev` | Run with live reload |
| `pnpm test` | Fast tests |
| `pnpm test:e2e` | The whole journey in a browser, plus three more generated apps. About 2 minutes. |
| `pnpm typecheck` | Type check |
| `pnpm evaluate` | Run the five evaluation prompts with a real model. Costs money. |
| `pnpm sample` | Regenerate `samples/` |

Stop the tool before running `evaluate` or `sample`: they use the same database.

## If something goes wrong

- **"Port is in use" or PostgreSQL does not start:** change the port in `.env`. After a crash, check that no old `postgres` process is running.
- **Browser checks fail at launch:** run `pnpm exec playwright install --with-deps chromium`.
- **"No model API key yet":** check `.env`, then restart.
- **Start again from nothing:** stop the tool and delete the `data` folder. This deletes all your projects.

## Where things are

```
apps/web, apps/api               the tool
packages/spec                    the spec: schema, checks, differences
packages/llm                     model connection, retries, cost
packages/generator-prototype     prompts, pages, example data, checks, repair
packages/generator-enterprise    production app, readiness checks, export
templates/                       tested code that generated apps are made from
samples/                         a generated app
docs/                            report, decisions, issues, evaluation, demo
```
