// Zod checks for every input and output, built from the app's definition.
import { z } from 'zod';
import { meta } from './generated/meta.js';
import { AppError, fieldError, type EntityMeta, type FieldMeta } from './runtime.js';

const base = (f: FieldMeta): z.ZodType => {
  switch (f.type) {
    case 'number': case 'integer': {
      let n = f.type === 'integer' ? z.number().int().min(-2147483648).max(2147483647) : z.number().min(-1e13).max(1e13);
      if (f.min !== undefined) n = n.min(f.min); if (f.max !== undefined) n = n.max(f.max); return n;
    }
    case 'boolean': return z.boolean();
    case 'enum': return z.enum(f.options as [string, ...string[]]);
    case 'ref': case 'user': return z.guid();
    case 'date': return z.iso.date();
    case 'datetime': return z.iso.datetime({ offset: true });
    case 'email': return z.email().max(320);
    case 'url': return z.url({ protocol: /^https?$/ }).max(2000);
    case 'longtext': return z.string().max(10_000);
    default: return z.string().max(500);
  }
};
export const recordSchema = (e: EntityMeta) => {
  const w = meta.workflows.find(x => x.entity === e.id);
  return z.object({
    id: z.guid(), ...Object.fromEntries(e.fields.map(f => [f.id, f.required || f.type === 'boolean' ? base(f) : base(f).nullable()])),
    ...(w && { status: z.enum(w.states.map(s => s.id) as [string, ...string[]]) }), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
  });
};
/** Unknown properties are refused, not ignored. */
export const inputSchema = (e: EntityMeta) =>
  z.strictObject(Object.fromEntries(e.fields.map(f => [f.id, base(f).nullable().optional()])));

export const loginSchema = z.strictObject({ email: z.email().max(320), password: z.string().min(1).max(200) });
export const roleSchema = z.enum(meta.roles.map(r => r.id) as [string, ...string[]]);
export const newUserSchema = z.strictObject({ name: z.string().trim().min(1).max(120), email: z.email().max(320), role: roleSchema, password: z.string().min(12).max(200) });
export const editUserSchema = z.strictObject({ name: z.string().trim().min(1).max(120).optional(), role: roleSchema.optional(), active: z.boolean().optional(), password: z.string().min(12).max(200).optional() });
export const idSchema = z.guid();
export const pageSchema = z.object({ limit: z.coerce.number().int().min(1).max(500).default(500), offset: z.coerce.number().int().min(0).default(0) });
export const userView = z.object({ id: z.guid(), name: z.string(), email: z.string(), role: roleSchema });
export const errorView = z.object({ error: z.object({ code: z.string(), message: z.string(), fields: z.record(z.string(), z.string()).optional(), requestId: z.string() }) });

export function parse<T>(schema: z.ZodType<T>, v: unknown, e?: EntityMeta): T {
  const r = schema.safeParse(v); if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) {
    const k = String(i.path[0] ?? (i.code === 'unrecognized_keys' ? i.keys[0] : 'body')); const f = e?.fields.find(x => x.id === k);
    fields[k] ??= (f && fieldError(f, (v as Record<string, unknown>)?.[k])) || i.message;
  }
  throw new AppError('invalid', 'Check the highlighted fields', 400, fields);
}
