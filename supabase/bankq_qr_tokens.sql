-- Secure rotating QR tokens (store only SHA-256 token hashes).
create table if not exists public.branch_qr_tokens (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.branch_qr_tokens enable row level security;
-- No customer-facing policies: tokens are accessed only by the Edge Function.

-- Atomically mark a valid token as used and return its branch.
-- Only the service role should call this function from the Edge Function.
create or replace function public.consume_branch_qr_token(p_token_hash text)
returns table(branch_id uuid)
language sql
security definer
set search_path = public
as $$
  update public.branch_qr_tokens
     set used_at = now()
   where token_hash = p_token_hash
     and used_at is null
     and expires_at > now()
  returning branch_qr_tokens.branch_id;
$$;

revoke all on function public.consume_branch_qr_token(text) from public, anon, authenticated;
grant execute on function public.consume_branch_qr_token(text) to service_role;
