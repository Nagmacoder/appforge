// Generated from the confirmed spec. Links, ranges and allowed values are enforced in migrations/.
import { boolean, date, doublePrecision, integer, pgTable, text, timestamp, uuid, type AnyPgColumn, type PgTable } from 'drizzle-orm/pg-core';

export const leaveBalanceTable = pgTable("leaveBalance", {
  id: uuid('id').primaryKey().defaultRandom(),
  person: uuid("person").notNull().unique(),
  daysLeft: doublePrecision("daysLeft").notNull(),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
});

export const leaveRequestTable = pgTable("leaveRequest", {
  id: uuid('id').primaryKey().defaultRandom(),
  employee: uuid("employee").notNull(),
  balance: uuid("balance").notNull(),
  leaveType: text("leaveType").notNull(),
  startDate: date("startDate", { mode: 'string' }).notNull(),
  endDate: date("endDate", { mode: 'string' }).notNull(),
  reason: text("reason"),
  status: text('status').notNull(),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
});

export type RecordTable = PgTable & { id: AnyPgColumn; createdAt: AnyPgColumn } & Record<string, AnyPgColumn>;
export const tables = { leaveBalance: leaveBalanceTable, leaveRequest: leaveRequestTable } as unknown as Record<string, RecordTable>;
// Kept so that column helpers a given app does not need are not reported as unused.
export const columnTypes = { boolean, date, doublePrecision, integer };
