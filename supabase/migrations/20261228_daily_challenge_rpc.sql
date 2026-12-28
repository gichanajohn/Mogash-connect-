-- Daily Arcade Challenge Claim RPC (2026-12-28)
-- Idempotently awards +50 XP once per UTC day when a player completes today's featured Arcade Daily Challenge.

create table if not exists public.daily_arcade_claims (
  user_id uuid not null references auth.users(id) on delete cascade,
  challenge_date date not null default (timezone('utc', now()))::date,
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

create or replace function public.claim_daily_arcade_challenge(
  p_game_id text,
  p_score integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (timezone('utc', now()))::date;
  v_clean_game text := coalesce(nullif(trim(p_game_id), ''), 'trivia');
  v_clean_score integer := greatest(0, coalesce(p_score, 0));
  v_new_xp integer := 0;
  v_inserted boolean := false;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  insert into public.daily_arcade_claims (user_id, challenge_date, game_id, score, xp_bonus, claimed_at)
  values (v_uid, v_today, v_clean_game, v_clean_score, 50, now())
  on conflict (user_id, challenge_date) do nothing;

  if found then
    v_inserted := true;
    update public.profiles
      set xp = coalesce(xp, 0) + 50
    where id = v_uid
    returning coalesce(xp, 0) into v_new_xp;
  else
    select coalesce(xp, 0) into v_new_xp
    from public.profiles
    where id = v_uid;
  end if;

  return jsonb_build_object(
    'claimed', v_inserted,
    'already_claimed', not v_inserted,
    'xp_awarded', case when v_inserted then 50 else 0 end,
    'challenge_date', v_today,
    'game_id', v_clean_game,
    'score', v_clean_score,
    'new_xp', coalesce(v_new_xp, 0)
  );
end;
$$;

grant execute on function public.claim_daily_arcade_challenge(text, integer) to authenticated;
