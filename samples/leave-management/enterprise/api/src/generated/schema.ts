// Generated from the confirmed spec. Links, ranges and allowed values are enforced in migrations/.
import { boolean, date, doublePrecision, integer, pgTable, text, timestamp, uuid, type AnyPgColumn, type PgTable } from 'drizzle-orm/pg-core';

export const leaveBalanceTable = pgTable("leaveBalance", {
  id: uuid('id').primaryKey().defaultRandom(),
  balanceTitle: text("balanceTitle").notNull(),
  employee: uuid("employee").notNull(),
  category: text("category").notNull(),
  year: integer("year").notNull(),
  allocatedDays: doublePrecision("allocatedDays").notNull(),
  remainingDays: doublePrecision("remainingDays").notNull(),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
});

export const leaveRequestTable = pgTable("leaveRequest", {
  id: uuid('id').primaryKey().defaultRandom(),
  requestTitle: text("requestTitle").notNull(),
  requester: uuid("requester").notNull(),
  leaveBalance: uuid("leaveBalance").notNull(),
  category: text("category").notNull(),
  startDate: date("startDate", { mode: 'string' }).notNull(),
  endDate: date("endDate", { mode: 'string' }).notNull(),
  requestedDays: doublePrecision("requestedDays").notNull(),
  emergencyContactPhone: text("emergencyContactPhone"),
  reason: text("reason"),
  hrNotes: text("hrNotes"),
  status: text('status').notNull(),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
});

export type RecordTable = PgTable & { id: AnyPgColumn; createdAt: AnyPgColumn } & Record<string, AnyPgColumn>;
export const tables = { leaveBalance: leaveBalanceTable, leaveRequest: leaveRequestTable } as unknown as Record<string, RecordTable>;
// Kept so that column helpers a given app does not need are not reported as unused.
export const columnTypes = { boolean, date, doublePrecision, integer };
