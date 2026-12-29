// Enterprise data client. Same interface as the prototype, but every call goes to the API.
import { operations, type ApiError, type Operation, type Session, type User } from '../generated/api';
import type { EntityId } from '../generated/types';
import { dataChanged, type DataClient } from './data';
import { AppError } from './runtime';

let csrf = ''; let onSignedOut = () => {};
export const setCsrf = (t: string) => { csrf = t; };
export const whenSignedOut = (f: () => void) => { onSignedOut = f; };

async function send(op: Operation, o: { params?: Record<string, string>; query?: string; body?: unknown } = {}): Promise<Response> {
  const { method, path } = operations[op];
  const url = path.replace(/\{(\w+)\}/g, (_, k: string) => encodeURIComponent(o.params?.[k] ?? '')) + (o.query ?? '');
  let res: Response;
  try { res = await fetch(url, { method, credentials: 'same-origin', headers: { ...(o.body !== undefined && { 'content-type': 'application/json' }), ...(method !== 'GET' && { 'x-csrf-token': csrf }) }, body: o.body === undefined ? undefined : JSON.stringify(o.body) }); }
  catch { throw new AppError('offline', 'Could not reach the server. Check your connection and try again.', 0); }
  if (res.ok) return res;
  const b = (await res.json().catch(() => null)) as ApiError | null;
  if (res.status === 401 && op !== 'login' && op !== 'me') onSignedOut();
  throw new AppError(b?.error.code ?? 'internal', b?.error.message ?? 'Something went wrong', res.status, b?.error.fields);
}
export const call = async <T>(op: Operation, o?: Parameters<typeof send>[1]): Promise<T> => { const r = await send(op, o); return (r.status === 204 ? undefined : await r.json()) as T; };
export const login = (email: string, password: string) => call<Session>('login', { body: { email, password } });
export const me = () => call<Session>('me');

const op = (verb: string, entity: string) => `${verb}${entity[0]!.toUpperCase()}${entity.slice(1)}` as Operation;
const PAGE = 500, MOST = 5000;
const after = <T>(x: T) => { dataChanged(); return x; };
const http = {
  /** Loads up to 5,000 records. Beyond that, add filtering on the server. */
  async list(e: EntityId) {
    const all: unknown[] = [];
    for (let offset = 0; offset < MOST; offset += PAGE) {
      const r = await send(op('list', e), { query: `?limit=${PAGE}&offset=${offset}` }); const rows = await r.json() as unknown[]; all.push(...rows);
      if (rows.length < PAGE || all.length >= Number(r.headers.get('x-total-count'))) break;
    }
    return all;
  },
  get: (e: EntityId, id: string) => call(op('get', e), { params: { id } }),
  create: (e: EntityId, body: unknown) => call(op('create', e), { body }).then(after),
  update: (e: EntityId, id: string, body: unknown) => call(op('update', e), { params: { id }, body }).then(after),
  remove: (e: EntityId, id: string) => call(op('remove', e), { params: { id } }).then(after),
  action: (e: EntityId, id: string, step: string) => call(op('action', e), { params: { id, step } }).then(after),
  users: () => call<User[]>('directory'),
};
export const client = http as unknown as DataClient;
