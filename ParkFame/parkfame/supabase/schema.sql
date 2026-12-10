-- ParkFame database schema for Supabase (Postgres).
-- Run this ONCE in Supabase -> SQL Editor -> New query -> paste -> Run.

create table if not exists lots (
  id          text primary key default gen_random_uuid()::text,
  name        text not null,
  address     text not null default '',
  capacity    integer not null,
  active      boolean not null default true,
  rates       jsonb not null,
  day_start   timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz
);

-- uid = the Firebase Auth user id (sign-in still uses Firebase Auth)
create table if not exists users (
  uid         text primary key,
  name        text not null,
  email       text not null,
  role        text not null check (role in ('admin','attendant')),
  lot_id      text,
  lot_ids     text[],            -- admins only: NULL = main admin, array = lot admin
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists users_role_idx on users (role);
create index if not exists users_lot_idx  on users (lot_id);

create table if not exists sessions (
  id              text primary key,
  lot_id          text not null,
  lot_name        text,
  plate           text not null,
  size            text not null,
  parking_type    text not null default 'standard',
  status          text not null default 'parked',
  monthly         boolean not null default false,
  paid_amount     integer,                       -- NULL on very old records (see sessionDto)
  payments        jsonb not null default '[]'::jsonb,
  unpaid          boolean not null default false,
  day_start       timestamptz,
  plate_source    text,
  detected_plate  text,
  owner_name      text,
  owner_phone     text,
  entry_at        timestamptz not null,
  backdated       boolean not null default false,
  synced_late     boolean not null default false,
  recorded_at     timestamptz,
  exit_at         timestamptz,
  amount          integer,
  minutes         integer,
  blocks          integer,
  payment_method  text,
  rates           jsonb,
  checked_in_by   jsonb,
  checked_out_by  jsonb
);
create index if not exists sessions_lot_status_idx on sessions (lot_id, status);
create index if not exists sessions_status_idx     on sessions (status);
create index if not exists sessions_exit_idx       on sessions (exit_at) where exit_at is not null;
create index if not exists sessions_entry_idx      on sessions (entry_at);
create index if not exists sessions_unpaid_idx     on sessions (lot_id) where status = 'exited' and unpaid;

-- Photos live in their own table so lists/stats never have to read them.
create table if not exists session_photos (
  session_id  text primary key references sessions(id) on delete cascade,
  photo       text not null
);

create table if not exists payments (
  id          text primary key default gen_random_uuid()::text,
  session_id  text,
  plate       text,
  lot_id      text,
  lot_name    text,
  amount      integer not null,
  kind        text,
  at          timestamptz not null,
  entry_at    timestamptz,
  day_start   timestamptz,
  by_user     jsonb
);
create index if not exists payments_at_idx      on payments (at);
create index if not exists payments_session_idx on payments (session_id);

create table if not exists activity (
  id          text primary key default gen_random_uuid()::text,
  type        text not null,
  message     text not null,
  user_id     text,
  user_name   text,
  lot_id      text,
  lot_name    text,
  plate       text,
  session_id  text,
  amount      integer,
  flagged     boolean not null default false,
  at          timestamptz not null default now()
);
create index if not exists activity_at_idx on activity (at desc);

-- id = "<lotId>_<PLATE>"
create table if not exists monthly_plates (
  id          text primary key,
  lot_id      text not null,
  lot_name    text,
  plate       text not null,
  owner_name  text,
  paid_until  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz,
  updated_by  jsonb
);
create index if not exists monthly_lot_idx on monthly_plates (lot_id);

-- SECURITY: Supabase exposes tables through a public REST API. Turning on Row Level Security with NO policies
-- blocks that API completely. The ParkFame server connects with the database password (the "postgres" role),
-- which bypasses RLS, so only your API can read or write data. (Same idea as the old firestore.rules.)
alter table lots            enable row level security;
alter table users           enable row level security;
alter table sessions        enable row level security;
alter table session_photos  enable row level security;
alter table payments        enable row level security;
alter table activity        enable row level security;
alter table monthly_plates  enable row level security;
