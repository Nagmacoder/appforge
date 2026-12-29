create table "users" ("id" uuid primary key default gen_random_uuid(), "name" text not null, "email" text not null unique, "role" text not null check ("role" in ('employee', 'manager', 'admin')), "password_hash" text not null, "active" boolean not null default true, "created_at" timestamptz not null default now());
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
  "person" uuid not null constraint "leaveBalance_person_unique" unique references "users" on delete restrict,
  "daysLeft" double precision not null check ("daysLeft" >= 0) check ("daysLeft" <= 365),
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
--> statement-breakpoint
create index "leaveBalance_created_index" on "leaveBalance" ("createdAt" desc, "id");
--> statement-breakpoint
create table "leaveRequest" (
  "id" uuid primary key default gen_random_uuid(),
  "employee" uuid not null references "users" on delete restrict,
  "balance" uuid not null,
  "leaveType" text not null check ("leaveType" in ('Annual', 'Sick', 'Unpaid')),
  "startDate" date not null,
  "endDate" date not null,
  "reason" text,
  "status" text not null check ("status" in ('submitted', 'approved', 'rejected', 'cancelled')),
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
--> statement-breakpoint
create index "leaveRequest_employee_index" on "leaveRequest" ("employee");
--> statement-breakpoint
create index "leaveRequest_balance_index" on "leaveRequest" ("balance");
--> statement-breakpoint
create index "leaveRequest_created_index" on "leaveRequest" ("createdAt" desc, "id");
--> statement-breakpoint
alter table "leaveRequest" add constraint "leaveRequest_balance_link" foreign key ("balance") references "leaveBalance" on delete restrict;
