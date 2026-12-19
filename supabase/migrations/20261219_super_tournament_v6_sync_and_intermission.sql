-- ============================================================================
-- Super Tournament v6.0: Synchronized Questions + 1-Minute Intermission
-- • Adds status 'intermission', round_started_at, and intermission_ends_at
-- • Locks exact 360s (20 questions × 18s: 15s answer + 3s reveal) synced round clock
-- • Adds automatic 60-second (1-minute) intermission countdown between Rounds 1→2→3→4→5→6
-- • Automatically starts the next round together when the 1-minute countdown ends
-- • Never ends early in Rounds 1–5; crowns Champion after ALL 6 category rounds finish
-- Safe to run multiple times (idempotent).
-- ============================================================================

-- 1. Add synchronized timing columns
alter table public.super_tournaments
  add column if not exists round_started_at timestamptz,
  add column if not exists intermission_ends_at timestamptz;

-- 2. Allow 'intermission' in status CHECK constraint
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
      and pg_get_constraintdef(con.oid) ilike '%status%'
  loop
    execute format('alter table public.super_tournaments drop constraint if exists %I', v_constraint);
  end loop;
end $$;

alter table public.super_tournaments
  add constraint super_tournaments_status_check
  check (status in ('lobby', 'countdown', 'active', 'intermission', 'finished', 'cancelled'));

-- 3. Allow round_duration_sec 60..600 (default 360s = 20 × 18s)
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

-- 4. Synchronized advance_super_tournament_state:
--    countdown -> active (R1, 360s) -> intermission (60s before R2) -> active (R2) ... -> R6 -> finished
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
  v_round_sec integer := 360; -- 20 questions × (15s answer + 3s reveal)
  v_intermission_sec integer := 60; -- 1-minute countdown between rounds
begin
  select * into v_t from public.super_tournaments where id = p_tournament_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  -- Phase A: Initial lobby countdown finished -> Launch Round 1 simultaneously for everyone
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

    return jsonb_build_object('ok', true, 'transition', 'round_1_started');
  end if;

  -- Phase B: 1-minute intermission ended -> Automatically launch the next round together!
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
      'round', v_t.current_round
    );
  end if;

  -- Phase C: Active round ready to close? (All active submitted OR synced round clock expired OR only 1 left)
  if v_t.status = 'active' then
    select count(*), count(*) filter (where current_round_submitted_at is not null)
    into v_active_count, v_submitted_count
    from public.super_tournament_players
    where tournament_id = p_tournament_id and status = 'playing';

    if v_active_count = 0 then
      update public.super_tournaments set status = 'finished', updated_at = now() where id = p_tournament_id;
      return jsonb_build_object('ok', true, 'transition', 'finished_empty');
    end if;

    -- Only 1 player remains because everyone else explicitly forfeited/left -> Instant Champion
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

    -- Wait until every active player submits OR the exact 360s round clock expires
    if v_submitted_count < v_active_count and (v_t.round_ends_at is null or now() < v_t.round_ends_at) then
      return jsonb_build_object('ok', true, 'transition', 'waiting');
    end if;

    -- Finished Round 6 -> Crown Champion & Final Podium by cumulative score, correct, fastest time!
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

    -- Rounds 1..5 complete -> Award completion bonus & enter 1-MINUTE INTERMISSION before Round N+1!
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

-- 5. Keep forfeit safe during intermission too
create or replace function public.forfeit_super_tournament_player(p_tournament_id uuid)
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

  if v_t.status = 'lobby' then
    delete from public.super_tournament_players
    where tournament_id = p_tournament_id and user_id = v_uid;
    return jsonb_build_object('ok', true, 'status', 'left_lobby');
  end if;

  if v_t.status in ('countdown', 'active', 'intermission') then
    update public.super_tournament_players
    set status = 'eliminated',
        eliminated_round = greatest(1, v_t.current_round),
        current_round_submitted_at = coalesce(current_round_submitted_at, now())
    where tournament_id = p_tournament_id
      and user_id = v_uid
      and status in ('joined', 'playing');

    if v_t.status = 'active' then
      perform public.advance_super_tournament_state(p_tournament_id);
    end if;

    return jsonb_build_object('ok', true, 'status', 'eliminated');
  end if;

  return jsonb_build_object('ok', true, 'status', 'noop');
end;
$$;

grant execute on function public.forfeit_super_tournament_player(uuid) to authenticated;
