-- Lightweight cross-instance room persistence for serverless hosting (Vercel + Supabase)
-- Run this in Supabase SQL Editor so multiplayer rooms work across phones on Vercel.

create table if not exists public.barmo_rooms (
  code text primary key,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.barmo_rooms enable row level security;

-- Read-only for clients; all authoritative mutations run through Next.js API routes
-- using SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY.
drop policy if exists "barmo_rooms_select_public" on public.barmo_rooms;
create policy "barmo_rooms_select_public"
  on public.barmo_rooms for select
  to anon, authenticated
  using (true);
