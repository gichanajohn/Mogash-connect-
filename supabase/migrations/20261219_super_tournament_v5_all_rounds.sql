-- ============================================================================
-- Super Tournament v5.0: Full 6-Round Championship & 20 Questions Per Round
-- • Fixes premature winner declaration after Round 1 (including 2–4 player rooms)
-- • Always plays through ALL 6 rounds (120 questions total) before crowning Champion
-- • Raises round_duration_sec limit up to 600s (10 min) so 20-question rounds finish cleanly
-- • Ranks final podium by cumulative total points, total correct answers, then fastest total time
-- • Scales per-round Super Point reward cap for 20-question rounds
-- Safe to run multiple times (idempotent).
-- ============================================================================

-- 1. Allow round_duration_sec between 60 and 600 seconds (default 360s = 6 min for 20 questions)
do $$
declare
  v_constraint text;
begin
  for v_constraint in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'super_tournaments'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%round_duration_sec%'
  loop
    execute format('alter table public.super_tournaments drop constraint if exists %I', v_constraint);
  end loop;
end $$;

alter table public.super_tournaments
  alter column round_duration_sec set default 360;

alter table public.super_tournaments
  add constraint super_tournaments_round_duration_range
  check (round_duration_sec between 60 and 600);

-- 2. Update submit_super_round_score to comfortably support 20-question rounds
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
  v_safe_total integer := greatest(1, least(25, coalesce(p_total, 20)));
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

  v_points_earned := least(250, greatest(10, round(v_safe_score / 12.0)::integer));
  perform public._award_super_points(v_uid, v_points_earned, 0, 0, 0);

  -- Auto-advance immediately if all active players finished this round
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

-- 3. Fixed advance_super_tournament_state: ALWAYS plays through ALL 6 rounds
create or replace function public.advance_super_tournament_state(p_tournament_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t public.super_tournaments%rowtype;
  v_active_count integer;
  v_submitted_count integer;
  v_winner_id uuid;
  v_rec record;
begin
  select * into v_t from public.super_tournaments where id = p_tournament_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  -- Phase A: Countdown finished -> Begin Round 1 for all joined players together
  if v_t.status = 'countdown' and v_t.countdown_ends_at is not null and now() >= v_t.countdown_ends_at then
    select count(*) into v_active_count
    from public.super_tournament_players
    where tournament_id = p_tournament_id and status = 'joined';

    if v_active_count = 0 then
      update public.super_tournaments set status = 'cancelled', updated_at = now() where id = p_tournament_id;
      return jsonb_build_object('ok', true, 'transition', 'cancelled_empty');
    end if;

    update public.super_tournament_players
    set status = 'playing',
        current_round_score = 0,
        current_round_correct = 0,
        current_round_time_ms = 0,
        current_round_submitted_at = null
    where tournament_id = p_tournament_id and status = 'joined';

    if v_active_count = 1 then
      select user_id into v_winner_id
      from public.super_tournament_players
      where tournament_id = p_tournament_id and status = 'playing'
      limit 1;

      update public.super_tournament_players
      set status = 'winner'
      where tournament_id = p_tournament_id and user_id = v_winner_id;

      update public.super_tournaments
      set status = 'finished', winner_id = v_winner_id, updated_at = now()
      where id = p_tournament_id;

      return jsonb_build_object('ok', true, 'transition', 'finished', 'winner_id', v_winner_id);
    end if;

    update public.super_tournaments
    set status = 'active',
        current_round = 1,
        round_ends_at = now() + make_interval(secs => greatest(60, least(600, coalesce(v_t.round_duration_sec, 360)))),
        updated_at = now()
    where id = p_tournament_id;

    return jsonb_build_object('ok', true, 'transition', 'round_1_started');
  end if;

  -- Phase B: Active round ready to close? (All submitted OR timer expired OR only 1 left)
  if v_t.status = 'active' then
    select count(*), count(*) filter (where current_round_submitted_at is not null)
    into v_active_count, v_submitted_count
    from public.super_tournament_players
    where tournament_id = p_tournament_id and status = 'playing';

    if v_active_count = 0 then
      update public.super_tournaments set status = 'finished', updated_at = now() where id = p_tournament_id;
      return jsonb_build_object('ok', true, 'transition', 'finished_empty');
    end if;

    -- Only 1 player left alive because all opponents forfeited/were kicked -> Instant Champion
    if v_active_count = 1 then
      select user_id into v_winner_id
      from public.super_tournament_players
      where tournament_id = p_tournament_id and status = 'playing'
      limit 1;

      update public.super_tournament_players
      set status = 'winner'
      where tournament_id = p_tournament_id and user_id = v_winner_id;

      perform public._award_super_points(v_winner_id, 500, 1, 1, 1);
      perform public._award_super_gems(v_winner_id, 40, 'super_tournament_champion');

      update public.super_tournaments
      set status = 'finished',
          winner_id = v_winner_id,
          updated_at = now()
      where id = p_tournament_id;

      return jsonb_build_object('ok', true, 'transition', 'finished', 'winner_id', v_winner_id);
    end if;

    -- Wait until every active player submits OR the round timer expires
    if v_submitted_count < v_active_count and (v_t.round_ends_at is null or now() < v_t.round_ends_at) then
      return jsonb_build_object('ok', true, 'transition', 'waiting');
    end if;

    -- ONLY finish the championship AFTER Round 6 completes!
    if v_t.current_round >= 6 then
      for v_rec in
        select
          p.user_id,
          row_number() over (
            order by
              coalesce(p.total_points, 0) desc,
              coalesce(agg.total_correct, 0) desc,
              coalesce(agg.total_time_ms, 99999999) asc,
              p.joined_at asc
          ) as rk
        from public.super_tournament_players p
        left join (
          select
            user_id,
            sum(coalesce(correct, 0))::integer as total_correct,
            sum(coalesce(time_ms, 0))::bigint as total_time_ms
          from public.super_tournament_rounds
          where tournament_id = p_tournament_id
          group by user_id
        ) agg on agg.user_id = p.user_id
        where p.tournament_id = p_tournament_id and p.status = 'playing'
      loop
        if v_rec.rk = 1 then
          v_winner_id := v_rec.user_id;
          update public.super_tournament_players
          set status = 'winner'
          where tournament_id = p_tournament_id and user_id = v_rec.user_id;
          perform public._award_super_points(v_rec.user_id, 500, 1, 1, 1);
          perform public._award_super_gems(v_rec.user_id, 40, 'super_tournament_champion');
        elsif v_rec.rk = 2 then
          update public.super_tournament_players
          set status = 'eliminated', eliminated_round = v_t.current_round
          where tournament_id = p_tournament_id and user_id = v_rec.user_id;
          perform public._award_super_points(v_rec.user_id, 250, 1, 0, 1);
          perform public._award_super_gems(v_rec.user_id, 20, 'super_tournament_finalist');
        elsif v_rec.rk <= 4 then
          update public.super_tournament_players
          set status = 'eliminated', eliminated_round = v_t.current_round
          where tournament_id = p_tournament_id and user_id = v_rec.user_id;
          perform public._award_super_points(v_rec.user_id, 120, 1, 0, 0);
          perform public._award_super_gems(v_rec.user_id, 10, 'super_tournament_semifinal');
        else
          update public.super_tournament_players
          set status = 'eliminated', eliminated_round = v_t.current_round
          where tournament_id = p_tournament_id and user_id = v_rec.user_id;
          perform public._award_super_points(v_rec.user_id, 40, 1, 0, 0);
        end if;
      end loop;

      update public.super_tournaments
      set status = 'finished',
          winner_id = v_winner_id,
          updated_at = now()
      where id = p_tournament_id;

      return jsonb_build_object('ok', true, 'transition', 'finished', 'winner_id', v_winner_id);
    end if;

    -- Rounds 1..5: advance ALL active players to the next category round, keeping total_points cumulative!
    update public.super_tournament_players
    set current_round_score = 0,
        current_round_correct = 0,
        current_round_time_ms = 0,
        current_round_submitted_at = null
    where tournament_id = p_tournament_id and status = 'playing';

    -- Award small round-completion bonus
    for v_rec in
      select user_id
      from public.super_tournament_players
      where tournament_id = p_tournament_id and status = 'playing'
    loop
      perform public._award_super_points(v_rec.user_id, 30, 0, 0, 0);
    end loop;

    update public.super_tournaments
    set current_round = v_t.current_round + 1,
        round_ends_at = now() + make_interval(secs => greatest(60, least(600, coalesce(v_t.round_duration_sec, 360)))),
        round_seed = replace(gen_random_uuid()::text, '-', '') || '-' || md5(random()::text || clock_timestamp()::text) || '-' || (v_t.current_round + 1)::text,
        updated_at = now()
    where id = p_tournament_id;

    return jsonb_build_object(
      'ok', true,
      'transition', 'next_round',
      'round', v_t.current_round + 1,
      'advancing', v_active_count
    );
  end if;

  return jsonb_build_object('ok', true, 'transition', 'noop');
end;
$$;

grant execute on function public.submit_super_round_score(uuid, integer, text, integer, integer, integer, integer) to authenticated;
grant execute on function public.advance_super_tournament_state(uuid) to authenticated;
