create table "users" ("id" uuid primary key default gen_random_uuid(), "name" text not null, "email" text not null unique, "role" text not null check ("role" in ('hrAdmin', 'employee')), "password_hash" text not null, "active" boolean not null default true, "created_at" timestamptz not null default now());
--> statement-breakpoint
create table "sessions" ("token_hash" text primary key, "user_id" uuid not null references "users" on delete cascade, "csrf" text not null, "expires_at" timestamptz not null);
--> statement-breakpoint
create index "sessions_user" on "sessions" ("user_id");
--> statement-breakpoint
create table "audit_log" ("id" uuid primary key default gen_random_uuid(), "at" timestamptz not null default now(), "actor_id" uuid, "action" text not null, "entity" text not null, "record_id" text, "before" jsonb, "after" jsonb, "request_id" text);
--> statement-breakpoint
create index "audit_at" on "audit_log" ("at");
--> statement-breakpoint
create index "audit_record" on "audit_log" ("entity", "record_id");
--> statement-breakpoint
create function "audit_is_append_only"() returns trigger language plpgsql as $$ begin raise exception 'The audit log cannot be changed'; end $$;
--> statement-breakpoint
create trigger "audit_append_only" before update or delete or truncate on "audit_log" for each statement execute function "audit_is_append_only"();
--> statement-breakpoint
create table "leaveBalance" (
  "id" uuid primary key default gen_random_uuid(),
  "balanceTitle" text not null,
  "employee" uuid not null references "users" on delete restrict,
  "category" text not null check ("category" in ('Vacation', 'Sick', 'Personal', 'Unpaid')),
  "year" integer not null check ("year" >= 2020) check ("year" <= 2040),
  "allocatedDays" double precision not null check ("allocatedDays" >= 0),
  "remainingDays" double precision not null check ("remainingDays" >= 0),
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
--> statement-breakpoint
create index "leaveBalance_employee_index" on "leaveBalance" ("employee");
--> statement-breakpoint
create index "leaveBalance_created_index" on "leaveBalance" ("createdAt" desc, "id");
--> statement-breakpoint
create table "leaveRequest" (
  "id" uuid primary key default gen_random_uuid(),
  "requestTitle" text not null,
  "requester" uuid not null references "users" on delete restrict,
  "leaveBalance" uuid not null,
  "category" text not null check ("category" in ('Vacation', 'Sick', 'Personal', 'Unpaid')),
  "startDate" date not null,
  "endDate" date not null,
  "requestedDays" double precision not null check ("requestedDays" >= 0.5),
  "emergencyContactPhone" text,
  "reason" text,
  "hrNotes" text,
  "status" text not null check ("status" in ('submitted', 'approved', 'rejected', 'cancelled')),
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
--> statement-breakpoint
create index "leaveRequest_requester_index" on "leaveRequest" ("requester");
--> statement-breakpoint
create index "leaveRequest_leaveBalance_index" on "leaveRequest" ("leaveBalance");
--> statement-breakpoint
create index "leaveRequest_created_index" on "leaveRequest" ("createdAt" desc, "id");
--> statement-breakpoint
alter table "leaveRequest" add constraint "leaveRequest_leaveBalance_link" foreign key ("leaveBalance") references "leaveBalance" on delete restrict;
