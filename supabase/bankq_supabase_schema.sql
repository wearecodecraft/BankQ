-- BankQ starter database schema for Supabase
-- Run this in Supabase Dashboard > SQL Editor.
-- This creates foundational tables only; it does not connect existing UI actions.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  created_at timestamptz not null default now()
);

create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  bank_name text not null,
  branch_name text not null,
  address text,
  city text,
  state text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  checked_in_at timestamptz not null default now(),
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'verified', 'rejected'))
);

create table if not exists public.queue_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  crowd_level text not null
    check (crowd_level in ('low', 'moderate', 'high', 'very_high')),
  people_ahead text,
  service_speed text,
  queue_moving text,
  comment text,
  created_at timestamptz not null default now()
);

create table if not exists public.reward_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  points integer not null,
  reason text not null,
  checkin_id uuid references public.checkins(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.branches enable row level security;
alter table public.checkins enable row level security;
alter table public.queue_reports enable row level security;
alter table public.reward_transactions enable row level security;

-- Public branch directory; only active branches are visible.
drop policy if exists "Active branches are viewable" on public.branches;
create policy "Active branches are viewable"
on public.branches for select
using (is_active = true);

-- Each user can read/update their own profile.
drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile"
on public.profiles for select to authenticated
using (auth.uid() = id);

drop policy if exists "Users insert own profile" on public.profiles;
create policy "Users insert own profile"
on public.profiles for insert to authenticated
with check (auth.uid() = id);

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile"
on public.profiles for update to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

-- Users can read their own check-ins; inserts begin as pending.
drop policy if exists "Users read own checkins" on public.checkins;
create policy "Users read own checkins"
on public.checkins for select to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users create own pending checkins" on public.checkins;
create policy "Users create own pending checkins"
on public.checkins for insert to authenticated
with check (auth.uid() = user_id and verification_status = 'pending');

-- Users can submit and read their own queue reports.
drop policy if exists "Users read own queue reports" on public.queue_reports;
create policy "Users read own queue reports"
on public.queue_reports for select to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users submit own queue reports" on public.queue_reports;
create policy "Users submit own queue reports"
on public.queue_reports for insert to authenticated
with check (auth.uid() = user_id);

-- Reward history is private to each user.
drop policy if exists "Users read own reward transactions" on public.reward_transactions;
create policy "Users read own reward transactions"
on public.reward_transactions for select to authenticated
using (auth.uid() = user_id);

-- No browser policy allows users to mint/modify reward points or approve check-ins.
-- Those actions should be performed by trusted server-side code after verification.


-- Recent queue reports can be read by authenticated users to display branch conditions.
-- This exposes only the report fields defined in the table; avoid storing sensitive content in comments.
drop policy if exists "Signed in users read recent queue reports" on public.queue_reports;
create policy "Signed in users read recent queue reports"
on public.queue_reports for select to authenticated
using (created_at >= now() - interval '60 minutes');

-- Optional: customers may see only their own profile fields; branch directory is read-only.
-- Add branches through the Supabase dashboard or trusted admin workflow, not the customer app.
