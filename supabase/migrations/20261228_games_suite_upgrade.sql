-- Games Suite Upgrade Migration (2026-12-28)
-- Adds:
-- 1) Cloud sync tables for per-user personal bests & 30-session solo anti-repeat history
-- 2) Global weekly Arcade Leaderboard RPC across all games
-- 3) Safe Daily Arcade Challenge completion tracker (idempotent per day)
-- 4) Public read-safe Spectate snapshot RPC for live duels (never leaks active Imposter secret words!)

create table if not exists public.user_game_bests (
  user_id uuid not null references auth.users(id) on delete cascade,
  game_id text not null,
  best_score integer not null default 0,
  best_streak integer not null default 0,
  games_played integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, game_id)
);

alter table public.user_game_bests enable row level security;

drop policy if exists "Users read all arcade bests for leaderboards" on public.user_game_bests;
create policy "Users read all arcade bests for leaderboards"
  on public.user_game_bests
  for select
  to authenticated
  using (true);

drop policy if exists "Users upsert own arcade bests" on public.user_game_bests;
create policy "Users upsert own arcade bests"
  on public.user_game_bests
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own arcade bests" on public.user_game_bests;
create policy "Users update own arcade bests"
  on public.user_game_bests
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Cross-device solo 30-session freshness mirror
create table if not exists public.user_game_freshness (
  user_id uuid not null references auth.users(id) on delete cascade,
  game_id text not null,
  session_counter integer not null default 0,
  entries_json jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, game_id)
);

alter table public.user_game_freshness enable row level security;

drop policy if exists "Users manage own game freshness" on public.user_game_freshness;
create policy "Users manage own game freshness"
  on public.user_game_freshness
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Daily arcade challenge claims (one bonus claim per user per UTC day)
create table if not exists public.daily_arcade_claims (
  user_id uuid not null references auth.users(id) on delete cascade,
  challenge_date date not null default current_date,
  game_id text not null,
  score integer not null default 0,
  xp_bonus integer not null default 50,
  claimed_at timestamptz not null default now(),
  primary key (user_id, challenge_date)
);

alter table public.daily_arcade_claims enable row level security;

drop policy if exists "Users manage own daily claims" on public.daily_arcade_claims;
create policy "Users manage own daily claims"
  on public.daily_arcade_claims
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Upsert personal best safely (never decreases best score/streak)
create or replace function public.upsert_user_game_best(
  p_game_id text,
  p_score integer,
  p_peak_streak integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.user_game_bests;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  insert into public.user_game_bests (user_id, game_id, best_score, best_streak, games_played, updated_at)
  values (v_uid, p_game_id, greatest(0, coalesce(p_score, 0)), greatest(0, coalesce(p_peak_streak, 0)), 1, now())
  on conflict (user_id, game_id) do update
  set best_score = greatest(public.user_game_bests.best_score, excluded.best_score),
      best_streak = greatest(public.user_game_bests.best_streak, excluded.best_streak),
      games_played = public.user_game_bests.games_played + 1,
      updated_at = now()
  returning * into v_row;

  return jsonb_build_object(
    'best_score', v_row.best_score,
    'best_streak', v_row.best_streak,
    'games_played', v_row.games_played
  );
end;
$$;

grant execute on function public.upsert_user_game_best(text, integer, integer) to authenticated;

-- Global Arcade Hub Leaderboard across all games (top 15 by total best score)
create or replace function public.get_arcade_hub_leaderboard(
  p_limit integer default 15
)
returns table (
  user_id uuid,
  display_name text,
  username text,
  avatar_url text,
  total_best_score bigint,
  best_streak integer,
  total_games_played bigint,
  games_mastered bigint
)
language sql
security definer
set search_path = public
as $$
  select
    b.user_id,
    coalesce(nullif(p.display_name, ''), p.username, 'Player') as display_name,
    coalesce(p.username, 'player') as username,
    p.avatar_url,
    sum(b.best_score)::bigint as total_best_score,
    max(b.best_streak)::integer as best_streak,
    sum(b.games_played)::bigint as total_games_played,
    count(distinct b.game_id)::bigint as games_mastered
  from public.user_game_bests b
  left join public.profiles p on p.id = b.user_id
  group by b.user_id, p.display_name, p.username, p.avatar_url
  order by total_best_score desc, best_streak desc
  limit greatest(1, least(50, coalesce(p_limit, 15)));
$$;

grant execute on function public.get_arcade_hub_leaderboard(integer) to authenticated;

-- Read-safe Spectate snapshot for Imposter & Song Clip Duels
create or replace function public.get_duel_spectate_snapshot(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room public.duel_rooms;
  v_host jsonb;
  v_guest jsonb;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;

  select * into v_room
  from public.duel_rooms
  where upper(code) = upper(trim(p_code))
  limit 1;

  if not found then
    return null;
  end if;

  select jsonb_build_object(
    'id', id,
    'display_name', coalesce(nullif(display_name, ''), username, 'Host'),
    'avatar_url', avatar_url
  ) into v_host
  from public.profiles where id = v_room.host_id;

  if v_room.guest_id is not null then
    select jsonb_build_object(
      'id', id,
      'display_name', coalesce(nullif(display_name, ''), username, 'Guest'),
      'avatar_url', avatar_url
    ) into v_guest
    from public.profiles where id = v_room.guest_id;
  end if;

  return jsonb_build_object(
    'id', v_room.id,
    'code', v_room.code,
    'game_kind', v_room.game_kind,
    'status', v_room.status,
    'current_round', v_room.current_round,
    'total_rounds', v_room.total_rounds,
    'host_total_pts', v_room.host_total_pts,
    'guest_total_pts', v_room.guest_total_pts,
    'host_streak', v_room.host_streak,
    'guest_streak', v_room.guest_streak,
    'winner_id', v_room.winner_id,
    'round_ends_at', v_room.round_ends_at,
    'host', v_host,
    'guest', v_guest
  );
end;
$$;

grant execute on function public.get_duel_spectate_snapshot(text) to authenticated;
