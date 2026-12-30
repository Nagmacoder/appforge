# Leave Management & Absence Tracker

An internal web application for employees to submit leave requests and for central HR/Operations to review, approve, and track annual leave allowances with automatic balance deductions and a shared absence calendar.

Two services and a database: `web` (React, served by nginx), `api` (Fastify) and PostgreSQL. The API contract is `api/openapi.json`.

## Run it on your own server

You need Docker with Compose.

```
cp .env.example .env      # fill in POSTGRES_PASSWORD, ADMIN_EMAIL and ADMIN_PASSWORD (12 characters or more)
docker compose up -d --build
```

Open http://localhost:8080 and sign in as the administrator. Then add people under **People**, and remove ADMIN_PASSWORD from `.env`.

## Run it on Kubernetes

Push both images to your registry, create a Secret with DATABASE_URL, set the image names and address in `deploy/helm/values.yaml`, then:

```
helm install leave-management-absence-tracker deploy/helm
```

## Develop

You need Node 22 or later and a PostgreSQL server.

```
cd api && npm ci && DATABASE_URL=postgres://... PUBLIC_URL=http://localhost:5173 ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run dev
cd web && npm ci && npm run dev
```

Checks: `npm run lint`, `npm run typecheck`, `npm test` and `npm run contract:check` in `api` (tests need TEST_DATABASE_URL). GitHub Actions runs them all, with security scans.

## Before you go live

These need a person: TLS certificates, backups and a practised restore, single sign-on if you need it, monitoring and alerts, load testing, a penetration test, and your own privacy and retention rules.

## Roles

- **HR Operations**: Central HR and operations team members who manage leave balances, configure allowances, and approve or reject leave requests.
- **Employee**: Standard staff member who submits leave requests, tracks personal balances, and views the team absence calendar.

## Not included

- Automatic regional public holiday calendars and weekend skipping calculations.
- Automated periodic accrual background jobs (e.g., bi-weekly fractional day accrual).
- iCalendar (.ics) export or sync with external calendars (e.g., Google Calendar, Outlook).
- Email or push notification delivery on status transitions.
- Multi-step sequential departmental manager approval trees.
