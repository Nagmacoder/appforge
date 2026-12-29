// Writes the API contract, and the web client's types from that contract.
// With --check it only compares, and fails if either file is out of date.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { editUserSchema, errorView, inputSchema, loginSchema, newUserSchema, recordSchema, userView } from './contracts.js';
import { meta } from './generated/meta.js';

type Json = Record<string, unknown>;
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const js = (s: z.ZodType, io: 'input' | 'output' = 'output') => { const x = z.toJSONSchema(s, { io }) as Json; delete x.$schema; return x; };
const ref = (n: string) => ({ $ref: `#/components/schemas/${n}` }); const body = (n: string) => ({ required: true, content: { 'application/json': { schema: ref(n) } } });
const ok = (schema: Json | null, code = '200') => ({ [code]: schema ? { description: 'Success', content: { 'application/json': { schema } } } : { description: 'Success' }, default: { description: 'Error', content: { 'application/json': { schema: ref('Error') } } } });
const id = { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } };

export function openapi(): Json {
  const signed = z.object({ user: userView, csrf: z.string() });
  const schemas: Json = { Error: js(errorView), User: js(userView), Session: js(signed), Login: js(loginSchema, 'input'), NewUser: js(newUserSchema, 'input'), EditUser: js(editUserSchema, 'input') };
  const paths: Record<string, Json> = {
    '/health': { get: { operationId: 'health', security: [], responses: ok({ type: 'object' }) } }, '/ready': { get: { operationId: 'ready', security: [], responses: ok({ type: 'object' }) } },
    '/api/auth/login': { post: { operationId: 'login', security: [], requestBody: body('Login'), responses: ok(ref('Session')) } },
    '/api/auth/logout': { post: { operationId: 'logout', responses: ok(null, '204') } }, '/api/auth/me': { get: { operationId: 'me', responses: ok(ref('Session')) } },
    '/api/directory': { get: { operationId: 'directory', responses: ok({ type: 'array', items: ref('User') }) } },
    '/api/users': { get: { operationId: 'listUsers', responses: ok({ type: 'array', items: ref('User') }) }, post: { operationId: 'createUser', requestBody: body('NewUser'), responses: ok(ref('User'), '201') } },
    '/api/users/{id}': { patch: { operationId: 'updateUser', parameters: [id], requestBody: body('EditUser'), responses: ok(ref('User')) } },
    '/api/audit': { get: { operationId: 'audit', responses: ok({ type: 'array', items: { type: 'object' } }) } },
  };
  for (const e of meta.entities) {
    const N = cap(e.id); schemas[N] = js(recordSchema(e)); schemas[`${N}Input`] = js(inputSchema(e), 'input');
    paths[`/api/${e.id}`] = {
      get: { operationId: `list${N}`, parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 500 } }, { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0 } }], responses: ok({ type: 'array', items: ref(N) }) },
      post: { operationId: `create${N}`, requestBody: body(`${N}Input`), responses: ok(ref(N), '201') },
    };
    paths[`/api/${e.id}/{id}`] = { get: { operationId: `get${N}`, parameters: [id], responses: ok(ref(N)) }, patch: { operationId: `update${N}`, parameters: [id], requestBody: body(`${N}Input`), responses: ok(ref(N)) }, delete: { operationId: `remove${N}`, parameters: [id], responses: ok(null, '204') } };
    const w = meta.workflows.find(x => x.entity === e.id);
    if (w) paths[`/api/${e.id}/{id}/actions/{step}`] = { post: { operationId: `action${N}`, parameters: [id, { name: 'step', in: 'path', required: true, schema: { type: 'string', enum: w.transitions.map(t => t.id) } }], responses: ok(ref(N)) } };
  }
  return { openapi: '3.1.0', info: { title: `${meta.name} API`, version: '1.0.0', description: 'Changes need the x-csrf-token header, with the value returned by login or me.' }, security: [{ session: [] }], paths, components: { securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: 'session' } }, schemas } };
}

/** Builds the typed client from the contract alone, never from the API's own code. */
export function clientFile(doc: Json): string {
  const type = (s: Json): string => {
    if (s.$ref) return String(s.$ref).split('/').pop()!; if (s.anyOf) return (s.anyOf as Json[]).map(type).join(' | '); if (s.enum) return (s.enum as string[]).map(x => JSON.stringify(x)).join(' | ');
    if (s.type === 'array') return `(${type(s.items as Json)})[]`;
    if (s.type === 'object') { const p = s.properties as Record<string, Json> | undefined; if (!p) return `Record<string, ${s.additionalProperties && typeof s.additionalProperties === 'object' ? type(s.additionalProperties as Json) : 'unknown'}>`; const need = new Set(s.required as string[] ?? []); return `{ ${Object.entries(p).map(([k, v]) => `${k}${need.has(k) ? '' : '?'}: ${type(v)}`).join('; ')} }`; }
    return ({ number: 'number', integer: 'number', boolean: 'boolean', null: 'null', string: 'string' } as Record<string, string>)[String(s.type)] ?? 'unknown';
  };
  const schemas = (doc.components as { schemas: Record<string, Json> }).schemas;
  const ops = Object.entries(doc.paths as Record<string, Record<string, Json>>).flatMap(([path, ms]) => Object.entries(ms).map(([m, o]) => `  ${String(o.operationId)}: { method: '${m.toUpperCase()}', path: '${path}' },`));
  return `// Generated from api/openapi.json. Run "npm run contract" in api to update it.\n${Object.entries(schemas).map(([n, s]) => `export type ${n === 'Error' ? 'ApiError' : n} = ${type(s)};`).join('\n')}\n\nexport const operations = {\n${ops.join('\n')}\n} as const;\nexport type Operation = keyof typeof operations;\n`;
}

const doc = openapi();
const targets: [URL, string][] = [[new URL('../openapi.json', import.meta.url), JSON.stringify(doc, null, 2) + '\n'], [new URL('../../web/src/generated/api.ts', import.meta.url), clientFile(doc)]];
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const [to, text] of targets) {
    const p = fileURLToPath(to);
    if (process.argv.includes('--check')) { if (!existsSync(p) || readFileSync(p, 'utf8') !== text) { console.error(`${p} is out of date. Run "npm run contract".`); process.exitCode = 1; } }
    else { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); }
  }
  if (!process.exitCode) console.log(process.argv.includes('--check') ? 'Contract and client match' : 'Contract written');
}
