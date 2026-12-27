-- Super Tournament v9: Global 30-Tournament Zero-Repeat Ledger (Questions & Answers)
-- Guarantees NO question AND NO answer repeats across ANY category, ANY round,
-- or ANY tournament created by ANY user until after the 30th tournament window.

create table if not exists public.super_tournament_used_items (
  id bigserial primary key,
  tournament_id uuid not null references public.super_tournaments(id) on delete cascade,
  category_id text not null,
  question_key text not null,
  answer_key text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists idx_st_used_tournament
  on public.super_tournament_used_items (tournament_id);

create index if not exists idx_st_used_created_at
  on public.super_tournament_used_items (created_at desc);

create index if not exists idx_st_used_cat_q
  on public.super_tournament_used_items (category_id, question_key);

create index if not exists idx_st_used_answer
  on public.super_tournament_used_items (answer_key);

create unique index if not exists idx_st_used_unique_per_tournament
  on public.super_tournament_used_items (tournament_id, question_key, answer_key);

alter table public.super_tournament_used_items enable row level security;

drop policy if exists "Authenticated users can read tournament used items" on public.super_tournament_used_items;
create policy "Authenticated users can read tournament used items"
  on public.super_tournament_used_items
  for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can insert via RPC" on public.super_tournament_used_items;
create policy "Authenticated users can insert via RPC"
  on public.super_tournament_used_items
  for insert
  to authenticated
  with check (auth.uid() is not null);

-- Returns normalized excluded question_keys & answer_keys from the latest 30 tournaments globally
-- (optionally excluding the currently active tournament ID when reading earlier-round history separately).
create or replace function public.get_tournament_excluded_items(
  p_limit_tournaments integer default 30,
  p_category text default null,
  p_exclude_tournament_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := greatest(1, least(30, coalesce(p_limit_tournaments, 30)));
  v_tournament_count integer := 0;
  v_question_keys jsonb := '[]'::jsonb;
  v_answer_keys jsonb := '[]'::jsonb;
  v_same_tournament_q jsonb := '[]'::jsonb;
  v_same_tournament_a jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then
    return jsonb_build_object(
      'tournament_count', 0,
      'window_size', v_limit,
      'question_keys', '[]'::jsonb,
      'answer_keys', '[]'::jsonb
    );
  end if;

  with recent_tournaments as (
    select u.tournament_id, max(u.created_at) as last_used
    from public.super_tournament_used_items u
    where p_exclude_tournament_id is null or u.tournament_id <> p_exclude_tournament_id
    group by u.tournament_id
    order by last_used desc
    limit v_limit
  )
  select
    count(distinct rt.tournament_id)::integer,
    coalesce((
      select jsonb_agg(distinct qk)
      from (
        select u2.question_key as qk
        from public.super_tournament_used_items u2
        join recent_tournaments rt2 on rt2.tournament_id = u2.tournament_id
        where u2.question_key <> ''
      ) qsub
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(distinct ak)
      from (
        select u3.answer_key as ak
        from public.super_tournament_used_items u3
        join recent_tournaments rt3 on rt3.tournament_id = u3.tournament_id
        where u3.answer_key <> ''
      ) asub
    ), '[]'::jsonb)
  into v_tournament_count, v_question_keys, v_answer_keys
  from recent_tournaments rt;

  -- Also include items ALREADY played in earlier rounds of THIS same tournament
  if p_exclude_tournament_id is not null then
    select
      coalesce(jsonb_agg(distinct question_key) filter (where question_key <> ''), '[]'::jsonb),
      coalesce(jsonb_agg(distinct answer_key) filter (where answer_key <> ''), '[]'::jsonb)
    into v_same_tournament_q, v_same_tournament_a
    from public.super_tournament_used_items
    where tournament_id = p_exclude_tournament_id;

    v_question_keys := (
      select coalesce(jsonb_agg(distinct val), '[]'::jsonb)
      from (
        select jsonb_array_elements_text(v_question_keys) as val
        union
        select jsonb_array_elements_text(v_same_tournament_q) as val
      ) merged_q
    );

    v_answer_keys := (
      select coalesce(jsonb_agg(distinct val), '[]'::jsonb)
      from (
        select jsonb_array_elements_text(v_answer_keys) as val
        union
        select jsonb_array_elements_text(v_same_tournament_a) as val
      ) merged_a
    );
  end if;

  return jsonb_build_object(
    'tournament_count', v_tournament_count,
    'window_size', v_limit,
    'question_keys', v_question_keys,
    'answer_keys', v_answer_keys
  );
end;
$$;

grant execute on function public.get_tournament_excluded_items(integer, text, uuid) to authenticated;

-- Records normalized question_keys & answer_keys for a tournament round globally.
-- Keeps a clean rolling window of the most recent 30 tournaments (oldest expires only after tournament #30).
create or replace function public.record_tournament_used_items(
  p_tournament_id uuid,
  p_category text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cat text := coalesce(nullif(trim(p_category), ''), 'mixed');
  v_inserted integer := 0;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_tournament_id is null then raise exception 'invalid_tournament'; end if;
  if jsonb_typeof(p_items) <> 'array' then
    return jsonb_build_object('ok', false, 'inserted', 0);
  end if;

  insert into public.super_tournament_used_items (
    tournament_id, category_id, question_key, answer_key, created_by
  )
  select
    p_tournament_id,
    v_cat,
    lower(trim(left(coalesce(elem->>'question_key', ''), 180))),
    lower(trim(left(coalesce(elem->>'answer_key', ''), 140))),
    v_uid
  from jsonb_array_elements(p_items) as elem
  where coalesce(nullif(trim(elem->>'question_key'), ''), '') <> ''
     or coalesce(nullif(trim(elem->>'answer_key'), ''), '') <> ''
  on conflict (tournament_id, question_key, answer_key) do nothing;

  get diagnostics v_inserted = row_count;

  -- Prune strictly outside the 30 most recent tournaments so the table stays fast
  delete from public.super_tournament_used_items
  where tournament_id not in (
    select t.tournament_id
    from (
      select u.tournament_id, max(u.created_at) as last_used
      from public.super_tournament_used_items u
      group by u.tournament_id
      order by last_used desc
      limit 30
    ) t
  );

  return jsonb_build_object('ok', true, 'inserted', v_inserted);
end;
$$;

grant execute on function public.record_tournament_used_items(uuid, text, jsonb) to authenticated;
