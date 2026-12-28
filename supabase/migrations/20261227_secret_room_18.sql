-- ============================================================================
-- Theophilux Connect — Secret Room 18+ (Unrestricted Private Chill Lounge)
-- Strict server-side 18+ verification, anonymous alias protection,
-- multi-media posts, in-room link/video metadata, live chill chat, & bookmarks.
-- Completely isolated from public posts, explore, and notifications.
-- Safe to run multiple times (idempotent).
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Server-side 18+ check helper (reads profiles.date_of_birth & ban status)
create or replace function public.is_verified_adult(p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = p_uid
      and coalesce(p.is_banned, false) = false
      and p.date_of_birth is not null
      and extract(year from age(current_date, p.date_of_birth)) >= 18
  );
$$;

grant execute on function public.is_verified_adult(uuid) to authenticated;

-- Optional helper if a member hasn't saved their DOB yet (verifies >= 18 and <= 120)
create or replace function public.verify_my_adult_dob(p_dob date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_existing_dob date;
  v_age integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_dob is null or p_dob > current_date or p_dob < date '1905-01-01' then
    raise exception 'invalid_dob';
  end if;

  select date_of_birth into v_existing_dob
  from public.profiles
  where id = v_uid;

  if v_existing_dob is not null then
    v_age := floor(extract(year from age(current_date, v_existing_dob)))::integer;
    if v_age < 18 then
      raise exception 'must_be_18_plus';
    end if;
    return jsonb_build_object('ok', true, 'age', v_age, 'already_verified', true);
  end if;

  v_age := floor(extract(year from age(current_date, p_dob)))::integer;
  if v_age > 120 then
    raise exception 'invalid_dob';
  end if;
  if v_age < 18 then
    -- Record the declared underage birth date and commit (do not raise, which would roll back)
    update public.profiles
    set date_of_birth = p_dob
    where id = v_uid and date_of_birth is null;
    return jsonb_build_object('ok', false, 'error', 'must_be_18_plus', 'age', v_age);
  end if;

  update public.profiles
  set date_of_birth = p_dob
  where id = v_uid and date_of_birth is null;

  return jsonb_build_object('ok', true, 'age', v_age);
end;
$$;

grant execute on function public.verify_my_adult_dob(date) to authenticated;

-- 2. Secret Room Posts (zero posting restrictions: long text, multiple media, links, audio, anon alias)
create table if not exists public.secret_room_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mood text not null default 'chill',
  body text not null default '',
  media_items jsonb not null default '[]'::jsonb,
  links jsonb not null default '[]'::jsonb,
  is_anonymous boolean not null default false,
  alias_name text,
  comments_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_secret_posts_created_at
  on public.secret_room_posts (created_at desc);

create index if not exists idx_secret_posts_mood
  on public.secret_room_posts (mood, created_at desc);

alter table public.secret_room_posts enable row level security;

drop policy if exists "secret_posts_adult_select" on public.secret_room_posts;
create policy "secret_posts_adult_select"
  on public.secret_room_posts for select
  to authenticated
  using (public.is_verified_adult(auth.uid()));

drop policy if exists "secret_posts_adult_insert" on public.secret_room_posts;
create policy "secret_posts_adult_insert"
  on public.secret_room_posts for insert
  to authenticated
  with check (auth.uid() = user_id and public.is_verified_adult(auth.uid()));

drop policy if exists "secret_posts_owner_delete" on public.secret_room_posts;
create policy "secret_posts_owner_delete"
  on public.secret_room_posts for delete
  to authenticated
  using (auth.uid() = user_id and public.is_verified_adult(auth.uid()));

-- 3. Reactions
create table if not exists public.secret_room_reactions (
  post_id uuid not null references public.secret_room_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null default '🔥',
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

alter table public.secret_room_reactions enable row level security;

drop policy if exists "secret_reactions_adult_select" on public.secret_room_reactions;
create policy "secret_reactions_adult_select"
  on public.secret_room_reactions for select
  to authenticated
  using (public.is_verified_adult(auth.uid()));

drop policy if exists "secret_reactions_adult_insert" on public.secret_room_reactions;
create policy "secret_reactions_adult_insert"
  on public.secret_room_reactions for insert
  to authenticated
  with check (auth.uid() = user_id and public.is_verified_adult(auth.uid()));

drop policy if exists "secret_reactions_adult_update" on public.secret_room_reactions;
create policy "secret_reactions_adult_update"
  on public.secret_room_reactions for update
  to authenticated
  using (auth.uid() = user_id and public.is_verified_adult(auth.uid()));

drop policy if exists "secret_reactions_adult_delete" on public.secret_room_reactions;
create policy "secret_reactions_adult_delete"
  on public.secret_room_reactions for delete
  to authenticated
  using (auth.uid() = user_id and public.is_verified_adult(auth.uid()));

-- 4. Comments
create table if not exists public.secret_room_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.secret_room_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  is_anonymous boolean not null default false,
  alias_name text,
  created_at timestamptz not null default now()
);

create index if not exists idx_secret_comments_post
  on public.secret_room_comments (post_id, created_at asc);

alter table public.secret_room_comments enable row level security;

drop policy if exists "secret_comments_adult_select" on public.secret_room_comments;
create policy "secret_comments_adult_select"
  on public.secret_room_comments for select
  to authenticated
  using (public.is_verified_adult(auth.uid()));

drop policy if exists "secret_comments_adult_insert" on public.secret_room_comments;
create policy "secret_comments_adult_insert"
  on public.secret_room_comments for insert
  to authenticated
  with check (auth.uid() = user_id and public.is_verified_adult(auth.uid()));

drop policy if exists "secret_comments_owner_delete" on public.secret_room_comments;
create policy "secret_comments_owner_delete"
  on public.secret_room_comments for delete
  to authenticated
  using (auth.uid() = user_id and public.is_verified_adult(auth.uid()));

-- Trigger to maintain comments_count cleanly
create or replace function public.sync_secret_post_comment_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update public.secret_room_posts
    set comments_count = comments_count + 1
    where id = new.post_id;
  elsif tg_op = 'DELETE' then
    update public.secret_room_posts
    set comments_count = greatest(0, comments_count - 1)
    where id = old.post_id;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_secret_comment_count on public.secret_room_comments;
create trigger trg_secret_comment_count
  after insert or delete on public.secret_room_comments
  for each row execute function public.sync_secret_post_comment_count();

-- 5. Bookmarks (Saved posts privately inside Secret Room)
create table if not exists public.secret_room_bookmarks (
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.secret_room_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

alter table public.secret_room_bookmarks enable row level security;

drop policy if exists "secret_bookmarks_own" on public.secret_room_bookmarks;
create policy "secret_bookmarks_own"
  on public.secret_room_bookmarks for all
  to authenticated
  using (auth.uid() = user_id and public.is_verified_adult(auth.uid()))
  with check (auth.uid() = user_id and public.is_verified_adult(auth.uid()));

-- 6. Live Chill Chat inside Secret Room
create table if not exists public.secret_room_chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null default '',
  media_url text,
  media_kind text,
  link_preview jsonb,
  is_anonymous boolean not null default false,
  alias_name text,
  created_at timestamptz not null default now()
);

create index if not exists idx_secret_chat_created
  on public.secret_room_chat_messages (created_at desc);

alter table public.secret_room_chat_messages enable row level security;

drop policy if exists "secret_chat_adult_select" on public.secret_room_chat_messages;
create policy "secret_chat_adult_select"
  on public.secret_room_chat_messages for select
  to authenticated
  using (public.is_verified_adult(auth.uid()));

drop policy if exists "secret_chat_adult_insert" on public.secret_room_chat_messages;
create policy "secret_chat_adult_insert"
  on public.secret_room_chat_messages for insert
  to authenticated
  with check (auth.uid() = user_id and public.is_verified_adult(auth.uid()));

drop policy if exists "secret_chat_owner_delete" on public.secret_room_chat_messages;
create policy "secret_chat_owner_delete"
  on public.secret_room_chat_messages for delete
  to authenticated
  using (auth.uid() = user_id and public.is_verified_adult(auth.uid()));

-- 7. Privacy-preserving Feed RPC (masks identity when is_anonymous = true)
drop function if exists public.get_secret_room_feed(text, integer, integer);
create or replace function public.get_secret_room_feed(
  p_mood text default 'all',
  p_limit integer default 40,
  p_offset integer default 0
)
returns table (
  id uuid,
  is_mine boolean,
  author_name text,
  author_username text,
  author_avatar text,
  author_verified boolean,
  is_anonymous boolean,
  mood text,
  body text,
  media_items jsonb,
  links jsonb,
  comments_count integer,
  reactions_summary jsonb,
  my_reaction text,
  is_bookmarked boolean,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not public.is_verified_adult(v_uid) then raise exception 'adult_only'; end if;

  return query
  select
    sp.id,
    (sp.user_id = v_uid) as is_mine,
    case
      when sp.is_anonymous then coalesce(nullif(trim(sp.alias_name), ''), 'Midnight Guest')::text
      else coalesce(nullif(trim(pr.display_name), ''), pr.username, 'Member')::text
    end as author_name,
    case
      when sp.is_anonymous then 'incognito'::text
      else coalesce(pr.username, 'member')::text
    end as author_username,
    case
      when sp.is_anonymous then null::text
      else pr.avatar_url::text
    end as author_avatar,
    case
      when sp.is_anonymous then false
      else coalesce(pr.is_verified, false)
    end as author_verified,
    sp.is_anonymous,
    sp.mood,
    sp.body,
    sp.media_items,
    sp.links,
    sp.comments_count,
    coalesce((
      select jsonb_object_agg(r_grp.emoji, r_grp.cnt)
      from (
        select sr.emoji, count(*)::integer as cnt
        from public.secret_room_reactions sr
        where sr.post_id = sp.id
        group by sr.emoji
      ) r_grp
    ), '{}'::jsonb) as reactions_summary,
    (
      select sr_me.emoji
      from public.secret_room_reactions sr_me
      where sr_me.post_id = sp.id and sr_me.user_id = v_uid
      limit 1
    ) as my_reaction,
    exists (
      select 1 from public.secret_room_bookmarks sb
      where sb.post_id = sp.id and sb.user_id = v_uid
    ) as is_bookmarked,
    sp.created_at
  from public.secret_room_posts sp
  join public.profiles pr on pr.id = sp.user_id
  where coalesce(pr.is_banned, false) = false
    and (
      p_mood = 'all'
      or (p_mood = 'saved' and exists (
        select 1 from public.secret_room_bookmarks sb2
        where sb2.post_id = sp.id and sb2.user_id = v_uid
      ))
      or sp.mood = p_mood
    )
  order by sp.created_at desc
  limit greatest(1, least(coalesce(p_limit, 40), 80))
  offset greatest(0, coalesce(p_offset, 0));
end;
$$;

grant execute on function public.get_secret_room_feed(text, integer, integer) to authenticated;

-- 8. Privacy-preserving Comments RPC
drop function if exists public.get_secret_post_comments(uuid);
create or replace function public.get_secret_post_comments(p_post_id uuid)
returns table (
  id uuid,
  post_id uuid,
  is_mine boolean,
  author_name text,
  author_username text,
  author_avatar text,
  is_anonymous boolean,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not public.is_verified_adult(v_uid) then raise exception 'adult_only'; end if;

  return query
  select
    sc.id,
    sc.post_id,
    (sc.user_id = v_uid) as is_mine,
    case
      when sc.is_anonymous then coalesce(nullif(trim(sc.alias_name), ''), 'Midnight Guest')::text
      else coalesce(nullif(trim(pr.display_name), ''), pr.username, 'Member')::text
    end as author_name,
    case
      when sc.is_anonymous then 'incognito'::text
      else coalesce(pr.username, 'member')::text
    end as author_username,
    case
      when sc.is_anonymous then null::text
      else pr.avatar_url::text
    end as author_avatar,
    sc.is_anonymous,
    sc.body,
    sc.created_at
  from public.secret_room_comments sc
  join public.profiles pr on pr.id = sc.user_id
  where sc.post_id = p_post_id
    and coalesce(pr.is_banned, false) = false
  order by sc.created_at asc
  limit 120;
end;
$$;

grant execute on function public.get_secret_post_comments(uuid) to authenticated;

-- 9. Privacy-preserving Live Chill Chat RPC
drop function if exists public.get_secret_room_chat(integer);
create or replace function public.get_secret_room_chat(p_limit integer default 80)
returns table (
  id uuid,
  is_mine boolean,
  author_name text,
  author_username text,
  author_avatar text,
  is_anonymous boolean,
  body text,
  media_url text,
  media_kind text,
  link_preview jsonb,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not public.is_verified_adult(v_uid) then raise exception 'adult_only'; end if;

  return query
  select * from (
    select
      cm.id,
      (cm.user_id = v_uid) as is_mine,
      case
        when cm.is_anonymous then coalesce(nullif(trim(cm.alias_name), ''), 'Midnight Guest')::text
        else coalesce(nullif(trim(pr.display_name), ''), pr.username, 'Member')::text
      end as author_name,
      case
        when cm.is_anonymous then 'incognito'::text
        else coalesce(pr.username, 'member')::text
      end as author_username,
      case
        when cm.is_anonymous then null::text
        else pr.avatar_url::text
      end as author_avatar,
      cm.is_anonymous,
      cm.body,
      cm.media_url,
      cm.media_kind,
      cm.link_preview,
      cm.created_at
    from public.secret_room_chat_messages cm
    join public.profiles pr on pr.id = cm.user_id
    where coalesce(pr.is_banned, false) = false
    order by cm.created_at desc
    limit greatest(1, least(coalesce(p_limit, 80), 150))
  ) sub
  order by sub.created_at asc;
end;
$$;

grant execute on function public.get_secret_room_chat(integer) to authenticated;

-- Enable realtime updates inside the Secret Room
do $$
begin
  alter publication supabase_realtime add table public.secret_room_posts;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.secret_room_chat_messages;
exception when duplicate_object then null;
end $$;
