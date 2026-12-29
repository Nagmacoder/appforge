# Leave Desk

Employees request time off. Managers approve or reject requests. An administrator manages people.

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
helm install leave-desk deploy/helm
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

- **Employee**: Requests leave and follows their own requests.
- **Manager**: Reviews requests from other people.
- **Administrator**: Manages people and sees everything.

## Not included

- Email notifications
- Checking for overlapping requests
