-- ============================================================================
-- Super Tournament v4.0 Complete 🏆🛡️
-- • Server-side score sanity validation on submit_super_round_score
-- • Host/Co-Host timer control: extend_super_round_timer & force_close_super_round
-- • One-tap Rematch: rematch_super_tournament
-- Safe to run multiple times (idempotent).
-- ============================================================================

-- 1. Hardened submit_super_round_score with realistic max-score & min-time guards
create or replace function public.submit_super_round_score(
  p_tournament_id uuid,
  p_round integer,
  p_category text,
  p_score integer,
  p_correct integer,
  p_total integer,
  p_time_ms integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_t public.super_tournaments%rowtype;
  v_p public.super_tournament_players%rowtype;
  v_safe_total integer := greatest(1, least(20, coalesce(p_total, 6)));
  v_safe_correct integer := greatest(0, least(v_safe_total, coalesce(p_correct, 0)));
  v_max_possible_score integer := v_safe_correct * 320;
  v_safe_score integer;
  v_safe_time_ms integer;
  v_points_earned integer := 0;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select * into v_t from public.super_tournaments where id = p_tournament_id;
  if not found then raise exception 'tournament_not_found'; end if;
  if v_t.status <> 'active' then raise exception 'tournament_not_active'; end if;
  if v_t.current_round <> p_round then raise exception 'round_mismatch'; end if;

  select * into v_p
  from public.super_tournament_players
  where tournament_id = p_tournament_id and user_id = v_uid
  for update;

  if not found or v_p.status <> 'playing' then
    raise exception 'not_playing_this_round';
  end if;
  if v_p.current_round_submitted_at is not null then
    return jsonb_build_object('ok', true, 'already_submitted', true, 'points_earned', 0);
  end if;

  -- Clamp impossible client scores & suspiciously instant completion times
  v_safe_score := greatest(0, least(v_max_possible_score, coalesce(p_score, 0)));
  v_safe_time_ms := greatest(
    case when v_safe_correct > 0 then v_safe_correct * 450 else 500 end,
    least(600000, coalesce(p_time_ms, 5000))
  );

  insert into public.super_tournament_rounds (
    tournament_id, round_number, user_id, category, score, correct, total, time_ms
  )
  values (
    p_tournament_id, p_round, v_uid, coalesce(p_category, 'mixed'), v_safe_score, v_safe_correct, v_safe_total, v_safe_time_ms
  )
  on conflict (tournament_id, round_number, user_id)
  do update set
    score = excluded.score,
    correct = excluded.correct,
    total = excluded.total,
    time_ms = excluded.time_ms,
    submitted_at = now();

  update public.super_tournament_players
  set
    current_round_score = v_safe_score,
    current_round_correct = v_safe_correct,
    current_round_time_ms = v_safe_time_ms,
    current_round_submitted_at = now(),
    total_points = coalesce(total_points, 0) + v_safe_score
  where tournament_id = p_tournament_id and user_id = v_uid;

  v_points_earned := least(120, greatest(10, round(v_safe_score / 12.0)::integer));
  perform public._award_super_points(v_uid, v_points_earned, 0, 0, 0);

  -- Auto-advance immediately if all active players submitted
  perform public.advance_super_tournament_state(p_tournament_id);

  return jsonb_build_object(
    'ok', true,
    'score', v_safe_score,
    'correct', v_safe_correct,
    'time_ms', v_safe_time_ms,
    'points_earned', v_points_earned
  );
end;
$$;

-- 2. Host / Co-Host: Extend active round timer (+10s to +180s)
create or replace function public.extend_super_round_timer(
  p_tournament_id uuid,
  p_extra_sec integer default 30
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_t public.super_tournaments%rowtype;
  v_add integer := greatest(10, least(180, coalesce(p_extra_sec, 30)));
  v_new_end timestamptz;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select * into v_t from public.super_tournaments where id = p_tournament_id for update;
  if not found then raise exception 'tournament_not_found'; end if;
  if not public._is_super_tournament_admin(v_uid, v_t.creator_id, v_t.moderator_id) then
    raise exception 'not_authorized';
  end if;
  if v_t.status <> 'active' then raise exception 'invalid_status'; end if;

  v_new_end := greatest(now(), coalesce(v_t.round_ends_at, now())) + make_interval(secs => v_add);
  update public.super_tournaments
  set round_ends_at = v_new_end, updated_at = now()
  where id = p_tournament_id;

  return jsonb_build_object('ok', true, 'round_ends_at', v_new_end, 'added_sec', v_add);
end;
$$;

-- 3. Host / Co-Host: Force-close a stuck active round & advance bracket immediately
create or replace function public.force_close_super_round(p_tournament_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_t public.super_tournaments%rowtype;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select * into v_t from public.super_tournaments where id = p_tournament_id for update;
  if not found then raise exception 'tournament_not_found'; end if;
  if not public._is_super_tournament_admin(v_uid, v_t.creator_id, v_t.moderator_id) then
    raise exception 'not_authorized';
  end if;
  if v_t.status <> 'active' then raise exception 'invalid_status'; end if;

  update public.super_tournaments
  set round_ends_at = now() - interval '1 second', updated_at = now()
  where id = p_tournament_id;

  return public.advance_super_tournament_state(p_tournament_id);
end;
$$;

-- 4. One-tap Rematch: duplicates rules, categories & max_players into a fresh lobby
create or replace function public.rematch_super_tournament(
  p_tournament_id uuid,
  p_new_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_src public.super_tournaments%rowtype;
  v_new_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select * into v_src from public.super_tournaments where id = p_tournament_id;
  if not found then raise exception 'tournament_not_found'; end if;

  insert into public.super_tournaments (
    creator_id,
    code,
    title,
    description,
    rules,
    categories,
    max_players,
    round_duration_sec,
    status,
    current_round,
    round_seed
  )
  values (
    v_uid,
    upper(left(coalesce(nullif(trim(p_new_code), ''), replace(gen_random_uuid()::text, '-', '')), 8)),
    left(v_src.title || ' Rematch', 80),
    v_src.description,
    v_src.rules,
    v_src.categories,
    greatest(2, least(48, v_src.max_players)),
    v_src.round_duration_sec,
    'lobby',
    0,
    replace(gen_random_uuid()::text, '-', '') || '-' || md5(random()::text || clock_timestamp()::text)
  )
  returning id into v_new_id;

  insert into public.super_tournament_players (tournament_id, user_id, status, rules_accepted)
  values (v_new_id, v_uid, 'joined', true)
  on conflict (tournament_id, user_id) do nothing;

  return jsonb_build_object('ok', true, 'id', v_new_id);
end;
$$;

grant execute on function public.submit_super_round_score(uuid, integer, text, integer, integer, integer, integer) to authenticated;
grant execute on function public.extend_super_round_timer(uuid, integer) to authenticated;
grant execute on function public.force_close_super_round(uuid) to authenticated;
grant execute on function public.rematch_super_tournament(uuid, text) to authenticated;
