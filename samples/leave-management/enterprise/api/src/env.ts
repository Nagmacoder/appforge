import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().default(3000),
  /** The address people open in their browser. Requests from any other origin are refused. */
  PUBLIC_URL: z.url().default('http://localhost:8080'),
  SESSION_HOURS: z.coerce.number().positive().max(720).default(12),
  /** Number of proxies in front of the API, so rate limits see the real address. */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent']).default('info'),
  ADMIN_EMAIL: z.email().optional(),
  ADMIN_PASSWORD: z.string().min(12).optional(),
});
export type Env = z.infer<typeof schema>;
export function readEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const r = schema.safeParse(Object.fromEntries(Object.entries(source).filter(([, v]) => v !== '')));
  if (!r.success) throw new Error(`Bad configuration: ${r.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  return r.data;
}
