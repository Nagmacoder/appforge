import type { Tx } from './db.js';
import { auditLog } from './platform.js';

/** Takes a transaction, so a change and its audit record succeed or fail together. */
export const audit = (tx: Tx, e: { actorId: string | null; action: string; entity: string; recordId?: string; before?: unknown; after?: unknown; requestId: string }) =>
  tx.insert(auditLog).values({ ...e, before: e.before ?? null, after: e.after ?? null });
