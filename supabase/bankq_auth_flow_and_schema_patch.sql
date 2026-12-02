-- BankQ: auth flow + current schema compatibility migration
-- Run once in Supabase SQL Editor. Safe to re-run (policies are recreated).

create extension if not exists pgcrypto;

-- Bring the existing profile table in line with the current customer UI.
alter table public.profiles add column if not exists full_name text;
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists reward_points integer not null default 0;
alter table public.profiles add column if not exists created_at timestamptz not null default now();

-- Branch columns expected by the branch finder and dashboard.
alter table public.branches add column if not exists state text;
alter table public.branches add column if not exists is_active boolean not null default true;

-- Ensure customer history/check-in storage exists.
create table if not exists public.checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  checked_in_at timestamptz not null default now(),
  verification_status text not null default 'pending'
);
alter table public.checkins add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.checkins add column if not exists branch_id uuid references public.branches(id) on delete cascade;
alter table public.checkins add column if not exists checked_in_at timestamptz not null default now();
alter table public.checkins add column if not exists verification_status text not null default 'pending';

-- Queue reports used for the recent branch queue summary and feedback form.
create table if not exists public.queue_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  crowd_level text,
  people_ahead text,
  service_speed text,
  queue_moving text,
  comment text,
  created_at timestamptz not null default now()
);
alter table public.queue_reports add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.queue_reports add column if not exists branch_id uuid references public.branches(id) on delete cascade;
alter table public.queue_reports add column if not exists crowd_level text;
alter table public.queue_reports add column if not exists people_ahead text;
alter table public.queue_reports add column if not exists service_speed text;
alter table public.queue_reports add column if not exists queue_moving text;
alter table public.queue_reports add column if not exists comment text;
alter table public.queue_reports add column if not exists created_at timestamptz not null default now();

create table if not exists public.reward_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  points integer not null,
  reason text not null,
  checkin_id uuid references public.checkins(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists bankq_branches_active_idx on public.branches(is_active);
create index if not exists bankq_queue_reports_branch_time_idx on public.queue_reports(branch_id,created_at desc);
create index if not exists bankq_checkins_user_time_idx on public.checkins(user_id,checked_in_at desc);
create index if not exists bankq_rewards_user_time_idx on public.reward_transactions(user_id,created_at desc);

-- Automatically create a profile when Supabase Auth creates a user.
create or replace function public.bankq_handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, reward_points)
  values (new.id, nullif(new.raw_user_meta_data->>'full_name',''), 0)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists bankq_on_auth_user_created on auth.users;
create trigger bankq_on_auth_user_created
after insert on auth.users
for each row execute procedure public.bankq_handle_new_auth_user();

-- Enable RLS on customer data.
alter table public.profiles enable row level security;
alter table public.branches enable row level security;
alter table public.checkins enable row level security;
alter table public.queue_reports enable row level security;
alter table public.reward_transactions enable row level security;

-- Recreate profile policies without duplicate-name errors.
drop policy if exists "Users can view own profile" on public.profiles;
drop policy if exists "Users read own profile" on public.profiles;
drop policy if exists "Users can create own profile" on public.profiles;
drop policy if exists "Users insert own profile" on public.profiles;
drop policy if exists "Users update own profile" on public.profiles;
create policy "BankQ users read own profile" on public.profiles
for select to authenticated using (auth.uid() = id);
create policy "BankQ users insert own profile" on public.profiles
for insert to authenticated with check (auth.uid() = id);
create policy "BankQ users update own profile" on public.profiles
for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Restrict browser profile writes to personal fields; reward_points is server/admin controlled.
revoke insert, update on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant insert (id, full_name, phone) on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

-- Active branches are public read-only to customers.
drop policy if exists "Active branches are viewable" on public.branches;
create policy "Active branches are viewable" on public.branches
for select to anon, authenticated using (is_active = true);

-- Customer-owned check-ins. QR verification is the only path to a verified visit.
drop policy if exists "Users read own checkins" on public.checkins;
drop policy if exists "Users create own pending checkins" on public.checkins;
create policy "BankQ users read own checkins" on public.checkins
for select to authenticated using (auth.uid() = user_id);
create policy "BankQ users create pending checkins" on public.checkins
for insert to authenticated with check (auth.uid() = user_id and verification_status = 'pending');

-- Customers can submit/read their own reports; signed-in customers can read only recent queue observations.
drop policy if exists "Users read own queue reports" on public.queue_reports;
drop policy if exists "Users submit own queue reports" on public.queue_reports;
drop policy if exists "Signed in users read recent queue reports" on public.queue_reports;
create policy "BankQ users read own queue reports" on public.queue_reports
for select to authenticated using (auth.uid() = user_id);
create policy "BankQ users submit own queue reports" on public.queue_reports
for insert to authenticated with check (auth.uid() = user_id);
create policy "BankQ signed-in users read recent queue reports" on public.queue_reports
for select to authenticated using (created_at >= now() - interval '60 minutes');

-- Rewards are read-only from the customer app. No user-side points minting.
drop policy if exists "Users read own reward transactions" on public.reward_transactions;
create policy "BankQ users read own reward transactions" on public.reward_transactions
for select to authenticated using (auth.uid() = user_id);
revoke insert, update, delete on public.reward_transactions from anon, authenticated;
grant select on public.reward_transactions to authenticated;

-- Do not let customers create or activate branches from the frontend.
revoke insert, update, delete on public.branches from anon, authenticated;
