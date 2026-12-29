import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fastifyStatic from '@fastify/static';
import { ROOT } from '@appforge/generator-prototype';
import { makeProvider, readConfig } from './config';
import { openDatabase } from './db';
import { buildPreview, buildServer } from './server';
import { Service } from './service';

const c = readConfig(); const dev = process.argv.includes('--dev');
for (const t of ['web', 'enterprise/api', 'enterprise/e2e']) if (!existsSync(join(ROOT, 'templates', t, 'node_modules'))) { console.error('Setup is not finished. Run: pnpm run setup'); process.exit(1); }
const db = await openDatabase({ url: c.databaseUrl, dataDir: c.dataDir, port: c.pgPort });
const service = new Service({ pool: db.pool, adminUrl: db.adminUrl, dataDir: c.dataDir, provider: () => makeProvider(c), maxCostUsd: c.maxCostUsd }); await service.recover();
const ready = c.provider === 'scripted' || !!c.apiKey || /^http:\/\/(localhost|127\.0\.0\.1)/.test(c.baseUrl);
const app = buildServer(service, { port: c.port, previewPort: c.previewPort, info: { provider: c.provider, model: c.strong, ready } });
let vite: { close(): Promise<void> } | undefined;
if (dev) {
  const { createServer } = await import('vite'); const v = await createServer({ root: join(ROOT, 'apps/web'), server: { middlewareMode: true, hmr: { port: c.port + 1 } }, appType: 'spa' }); vite = v;
  app.setNotFoundHandler((req, reply) => { if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'Not found' }); reply.hijack(); v.middlewares(req.raw, reply.raw); });
} else {
  const root = join(ROOT, 'apps/web/dist'); if (!existsSync(root)) { console.error('The interface is not built. Run: pnpm start'); process.exit(1); }
  await app.register(fastifyStatic, { root }); app.setNotFoundHandler((req, reply) => (req.url.startsWith('/api/') ? reply.code(404).send({ error: 'Not found' }) : reply.sendFile('index.html')));
}
const preview = buildPreview(service);
await app.listen({ host: '127.0.0.1', port: c.port }); await new Promise<void>((ok, no) => { preview.once('error', no); preview.listen(c.previewPort, '127.0.0.1', ok); });
console.log(`\nAppForge is running at http://localhost:${c.port}\n${c.provider === 'scripted' ? 'TEST MODE: answers are hand-written, not from a model.' : ready ? `Model: ${c.strong}` : 'No model API key yet. Add it to .env, then restart.'}\nPress Ctrl+C to stop.`);
let stopping = false;
const stop = async () => { if (stopping) return; stopping = true; const force = setTimeout(() => process.exit(1), 15_000); force.unref(); await service.shutdown(); app.server.closeAllConnections(); preview.close(); await app.close(); await vite?.close(); await db.stop(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
