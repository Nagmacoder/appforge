import { createServer } from 'node:http';
import { serveStatic } from '@appforge/generator-prototype';
import Fastify from 'fastify';
import { z } from 'zod';
import { HttpError, type Service } from './service';

const text = (max: number) => z.string().trim().min(1).max(max);
const parse = <T>(s: z.ZodType<T>, v: unknown): T => { const r = s.safeParse(v); if (!r.success) throw new HttpError(400, r.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')); return r.data; };
type Id = { Params: { id: string } };

export function buildServer(service: Service, o: { port: number; previewPort: number; info: { provider: string; model: string; ready: boolean } }) {
  const app = Fastify({ bodyLimit: 1024 * 1024, logger: process.env.APPFORGE_LOG ? true : false });
  const hosts = new Set([`localhost:${o.port}`, `127.0.0.1:${o.port}`]), origins = new Set([...hosts].map(h => `http://${h}`));
  // The tool has no sign-in, so only this computer's own page may use it. This also stops other sites and generated previews.
  app.addHook('onRequest', async req => {
    if (!hosts.has(req.headers.host ?? '')) throw new HttpError(403, 'Open the tool at http://localhost');
    if (req.headers.origin !== undefined && !origins.has(req.headers.origin)) throw new HttpError(403, 'This request came from another site');
    if (req.method !== 'GET' && !/^application\/json/.test(req.headers['content-type'] ?? '')) throw new HttpError(415, 'Send JSON');
  });
  app.addHook('onSend', async (_q, r) => { r.header('x-content-type-options', 'nosniff'); r.header('x-frame-options', 'DENY'); r.header('referrer-policy', 'no-referrer'); });
  app.setErrorHandler((e: Error & { statusCode?: number }, _req, reply) => { const known = e instanceof HttpError; const status = known ? e.status : e.statusCode ?? 500; if (status >= 500 && !known) console.error(e); reply.code(status).send({ error: known || status < 500 ? e.message : 'Something went wrong. See the terminal for details.', details: known ? e.details : undefined }); });

  app.get('/api/info', async () => ({ ...o.info, previewPort: o.previewPort }));
  app.get('/api/projects', () => service.list());
  app.post('/api/projects', async (req, reply) => reply.code(201).send({ id: await service.create(parse(z.object({ prompt: text(8000) }), req.body).prompt) }));
  app.get<Id>('/api/projects/:id', req => service.state(req.params.id));
  app.delete<Id>('/api/projects/:id', async (req, reply) => { await service.remove(req.params.id); return reply.code(204).send(); });
  const act = (path: string, f: (id: string, body: unknown) => Promise<unknown>) => app.post<Id>(`/api/projects/:id/${path}`, async (req, reply) => reply.code(202).send({ result: (await f(req.params.id, req.body)) ?? null }));
  act('answers', (id, b) => service.answer(id, parse(z.object({ answers: z.record(z.string().max(60), z.string().max(1000)) }), b).answers));
  act('retry', id => service.retry(id));
  act('messages', (id, b) => service.message(id, parse(z.object({ text: text(4000) }), b).text));
  act('confirm', (id, b) => service.confirm(id, parse(z.object({ specId: z.guid() }), b).specId));
  act('build', id => service.startBuild(id));
  act('discard', id => service.discard(id));
  act('stop', id => service.stop(id));
  act('restore', (id, b) => service.restore(id, parse(z.object({ version: z.number().int().positive() }), b).version));
  act('enterprise', id => service.upgrade(id));
  act('push', (id, b) => { const x = parse(z.object({ url: text(500), token: text(500) }), b); return service.push(id, x.url, x.token); });
  app.put<Id>('/api/projects/:id/spec', async req => ({ id: await service.saveSpec(req.params.id, (req.body as { spec?: unknown })?.spec) }));
  app.get<{ Params: { id: string; which: string } }>('/api/projects/:id/files/:which', req => service.files(req.params.id, req.params.which));
  app.get<{ Params: { id: string; which: string }; Querystring: { path?: string } }>('/api/projects/:id/file/:which', async (req, reply) => reply.type('text/plain; charset=utf-8').send(await service.file(req.params.id, req.params.which, req.query.path ?? '')));
  app.get<{ Params: { id: string; which: string } }>('/api/projects/:id/download/:which', async (req, reply) => { const z = await service.download(req.params.id, req.params.which); return reply.type('application/zip').header('content-disposition', `attachment; filename="${z.name}"`).send(Buffer.from(z.data)); });
  app.get<Id>('/api/projects/:id/events', async (req, reply) => {
    await service.state(req.params.id); reply.hijack(); const res = reply.raw; res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    const send = () => { res.write('data: changed\n\n'); }; send(); service.events.on(req.params.id, send); const beat = setInterval(() => res.write(': still here\n\n'), 20_000);
    req.raw.on('close', () => { clearInterval(beat); service.events.off(req.params.id, send); });
  });
  return app;
}

/** A separate address, so generated apps never share an origin with the tool. */
export function buildPreview(service: Service) {
  return createServer((req, res) => {
    const m = new URL(req.url ?? '/', 'http://x').pathname.match(/^\/([0-9a-f-]{36})\/(\d{1,6})(\/.*)$/);
    if (!m || req.method !== 'GET') { res.writeHead(404).end('Not found'); return; }
    serveStatic(service.previewDir(m[1]!, Number(m[2])), m[3]!, res);
  });
}
