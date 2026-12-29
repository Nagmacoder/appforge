import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { sql } from 'drizzle-orm';
import Fastify, { type FastifyError } from 'fastify';
import { authRoutes } from './auth.js';
import type { Db } from './db.js';
import type { Env } from './env.js';
import { recordRoutes } from './records.js';
import { AppError } from './runtime.js';

export async function buildApp(o: { db: Db; env: Env; logTo?: { write(s: string): void } }) {
  const app = Fastify({
    // Trust only the known number of proxies, counting from the nearest.
    trustProxy: (_address, hop) => hop < o.env.TRUST_PROXY, bodyLimit: 256 * 1024, genReqId: () => randomUUID(),
    logger: { level: o.env.LOG_LEVEL, redact: ['req.headers.cookie', 'req.headers.authorization', 'req.headers["x-csrf-token"]', 'res.headers["set-cookie"]', '*.password'], ...(o.logTo && { stream: o.logTo }) },
  });
  app.addHook('onRequest', async (req, reply) => { reply.header('x-request-id', req.id); reply.header('cache-control', 'no-store'); });
  app.setErrorHandler((e: FastifyError | AppError, req, reply) => {
    const known = e instanceof AppError; const status = known ? e.status : (e as FastifyError).statusCode ?? 500;
    if (status >= 500) req.log.error({ err: e }, 'Request failed');
    const message = known ? e.message : status === 429 ? 'Too many attempts. Wait a few minutes and try again.' : status < 500 ? 'The request was not valid' : 'Something went wrong';
    reply.code(status).send({ error: { code: known ? e.code : status === 429 ? 'too_many' : status < 500 ? 'bad_request' : 'internal', message, ...(known && e.fields && { fields: e.fields }), requestId: req.id } });
  });
  app.setNotFoundHandler((req, reply) => { reply.code(404).send({ error: { code: 'not_found', message: 'Not found', requestId: req.id } }); });
  await app.register(helmet); await app.register(cookie); await app.register(rateLimit, { max: 600, timeWindow: '1 minute' });
  app.get('/health', async () => ({ status: 'ok' }));
  app.get('/ready', async (_req, reply) => { try { await o.db.execute(sql`select 1`); return { status: 'ready' }; } catch { return reply.code(503).send({ status: 'not_ready' }); } });
  await app.register(async api => { await authRoutes(api, o); await recordRoutes(api, o); });
  return app;
}
