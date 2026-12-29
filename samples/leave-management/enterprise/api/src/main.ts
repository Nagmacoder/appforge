import { buildApp } from './app.js';
import { createFirstAdmin } from './auth.js';
import { connect, runMigrations } from './db.js';
import { readEnv } from './env.js';

const env = readEnv(); const { db, pool } = connect(env.DATABASE_URL);
await runMigrations(db); await createFirstAdmin(db, env);
const app = await buildApp({ db, env });
await app.listen({ host: env.HOST, port: env.PORT });
for (const s of ['SIGTERM', 'SIGINT'] as const) process.once(s, () => { void app.close().then(() => pool.end()).then(() => process.exit(0)); });
