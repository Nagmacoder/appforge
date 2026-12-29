import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { coreFiles, copyTemplate, linkModules, metaFile, pagePath, pascal, writeFiles, type AppState } from '@appforge/generator-prototype';
import { toMeta, type AppSpec, type Entity, type Field } from '@appforge/spec';

const q = (s: string) => `"${s}"`, lit = (s: string) => `'${s.replaceAll("'", "''")}'`;
const SQL: Record<Field['type'], string> = { text: 'text', longtext: 'text', email: 'text', url: 'text', enum: 'text', number: 'double precision', integer: 'integer', boolean: 'boolean', date: 'date', datetime: 'timestamptz', ref: 'uuid', user: 'uuid' };

/** PostgreSQL enforces types, links, uniqueness, allowed values and ranges as well as the API. */
export function migrationSql(s: AppSpec): string {
  const out = [`create table "users" ("id" uuid primary key default gen_random_uuid(), "name" text not null, "email" text not null unique, "role" text not null check ("role" in (${s.roles.map(r => lit(r.id)).join(', ')})), "password_hash" text not null, "active" boolean not null default true, "created_at" timestamptz not null default now());`,
    `create table "sessions" ("token_hash" text primary key, "user_id" uuid not null references "users" on delete cascade, "csrf" text not null, "expires_at" timestamptz not null);`, `create index "sessions_user" on "sessions" ("user_id");`,
    `create table "audit_log" ("id" uuid primary key default gen_random_uuid(), "at" timestamptz not null default now(), "actor_id" uuid, "action" text not null, "entity" text not null, "record_id" text, "before" jsonb, "after" jsonb, "request_id" text);`,
    `create index "audit_at" on "audit_log" ("at");`, `create index "audit_record" on "audit_log" ("entity", "record_id");`,
    `create function "audit_is_append_only"() returns trigger language plpgsql as $$ begin raise exception 'The audit log cannot be changed'; end $$;`,
    `create trigger "audit_append_only" before update or delete or truncate on "audit_log" for each statement execute function "audit_is_append_only"();`];
  for (const e of s.entities) {
    const w = s.workflows.find(x => x.entity === e.id);
    const cols = e.fields.map(f => {
      const c = [`${q(f.id)} ${SQL[f.type]}`]; if (f.required || f.type === 'boolean') c.push('not null'); if (f.unique) c.push(`constraint ${q(`${e.id}_${f.id}_unique`)} unique`);
      if (f.type === 'user') c.push('references "users" on delete restrict'); if (f.type === 'enum') c.push(`check (${q(f.id)} in (${f.options!.map(lit).join(', ')}))`);
      if (f.type === 'number' || f.type === 'integer') { if (f.min !== undefined) c.push(`check (${q(f.id)} >= ${f.min})`); if (f.max !== undefined) c.push(`check (${q(f.id)} <= ${f.max})`); }
      return c.join(' ');
    });
    if (w) cols.push(`"status" text not null check ("status" in (${w.states.map(x => lit(x.id)).join(', ')}))`);
    out.push(`create table ${q(e.id)} (\n  "id" uuid primary key default gen_random_uuid(),\n  ${cols.join(',\n  ')},\n  "createdAt" timestamptz not null default now(),\n  "updatedAt" timestamptz not null default now()\n);`);
    for (const f of e.fields) if ((f.type === 'ref' || f.type === 'user') && !f.unique) out.push(`create index ${q(`${e.id}_${f.id}_index`)} on ${q(e.id)} (${q(f.id)});`);
    out.push(`create index ${q(`${e.id}_created_index`)} on ${q(e.id)} ("createdAt" desc, "id");`);
  }
  // Links are added last, so the order of tables does not matter.
  for (const e of s.entities) for (const f of e.fields) if (f.type === 'ref') out.push(`alter table ${q(e.id)} add constraint ${q(`${e.id}_${f.id}_link`)} foreign key (${q(f.id)}) references ${q(f.ref!)} on delete restrict;`);
  return out.join('\n--> statement-breakpoint\n') + '\n';
}

export function drizzleSchema(s: AppSpec): string {
  const col = (f: Field) => { const n = JSON.stringify(f.id); const t = { text: `text(${n})`, longtext: `text(${n})`, email: `text(${n})`, url: `text(${n})`, enum: `text(${n})`, number: `doublePrecision(${n})`, integer: `integer(${n})`, boolean: `boolean(${n})`, date: `date(${n}, { mode: 'string' })`, datetime: `timestamp(${n}, { withTimezone: true })`, ref: `uuid(${n})`, user: `uuid(${n})` }[f.type]; return `  ${f.id}: ${t}${f.required || f.type === 'boolean' ? '.notNull()' : ''}${f.unique ? '.unique()' : ''},`; };
  const table = (e: Entity) => `export const ${e.id}Table = pgTable(${JSON.stringify(e.id)}, {\n  id: uuid('id').primaryKey().defaultRandom(),\n${e.fields.map(col).join('\n')}\n${s.workflows.some(w => w.entity === e.id) ? `  status: text('status').notNull(),\n` : ''}  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),\n  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),\n});`;
  return `// Generated from the confirmed spec. Links, ranges and allowed values are enforced in migrations/.\nimport { boolean, date, doublePrecision, integer, pgTable, text, timestamp, uuid, type AnyPgColumn, type PgTable } from 'drizzle-orm/pg-core';\n\n${s.entities.map(table).join('\n\n')}\n\nexport type RecordTable = PgTable & { id: AnyPgColumn; createdAt: AnyPgColumn } & Record<string, AnyPgColumn>;\nexport const tables = { ${s.entities.map(e => `${e.id}: ${e.id}Table`).join(', ')} } as unknown as Record<string, RecordTable>;\n// Kept so that column helpers a given app does not need are not reported as unused.\nexport const columnTypes = { boolean, date, doublePrecision, integer };\n`;
}

/** Writes the application. No model is involved: every file is a tested template or comes straight from the spec. */
export async function generateEnterprise(dir: string, spec: AppSpec, state: AppState) {
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); await mkdir(dir, { recursive: true });
  await copyTemplate('enterprise/root', dir); await copyTemplate('enterprise/api', join(dir, 'api')); await copyTemplate('enterprise/e2e', join(dir, 'e2e'));
  await copyTemplate('web', join(dir, 'web')); await copyTemplate('enterprise/web', join(dir, 'web'));
  await copyTemplate('shared', join(dir, 'web/src/lib')); await copyTemplate('shared', join(dir, 'api/src'));
  const core = coreFiles(spec, state); const slug = spec.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'app';
  await writeFiles(dir, {
    ...Object.fromEntries(Object.entries(core).map(([p, t]) => [`web/${p}`, t])),
    ...Object.fromEntries(Object.entries(state.pages).map(([s, p]) => [`web/${pagePath(s)}`, p.code])),
    // Fails to compile if the pages' types and the API contract ever disagree.
    'web/src/generated/contract-check.ts': `import type * as Api from './api';\nimport type * as App from './types';\n\ntype Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;\nexport const matches: [${spec.entities.map(e => `Same<Api.${pascal(e.id)}, App.${pascal(e.id)}>`).join(', ')}] = [${spec.entities.map(() => 'true').join(', ')}];\n`,
    'api/src/generated/meta.ts': metaFile(spec).replace('../lib/runtime', '../runtime.js'),
    'api/src/generated/schema.ts': drizzleSchema(spec),
    'api/migrations/0000_start.sql': migrationSql(spec),
    'api/migrations/meta/_journal.json': JSON.stringify({ version: '7', dialect: 'postgresql', entries: [{ idx: 0, version: '7', when: 1767225600000, tag: '0000_start', breakpoints: true }] }, null, 2) + '\n',
    'e2e/meta.json': JSON.stringify(toMeta(spec), null, 2) + '\n',
    'docs/spec.json': JSON.stringify(spec, null, 2) + '\n',
    'README.md': readme(spec, slug),
  });
  const chart = join(dir, 'deploy/helm/Chart.yaml'); await writeFile(chart, (await readFile(chart, 'utf8')).replace('name: app', `name: ${slug}`));
  await linkModules('enterprise/api', join(dir, 'api')); await linkModules('web', join(dir, 'web')); await linkModules('enterprise/e2e', join(dir, 'e2e'));
}

const readme = (s: AppSpec, slug: string) => `# ${s.name}

${s.summary}

Two services and a database: \`web\` (React, served by nginx), \`api\` (Fastify) and PostgreSQL. The API contract is \`api/openapi.json\`.

## Run it on your own server

You need Docker with Compose.

\`\`\`
cp .env.example .env      # fill in POSTGRES_PASSWORD, ADMIN_EMAIL and ADMIN_PASSWORD (12 characters or more)
docker compose up -d --build
\`\`\`

Open http://localhost:8080 and sign in as the administrator. Then add people under **People**, and remove ADMIN_PASSWORD from \`.env\`.

## Run it on Kubernetes

Push both images to your registry, create a Secret with DATABASE_URL, set the image names and address in \`deploy/helm/values.yaml\`, then:

\`\`\`
helm install ${slug} deploy/helm
\`\`\`

## Develop

You need Node 22 or later and a PostgreSQL server.

\`\`\`
cd api && npm ci && DATABASE_URL=postgres://... PUBLIC_URL=http://localhost:5173 ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run dev
cd web && npm ci && npm run dev
\`\`\`

Checks: \`npm run lint\`, \`npm run typecheck\`, \`npm test\` and \`npm run contract:check\` in \`api\` (tests need TEST_DATABASE_URL). GitHub Actions runs them all, with security scans.

## Before you go live

These need a person: TLS certificates, backups and a practised restore, single sign-on if you need it, monitoring and alerts, load testing, a penetration test, and your own privacy and retention rules.

## Roles

${s.roles.map(r => `- **${r.name}**: ${r.description}`).join('\n')}

## Not included

${s.outOfScope.map(x => `- ${x}`).join('\n') || '- Nothing noted.'}
`;
