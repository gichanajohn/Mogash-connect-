-- Super Tournament v7: Fix 0/0 Final Results & Support All 5 Difficulty Levels
-- Root causes fixed:
--   1. Column mismatch between original `super_tournament_rounds.category_id` / `created_at`
--      and later v4/v5 RPCs referencing `category` / `submitted_at` (causing submits & reads to fail).
--   2. `advance_super_tournament_state` hardcoded 360s instead of using `round_duration_sec`
--      (cutting off Amateur 460s and Pro 380s rounds before scores were submitted).
--   3. Score cap (`<= 5000` table check and `correct * 320` RPC cap) blocking Top Star / Elite points.
--   4. Grace window so submissions finishing right at round end still save cleanly.
--   5. Recompute `super_tournament_players.total_points` directly from `SUM(score)` in rounds table.

-- 1. Ensure `super_tournament_rounds` columns & check constraint support all 5 difficulty levels
do $$
begin
  -- Add `category` column if missing (for compatibility with older/newer clients)
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'super_tournament_rounds' and column_name = 'category'
  ) then
    alter table public.super_tournament_rounds add column category text;
  end if;

  -- Add `category_id` column if missing (matches original v1 schema)
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'super_tournament_rounds' and column_name = 'category_id'
  ) then
    alter table public.super_tournament_rounds add column category_id text;
  end if;

  -- Add `submitted_at` column if missing
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'super_tournament_rounds' and column_name = 'submitted_at'
  ) then
    alter table public.super_tournament_rounds add column submitted_at timestamptz not null default now();
  end if;
end $$;

-- Backfill so both category and category_id stay in sync
update public.super_tournament_rounds
set
  category = coalesce(category, category_id, 'mixed'),
  category_id = coalesce(category_id, category, 'mixed')
where category is null or category_id is null;

-- Relax score constraint to allow Elite 2.2x multiplier rounds (20 * 400 = 8000 max)
do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.super_tournament_rounds'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%score%'
  loop
    execute format('alter table public.super_tournament_rounds drop constraint %I', c_name);
  end loop;
end $$;

alter table public.super_tournament_rounds
  add constraint super_tournament_rounds_score_check check (score >= 0 and score <= 12000);

-- 2. Fixed submit_super_round_score:
--    - Writes BOTH `category_id` and `category` + `submitted_at`
--    - Supports Amateur..Elite scoring caps (up to 450 pts per correct answer)
--    - Accepts submissions during a 25s grace window after a round ends so nobody drops to 0
--    - Recomputes authoritative `total_points` from SUM(super_tournament_rounds.score)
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
  v_safe_round integer := greatest(1, least(6, coalesce(p_round, 1)));
  v_safe_total integer := greatest(1, least(25, coalesce(p_total, 20)));
  v_safe_correct integer := greatest(0, least(v_safe_total, coalesce(p_correct, 0)));
  v_max_possible_score integer := greatest(500, v_safe_correct * 450);
  v_safe_score integer;
  v_safe_time_ms integer;
  v_cat text := coalesce(nullif(trim(p_category), ''), 'mixed');
  v_sum_points integer := 0;
  v_points_earned integer := 0;
  v_is_grace_submit boolean := false;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select * into v_t from public.super_tournaments where id = p_tournament_id for update;
  if not found then raise exception 'tournament_not_found'; end if;

  -- Allow normal active-round submits OR a short grace window if the server just transitioned to intermission/finished
  if v_t.status = 'active' and v_t.current_round = v_safe_round then
    v_is_grace_submit := false;
  elsif (
    (v_t.status = 'intermission' and v_t.current_round = v_safe_round + 1)
    or (v_t.status = 'finished' and v_safe_round = 6)
  ) and v_t.updated_at >= now() - interval '35 seconds' then
    v_is_grace_submit := true;
  else
    raise exception 'tournament_not_active';
  end if;

  select * into v_p
  from public.super_tournament_players
  where tournament_id = p_tournament_id and user_id = v_uid
  for update;

  if not found then
    raise exception 'not_playing_this_round';
  end if;
  if not v_is_grace_submit and v_p.status <> 'playing' then
    raise exception 'not_playing_this_round';
  end if;

  v_safe_score := greatest(0, least(v_max_possible_score, coalesce(p_score, 0)));
  v_safe_time_ms := greatest(
    case when v_safe_correct > 0 then v_safe_correct * 400 else 500 end,
    least(650000, coalesce(p_time_ms, 5000))
  );

  insert into public.super_tournament_rounds (
    tournament_id, round_number, user_id, category_id, category, score, correct, total, time_ms, submitted_at
  )
  values (
    p_tournament_id, v_safe_round, v_uid, v_cat, v_cat, v_safe_score, v_safe_correct, v_safe_total, v_safe_time_ms, now()
  )
  on conflict (tournament_id, round_number, user_id)
  do update set
    category_id = excluded.category_id,
    category = excluded.category,
    score = greatest(public.super_tournament_rounds.score, excluded.score),
    correct = greatest(public.super_tournament_rounds.correct, excluded.correct),
    total = greatest(public.super_tournament_rounds.total, excluded.total),
    time_ms = case
      when excluded.score >= public.super_tournament_rounds.score then excluded.time_ms
      else public.super_tournament_rounds.time_ms
    end,
    submitted_at = now();

  -- Always compute total_points strictly from the authoritative round rows so totals match R1..R6 100%
  select coalesce(sum(score), 0)::integer into v_sum_points
  from public.super_tournament_rounds
  where tournament_id = p_tournament_id and user_id = v_uid;

  update public.super_tournament_players
  set
    current_round_score = case when v_is_grace_submit then current_round_score else v_safe_score end,
    current_round_correct = case when v_is_grace_submit then current_round_correct else v_safe_correct end,
    current_round_time_ms = case when v_is_grace_submit then current_round_time_ms else v_safe_time_ms end,
    current_round_submitted_at = coalesce(current_round_submitted_at, now()),
    total_points = v_sum_points
  where tournament_id = p_tournament_id and user_id = v_uid;

  v_points_earned := least(250, greatest(10, round(v_safe_score / 12.0)::integer));
  perform public._award_super_points(v_uid, v_points_earned, 0, 0, 0);

  if not v_is_grace_submit then
    perform public.advance_super_tournament_state(p_tournament_id);
  end if;

  return jsonb_build_object(
    'ok', true,
    'round', v_safe_round,
    'score', v_safe_score,
    'total_points', v_sum_points,
    'correct', v_safe_correct,
    'time_ms', v_safe_time_ms,
    'points_earned', v_points_earned
  );
end;
$$;

grant execute on function public.submit_super_round_score(uuid, integer, text, integer, integer, integer, integer) to authenticated;

-- 3. Fixed advance_super_tournament_state: respects room's `round_duration_sec` (supports Amateur 460s .. Elite 260s)
--    and syncs `total_points` from `super_tournament_rounds` before crowning the winner!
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
  v_round_sec integer := 360;
  v_intermission_sec integer := 60;
begin
  select * into v_t from public.super_tournaments where id = p_tournament_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  -- Respect the selected tournament difficulty duration (260s Elite .. 460s Amateur)
  v_round_sec := greatest(180, least(600, coalesce(v_t.round_duration_sec, 360)));

  -- Phase A: Lobby countdown finished -> Launch Round 1 simultaneously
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
        round_started_at = now(),
        round_ends_at = now() + make_interval(secs => v_round_sec),
        intermission_ends_at = null,
        updated_at = now()
    where id = p_tournament_id;

    return jsonb_build_object('ok', true, 'transition', 'round_1_started', 'round_sec', v_round_sec);
  end if;

  -- Phase B: Intermission ended -> Launch next round
  if v_t.status = 'intermission' and v_t.intermission_ends_at is not null and now() >= v_t.intermission_ends_at then
    select count(*) into v_active_count
    from public.super_tournament_players
    where tournament_id = p_tournament_id and status = 'playing';

    if v_active_count = 0 then
      update public.super_tournaments set status = 'finished', updated_at = now() where id = p_tournament_id;
      return jsonb_build_object('ok', true, 'transition', 'finished_empty');
    end if;

    update public.super_tournament_players
    set current_round_score = 0,
        current_round_correct = 0,
        current_round_time_ms = 0,
        current_round_submitted_at = null
    where tournament_id = p_tournament_id and status = 'playing';

    update public.super_tournaments
    set status = 'active',
        round_started_at = now(),
        round_ends_at = now() + make_interval(secs => v_round_sec),
        intermission_ends_at = null,
        updated_at = now()
    where id = p_tournament_id;

    return jsonb_build_object(
      'ok', true,
      'transition', 'next_round_started',
      'round', v_t.current_round,
      'round_sec', v_round_sec
    );
  end if;

  -- Phase C: Active round ready to close?
  if v_t.status = 'active' then
    select count(*), count(*) filter (where current_round_submitted_at is not null)
    into v_active_count, v_submitted_count
    from public.super_tournament_players
    where tournament_id = p_tournament_id and status = 'playing';

    if v_active_count = 0 then
      update public.super_tournaments set status = 'finished', updated_at = now() where id = p_tournament_id;
      return jsonb_build_object('ok', true, 'transition', 'finished_empty');
    end if;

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
          intermission_ends_at = null,
          updated_at = now()
      where id = p_tournament_id;

      return jsonb_build_object('ok', true, 'transition', 'finished', 'winner_id', v_winner_id);
    end if;

    -- Wait until all players submit OR round clock (+ 5s grace) expires
    if v_submitted_count < v_active_count and (v_t.round_ends_at is null or now() < v_t.round_ends_at + interval '5 seconds') then
      return jsonb_build_object('ok', true, 'transition', 'waiting');
    end if;

    -- Keep player totals synchronized with round rows before finishing
    update public.super_tournament_players p
    set total_points = greatest(
      coalesce(p.total_points, 0),
      coalesce((
        select sum(r.score)::integer
        from public.super_tournament_rounds r
        where r.tournament_id = p.tournament_id and r.user_id = p.user_id
      ), 0)
    )
    where p.tournament_id = p_tournament_id;

    -- Finished Round 6 -> Crown Champion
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
          intermission_ends_at = null,
          updated_at = now()
      where id = p_tournament_id;

      return jsonb_build_object('ok', true, 'transition', 'finished', 'winner_id', v_winner_id);
    end if;

    -- Rounds 1..5 complete -> 1-minute intermission
    for v_rec in
      select user_id
      from public.super_tournament_players
      where tournament_id = p_tournament_id and status = 'playing'
    loop
      perform public._award_super_points(v_rec.user_id, 30, 0, 0, 0);
    end loop;

    update public.super_tournament_players
    set current_round_score = 0,
        current_round_correct = 0,
        current_round_time_ms = 0,
        current_round_submitted_at = null
    where tournament_id = p_tournament_id and status = 'playing';

    update public.super_tournaments
    set status = 'intermission',
        current_round = v_t.current_round + 1,
        round_started_at = null,
        round_ends_at = null,
        intermission_ends_at = now() + make_interval(secs => v_intermission_sec),
        round_seed = replace(gen_random_uuid()::text, '-', '') || '-' || md5(random()::text || clock_timestamp()::text) || '-' || (v_t.current_round + 1)::text,
        updated_at = now()
    where id = p_tournament_id;

    return jsonb_build_object(
      'ok', true,
      'transition', 'intermission',
      'next_round', v_t.current_round + 1,
      'intermission_sec', v_intermission_sec
    );
  end if;

  return jsonb_build_object('ok', true, 'transition', 'noop');
end;
$$;

grant execute on function public.advance_super_tournament_state(uuid) to authenticated;
