// Tables every app has. The tables for this app's own records are in generated/schema.ts.
import { boolean, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(), email: text('email').notNull().unique(), role: text('role').notNull(),
  passwordHash: text('password_hash').notNull(), active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  csrf: text('csrf').notNull(), expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
}, t => [index('sessions_user').on(t.userId)]);
export const auditLog = pgTable('audit_log', {
  id: uuid('id').primaryKey().defaultRandom(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  actorId: uuid('actor_id'), action: text('action').notNull(), entity: text('entity').notNull(), recordId: text('record_id'),
  before: jsonb('before'), after: jsonb('after'), requestId: text('request_id'),
}, t => [index('audit_at').on(t.at), index('audit_record').on(t.entity, t.recordId)]);
