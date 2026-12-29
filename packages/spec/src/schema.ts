import { z } from 'zod';

export const SPEC_VERSION = 1;
const id = z.string().regex(/^[a-z][a-zA-Z0-9]{0,25}$/, "must be a camelCase id of at most 26 characters");
const text = (max: number) => z.string().trim().min(1).max(max);

export const operandSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('value'), value: z.union([z.string().max(200), z.number(), z.boolean(), z.null()]) }),
  z.object({ kind: z.literal('field'), field: id }),
  z.object({ kind: z.literal('related'), ref: id, field: id }),
  z.object({ kind: z.literal('days'), from: id, to: id }),
  z.object({ kind: z.literal('today') }),
]);

export const specSchema = z.object({
  schemaVersion: z.literal(SPEC_VERSION),
  name: text(60),
  summary: text(600),
  roles: z.array(z.object({ id, name: text(40), description: text(200), isAdmin: z.boolean() })).min(1).max(6),
  entities: z.array(z.object({
    id, name: text(40), plural: text(40),
    fields: z.array(z.object({
      id, label: text(60),
      type: z.enum(['text', 'longtext', 'number', 'integer', 'boolean', 'date', 'datetime', 'email', 'url', 'enum', 'ref', 'user']),
      required: z.boolean(), unique: z.boolean(),
      options: z.array(text(60)).max(30).optional(),
      ref: id.optional(),
      min: z.number().optional(), max: z.number().optional(),
    })).min(1).max(25),
    ownerField: id.optional(),
    titleField: id,
  })).min(1).max(12),
  permissions: z.array(z.object({
    role: id, entity: id, action: z.enum(['read', 'create', 'update', 'delete']), scope: z.enum(['all', 'own', 'none']),
  })).max(400),
  workflows: z.array(z.object({
    entity: id,
    states: z.array(z.object({ id, label: text(40) })).min(2).max(10),
    initial: id,
    editableIn: z.array(id),
    transitions: z.array(z.object({
      id, label: text(40), from: z.array(id).min(1), to: id, roles: z.array(id).min(1),
      scope: z.enum(['all', 'own', 'notOwn']),
      effects: z.array(z.object({ ref: id, field: id, op: z.enum(['add', 'subtract']), by: operandSchema })).max(5),
    })).min(1).max(20),
  })).max(12),
  rules: z.array(z.object({
    id, entity: id, on: z.array(id).min(1), left: operandSchema,
    op: z.enum(['lt', 'lte', 'gt', 'gte', 'eq', 'neq']), right: operandSchema, message: text(200),
  })).max(30),
  screens: z.array(z.object({
    id, name: text(40), purpose: text(300),
    type: z.enum(['list', 'detail', 'form', 'dashboard', 'custom']),
    entity: id.optional(), roles: z.array(id).min(1),
  })).min(1).max(20),
  features: z.array(z.object({ id, description: text(300), acceptance: z.array(text(300)).min(1).max(8) })).min(1).max(25),
  assumptions: z.array(text(300)).max(25),
  outOfScope: z.array(text(300)).max(25),
});

export type AppSpec = z.infer<typeof specSchema>;
export type Entity = AppSpec['entities'][number];
export type Field = Entity['fields'][number];

export const assessmentSchema = z.object({
  support: z.enum(['full', 'partial', 'none']),
  supportNote: z.string().max(600).describe('If support is not full: what cannot be built and the nearest version that can. Otherwise empty.'),
  understanding: text(400).describe('One or two sentences on what the user wants.'),
  questions: z.array(z.object({
    id, question: text(240), why: text(200).describe('What changes in the app depending on the answer.'),
    options: z.array(text(120)).min(2).max(4),
  })).max(5),
});
export type Assessment = z.infer<typeof assessmentSchema>;
