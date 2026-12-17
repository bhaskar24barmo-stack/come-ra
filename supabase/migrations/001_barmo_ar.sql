-- BARMO AR Multiplayer Augmented Reality Game Schema
-- Designed for Supabase Postgres with strict Row-Level Security (RLS)
-- and server-authoritative combat/match validation.
-- Safe to re-run in Supabase SQL Editor.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- PART 1: TABLES & INDEXES
-- ---------------------------------------------------------------------------

-- 1. PROFILES
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null check (char_length(username) between 2 and 24),
  player_tag text not null unique,
  bio text not null default 'Ready for AR energy-tag.',
  avatar_color text not null default '#7C5CFF',
  avatar_visor text not null default 'cyan',
  level integer not null default 1 check (level >= 1),
  xp integer not null default 0 check (xp >= 0),
  total_score integer not null default 0 check (total_score >= 0),
  matches_played integer not null default 0 check (matches_played >= 0),
  matches_won integer not null default 0 check (matches_won >= 0),
  tags_landed integer not null default 0 check (tags_landed >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. FRIENDSHIPS
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  constraint friendships_distinct_users check (requester_id <> addressee_id),
  constraint friendships_unique_pair unique (requester_id, addressee_id)
);

create index if not exists idx_friendships_requester on public.friendships(requester_id);
create index if not exists idx_friendships_addressee on public.friendships(addressee_id);

-- 3. ROOMS (Max 6 players enforced in server/API)
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(code) between 4 and 10),
  name text not null check (char_length(name) between 2 and 40),
  host_id uuid not null references public.profiles(id) on delete cascade,
  mode text not null default 'private_multiplayer'
    check (mode in ('free_explore', 'private_multiplayer', 'practice', 'spectator')),
  is_private boolean not null default true,
  max_players integer not null default 6 check (max_players between 2 and 6),
  status text not null default 'waiting'
    check (status in ('waiting', 'countdown', 'active', 'finished', 'closed')),
  anchor_config jsonb not null default '{"origin":[0,0,0],"yaw":0,"label":"Shared Floor Marker"}'::jsonb,
  countdown_ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_rooms_code on public.rooms(code);
create index if not exists idx_rooms_status on public.rooms(status);

-- 4. ROOM_PLAYERS
create table if not exists public.room_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'player' check (role in ('player', 'spectator')),
  is_ready boolean not null default false,
  is_calibrated boolean not null default false,
  connection_status text not null default 'online'
    check (connection_status in ('online', 'reconnecting', 'offline')),
  last_seen_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  constraint room_players_unique unique (room_id, player_id)
);

create index if not exists idx_room_players_room on public.room_players(room_id);
create index if not exists idx_room_players_player on public.room_players(player_id);

-- 5. MATCHES
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  mode text not null check (mode in ('free_explore', 'private_multiplayer', 'practice', 'spectator')),
  status text not null default 'active' check (status in ('countdown', 'active', 'finished')),
  duration_seconds integer not null default 180 check (duration_seconds between 30 and 900),
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  winner_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_matches_room on public.matches(room_id);
create index if not exists idx_matches_status on public.matches(status);

-- 6. PLAYER_STATES (Server-authoritative HP, Shield, Energy, Score, Status)
create table if not exists public.player_states (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  hp integer not null default 100 check (hp between 0 and 100),
  shield integer not null default 50 check (shield between 0 and 50),
  energy integer not null default 100 check (energy between 0 and 100),
  score integer not null default 0 check (score >= 0),
  tags_landed integer not null default 0 check (tags_landed >= 0),
  eliminations integer not null default 0 check (eliminations >= 0),
  status text not null default 'active'
    check (status in ('calibrating', 'active', 'eliminated', 'spectating')),
  pos_x double precision not null default 0,
  pos_y double precision not null default 0,
  pos_z double precision not null default 0,
  yaw double precision not null default 0,
  last_pulse_at timestamptz,
  last_energy_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint player_states_unique unique (match_id, player_id)
);

create index if not exists idx_player_states_match on public.player_states(match_id);
create index if not exists idx_player_states_player on public.player_states(player_id);

-- 7. MATCH_EVENTS (Immutable server-authored audit log)
create table if not exists public.match_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  event_type text not null
    check (event_type in ('match_start', 'tag_hit', 'shield_break', 'elimination', 'checkpoint', 'calibration', 'match_end')),
  actor_id uuid references public.profiles(id) on delete set null,
  target_id uuid references public.profiles(id) on delete set null,
  damage_hp integer not null default 0,
  damage_shield integer not null default 0,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_match_events_match_created on public.match_events(match_id, created_at desc);

-- 8. ACHIEVEMENTS
create table if not exists public.achievements (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.profiles(id) on delete cascade,
  achievement_key text not null,
  title text not null,
  unlocked_at timestamptz not null default now(),
  constraint achievements_unique unique (player_id, achievement_key)
);

create index if not exists idx_achievements_player on public.achievements(player_id);

-- ---------------------------------------------------------------------------
-- PART 2: ROW-LEVEL SECURITY (RLS) & POLICIES
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.matches enable row level security;
alter table public.player_states enable row level security;
alter table public.match_events enable row level security;
alter table public.achievements enable row level security;

-- Profiles
drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Friendships
drop policy if exists "friendships_select_involved" on public.friendships;
create policy "friendships_select_involved"
  on public.friendships for select
  to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

drop policy if exists "friendships_insert_requester" on public.friendships;
create policy "friendships_insert_requester"
  on public.friendships for insert
  to authenticated
  with check ((select auth.uid()) = requester_id);

drop policy if exists "friendships_update_addressee" on public.friendships;
create policy "friendships_update_addressee"
  on public.friendships for update
  to authenticated
  using ((select auth.uid()) = addressee_id)
  with check ((select auth.uid()) = addressee_id);

drop policy if exists "friendships_delete_involved" on public.friendships;
create policy "friendships_delete_involved"
  on public.friendships for delete
  to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

-- Rooms (all tables exist now, so room_players reference resolves cleanly)
drop policy if exists "rooms_select_authenticated" on public.rooms;
create policy "rooms_select_authenticated"
  on public.rooms for select
  to authenticated
  using (
    not is_private
    or host_id = (select auth.uid())
    or exists (
      select 1 from public.room_players rp
      where rp.room_id = rooms.id and rp.player_id = (select auth.uid())
    )
  );

drop policy if exists "rooms_insert_host" on public.rooms;
create policy "rooms_insert_host"
  on public.rooms for insert
  to authenticated
  with check ((select auth.uid()) = host_id);

drop policy if exists "rooms_update_host" on public.rooms;
create policy "rooms_update_host"
  on public.rooms for update
  to authenticated
  using ((select auth.uid()) = host_id)
  with check ((select auth.uid()) = host_id);

-- Room players
drop policy if exists "room_players_select_members" on public.room_players;
create policy "room_players_select_members"
  on public.room_players for select
  to authenticated
  using (
    exists (
      select 1 from public.room_players self
      where self.room_id = room_players.room_id
        and self.player_id = (select auth.uid())
    )
  );

drop policy if exists "room_players_insert_own" on public.room_players;
create policy "room_players_insert_own"
  on public.room_players for insert
  to authenticated
  with check ((select auth.uid()) = player_id);

drop policy if exists "room_players_update_own" on public.room_players;
create policy "room_players_update_own"
  on public.room_players for update
  to authenticated
  using ((select auth.uid()) = player_id)
  with check ((select auth.uid()) = player_id);

drop policy if exists "room_players_delete_own" on public.room_players;
create policy "room_players_delete_own"
  on public.room_players for delete
  to authenticated
  using ((select auth.uid()) = player_id);

-- Matches (read-only for members; writes are server-authoritative only)
drop policy if exists "matches_select_room_members" on public.matches;
create policy "matches_select_room_members"
  on public.matches for select
  to authenticated
  using (
    exists (
      select 1 from public.room_players rp
      where rp.room_id = matches.room_id
        and rp.player_id = (select auth.uid())
    )
  );

-- Player states (read-only for match members; HP/shield/energy/score are server-authoritative)
drop policy if exists "player_states_select_match_members" on public.player_states;
create policy "player_states_select_match_members"
  on public.player_states for select
  to authenticated
  using (
    exists (
      select 1
      from public.matches m
      join public.room_players rp on rp.room_id = m.room_id
      where m.id = player_states.match_id
        and rp.player_id = (select auth.uid())
    )
  );

-- Match events (read-only audit log for match members)
drop policy if exists "match_events_select_match_members" on public.match_events;
create policy "match_events_select_match_members"
  on public.match_events for select
  to authenticated
  using (
    exists (
      select 1
      from public.matches m
      join public.room_players rp on rp.room_id = m.room_id
      where m.id = match_events.match_id
        and rp.player_id = (select auth.uid())
    )
  );

-- Achievements
drop policy if exists "achievements_select_own" on public.achievements;
create policy "achievements_select_own"
  on public.achievements for select
  to authenticated
  using ((select auth.uid()) = player_id);

-- ---------------------------------------------------------------------------
-- PART 3: UPDATED_AT TRIGGERS
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_rooms_updated_at on public.rooms;
create trigger trg_rooms_updated_at
  before update on public.rooms
  for each row execute function public.set_updated_at();

drop trigger if exists trg_player_states_updated_at on public.player_states;
create trigger trg_player_states_updated_at
  before update on public.player_states
  for each row execute function public.set_updated_at();
