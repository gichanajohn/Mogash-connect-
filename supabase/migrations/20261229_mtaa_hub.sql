-- Mtaa Hub — Local Kenyan Soko & Events (2026-12-29)
-- Safe, idempotent migration with strict RLS, atomic XP/Gem RPCs, and Founder Admin moderation.

-- 1. Feature flag entry in platform_feature_flags
CREATE TABLE IF NOT EXISTS public.platform_feature_flags (
  key text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT true,
  updated_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.platform_feature_flags (key, enabled)
VALUES ('mtaa_hub', true)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.get_mtaa_hub_enabled()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT enabled FROM public.platform_feature_flags WHERE key = 'mtaa_hub'),
    true
  );
$$;

GRANT EXECUTE ON FUNCTION public.get_mtaa_hub_enabled() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_mtaa_hub_enabled(p_enabled boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_next boolean := COALESCE(p_enabled, true);
BEGIN
  IF v_uid IS NULL OR NOT public.is_founder_email() THEN
    RAISE EXCEPTION 'forbidden_founder_only';
  END IF;

  INSERT INTO public.platform_feature_flags (key, enabled, updated_by, updated_at)
  VALUES ('mtaa_hub', v_next, v_uid, now())
  ON CONFLICT (key) DO UPDATE
  SET enabled = EXCLUDED.enabled,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at;

  IF to_regprocedure('public.admin_write_log(text,uuid,text)') IS NOT NULL THEN
    PERFORM public.admin_write_log(
      'toggle_mtaa_hub',
      NULL,
      CASE WHEN v_next THEN 'enabled' ELSE 'disabled' END
    );
  END IF;

  RETURN v_next;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_mtaa_hub_enabled(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_mtaa_hub_enabled(boolean) TO authenticated;

-- 2. Soko Listings
CREATE TABLE IF NOT EXISTS public.mtaa_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 90),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  price_kes integer NOT NULL DEFAULT 0 CHECK (price_kes >= 0 AND price_kes <= 50000000),
  negotiable boolean NOT NULL DEFAULT false,
  category text NOT NULL DEFAULT 'general',
  condition text NOT NULL DEFAULT 'new' CHECK (condition IN ('new', 'like_new', 'used', 'service')),
  county text NOT NULL DEFAULT 'Nairobi',
  estate text NOT NULL DEFAULT '' CHECK (char_length(estate) <= 80),
  image_url text NULL,
  image_alt text NULL,
  tags text[] NOT NULL DEFAULT '{}',
  vibe text NOT NULL DEFAULT 'clean' CHECK (vibe IN ('clean', 'sheng')),
  contact_note text NOT NULL DEFAULT '' CHECK (char_length(contact_note) <= 140),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_review', 'removed', 'sold')),
  ai_flag_reason text NULL,
  is_featured boolean NOT NULL DEFAULT false,
  featured_until timestamptz NULL,
  is_showcase boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mtaa_listings_feed
  ON public.mtaa_listings (status, county, is_featured DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mtaa_listings_owner
  ON public.mtaa_listings (user_id, created_at DESC);

ALTER TABLE public.mtaa_listings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read active or own mtaa listings" ON public.mtaa_listings;
CREATE POLICY "Read active or own mtaa listings"
  ON public.mtaa_listings
  FOR SELECT
  TO authenticated
  USING (status = 'active' OR auth.uid() = user_id OR public.is_founder_email());

DROP POLICY IF EXISTS "Insert own mtaa listings" ON public.mtaa_listings;
CREATE POLICY "Insert own mtaa listings"
  ON public.mtaa_listings
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND (
      public.is_founder_email()
      OR (
        is_featured = false
        AND featured_until IS NULL
        AND is_showcase = false
        AND status IN ('active', 'pending_review')
      )
    )
  );

DROP POLICY IF EXISTS "Update own mtaa listings" ON public.mtaa_listings;
CREATE POLICY "Update own mtaa listings"
  ON public.mtaa_listings
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id OR public.is_founder_email())
  WITH CHECK (auth.uid() = user_id OR public.is_founder_email());

DROP POLICY IF EXISTS "Delete own mtaa listings" ON public.mtaa_listings;
CREATE POLICY "Delete own mtaa listings"
  ON public.mtaa_listings
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id OR public.is_founder_email());

-- Prevent non-admin users from self-featuring or approving flagged listings on UPDATE
CREATE OR REPLACE FUNCTION public.guard_mtaa_listing_moderation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  NEW.updated_at := now();
  IF NOT public.is_founder_email() THEN
    NEW.is_featured := OLD.is_featured;
    NEW.featured_until := OLD.featured_until;
    NEW.is_showcase := OLD.is_showcase;
    IF OLD.status = 'pending_review' AND NEW.status = 'active' THEN
      NEW.status := 'pending_review';
    END IF;
    IF OLD.status = 'removed' THEN
      NEW.status := 'removed';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_mtaa_listing_moderation ON public.mtaa_listings;
CREATE TRIGGER trg_guard_mtaa_listing_moderation
  BEFORE UPDATE ON public.mtaa_listings
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_mtaa_listing_moderation();

-- 3. Local Events & Meetups
CREATE TABLE IF NOT EXISTS public.mtaa_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 90),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  category text NOT NULL DEFAULT 'hangout',
  county text NOT NULL DEFAULT 'Nairobi',
  venue text NOT NULL DEFAULT '' CHECK (char_length(venue) <= 120),
  starts_at timestamptz NOT NULL,
  entry_fee_kes integer NOT NULL DEFAULT 0 CHECK (entry_fee_kes >= 0 AND entry_fee_kes <= 500000),
  is_free boolean NOT NULL DEFAULT true,
  image_url text NULL,
  image_alt text NULL,
  tags text[] NOT NULL DEFAULT '{}',
  vibe text NOT NULL DEFAULT 'clean' CHECK (vibe IN ('clean', 'sheng')),
  rsvp_count integer NOT NULL DEFAULT 0 CHECK (rsvp_count >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_review', 'removed', 'ended')),
  ai_flag_reason text NULL,
  is_featured boolean NOT NULL DEFAULT false,
  featured_until timestamptz NULL,
  is_showcase boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mtaa_events_feed
  ON public.mtaa_events (status, county, is_featured DESC, starts_at ASC);
CREATE INDEX IF NOT EXISTS idx_mtaa_events_owner
  ON public.mtaa_events (user_id, created_at DESC);

ALTER TABLE public.mtaa_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read active or own mtaa events" ON public.mtaa_events;
CREATE POLICY "Read active or own mtaa events"
  ON public.mtaa_events
  FOR SELECT
  TO authenticated
  USING (status = 'active' OR auth.uid() = user_id OR public.is_founder_email());

DROP POLICY IF EXISTS "Insert own mtaa events" ON public.mtaa_events;
CREATE POLICY "Insert own mtaa events"
  ON public.mtaa_events
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND (
      public.is_founder_email()
      OR (
        is_featured = false
        AND featured_until IS NULL
        AND is_showcase = false
        AND rsvp_count = 0
        AND status IN ('active', 'pending_review')
      )
    )
  );

DROP POLICY IF EXISTS "Update own mtaa events" ON public.mtaa_events;
CREATE POLICY "Update own mtaa events"
  ON public.mtaa_events
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id OR public.is_founder_email())
  WITH CHECK (auth.uid() = user_id OR public.is_founder_email());

DROP POLICY IF EXISTS "Delete own mtaa events" ON public.mtaa_events;
CREATE POLICY "Delete own mtaa events"
  ON public.mtaa_events
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id OR public.is_founder_email());

CREATE OR REPLACE FUNCTION public.guard_mtaa_event_moderation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  NEW.updated_at := now();
  IF NOT public.is_founder_email() THEN
    NEW.is_featured := OLD.is_featured;
    NEW.featured_until := OLD.featured_until;
    NEW.is_showcase := OLD.is_showcase;
    NEW.rsvp_count := OLD.rsvp_count;
    IF OLD.status = 'pending_review' AND NEW.status = 'active' THEN
      NEW.status := 'pending_review';
    END IF;
    IF OLD.status = 'removed' THEN
      NEW.status := 'removed';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_mtaa_event_moderation ON public.mtaa_events;
CREATE TRIGGER trg_guard_mtaa_event_moderation
  BEFORE UPDATE ON public.mtaa_events
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_mtaa_event_moderation();

-- 4. Event RSVPs
CREATE TABLE IF NOT EXISTS public.mtaa_rsvps (
  event_id uuid NOT NULL REFERENCES public.mtaa_events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'going' CHECK (status IN ('going', 'interested')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);

ALTER TABLE public.mtaa_rsvps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read own or admin mtaa rsvps" ON public.mtaa_rsvps;
CREATE POLICY "Read own or admin mtaa rsvps"
  ON public.mtaa_rsvps
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_founder_email());

DROP POLICY IF EXISTS "Manage own mtaa rsvps" ON public.mtaa_rsvps;
CREATE POLICY "Manage own mtaa rsvps"
  ON public.mtaa_rsvps
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 5. Saved Bookmarks
CREATE TABLE IF NOT EXISTS public.mtaa_saved (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_type text NOT NULL CHECK (item_type IN ('listing', 'event')),
  item_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, item_type, item_id)
);

ALTER TABLE public.mtaa_saved ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Manage own mtaa saved" ON public.mtaa_saved;
CREATE POLICY "Manage own mtaa saved"
  ON public.mtaa_saved
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 6. Moderation Reports
CREATE TABLE IF NOT EXISTS public.mtaa_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_type text NOT NULL CHECK (item_type IN ('listing', 'event')),
  item_id uuid NOT NULL,
  reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 2 AND 100),
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mtaa_reports_status
  ON public.mtaa_reports (status, created_at DESC);

ALTER TABLE public.mtaa_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users submit mtaa reports" ON public.mtaa_reports;
CREATE POLICY "Users submit mtaa reports"
  ON public.mtaa_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = reporter_id AND status = 'open');

DROP POLICY IF EXISTS "Admin reads and updates mtaa reports" ON public.mtaa_reports;
CREATE POLICY "Admin reads and updates mtaa reports"
  ON public.mtaa_reports
  FOR SELECT
  TO authenticated
  USING (public.is_founder_email() OR auth.uid() = reporter_id);

DROP POLICY IF EXISTS "Admin resolves mtaa reports" ON public.mtaa_reports;
CREATE POLICY "Admin resolves mtaa reports"
  ON public.mtaa_reports
  FOR UPDATE
  TO authenticated
  USING (public.is_founder_email())
  WITH CHECK (public.is_founder_email());

-- 7. Mtaa Streaks & Weekly Reward Caps
CREATE TABLE IF NOT EXISTS public.mtaa_streaks (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  current_streak integer NOT NULL DEFAULT 0,
  best_streak integer NOT NULL DEFAULT 0,
  last_active_day date NULL,
  weekly_xp_posts integer NOT NULL DEFAULT 0,
  weekly_xp_reset_day date NULL,
  daily_rsvp_xp_day date NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mtaa_streaks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read own mtaa streak" ON public.mtaa_streaks;
CREATE POLICY "Read own mtaa streak"
  ON public.mtaa_streaks
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_founder_email());

-- Helper to get current Kenya (EAT) date
CREATE OR REPLACE FUNCTION public.mtaa_today_eat()
RETURNS date
LANGUAGE sql
STABLE
AS $$
  SELECT (now() AT TIME ZONE 'Africa/Nairobi')::date;
$$;

-- 8. Atomic Streak Activity Tracker
CREATE OR REPLACE FUNCTION public.record_mtaa_activity()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := public.mtaa_today_eat();
  v_row public.mtaa_streaks%ROWTYPE;
  v_next_streak integer := 1;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  INSERT INTO public.mtaa_streaks (user_id, current_streak, best_streak, last_active_day, updated_at)
  VALUES (v_uid, 0, 0, NULL, now())
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_row FROM public.mtaa_streaks WHERE user_id = v_uid FOR UPDATE;

  IF v_row.last_active_day = v_today THEN
    RETURN jsonb_build_object(
      'current_streak', v_row.current_streak,
      'best_streak', v_row.best_streak,
      'last_active_day', v_row.last_active_day
    );
  END IF;

  IF v_row.last_active_day = v_today - 1 THEN
    v_next_streak := GREATEST(1, v_row.current_streak + 1);
  ELSE
    v_next_streak := 1;
  END IF;

  UPDATE public.mtaa_streaks
  SET current_streak = v_next_streak,
      best_streak = GREATEST(v_row.best_streak, v_next_streak),
      last_active_day = v_today,
      updated_at = now()
  WHERE user_id = v_uid;

  RETURN jsonb_build_object(
    'current_streak', v_next_streak,
    'best_streak', GREATEST(v_row.best_streak, v_next_streak),
    'last_active_day', v_today
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_mtaa_activity() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_mtaa_activity() TO authenticated;

-- 9. Atomic Capped Posting XP (+40 XP, max 3/week)
CREATE OR REPLACE FUNCTION public.claim_mtaa_post_xp()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := public.mtaa_today_eat();
  v_row public.mtaa_streaks%ROWTYPE;
  v_awarded integer := 0;
  v_posts integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  INSERT INTO public.mtaa_streaks (user_id, weekly_xp_posts, weekly_xp_reset_day, updated_at)
  VALUES (v_uid, 0, v_today, now())
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_row FROM public.mtaa_streaks WHERE user_id = v_uid FOR UPDATE;

  IF v_row.weekly_xp_reset_day IS NULL OR (v_today - v_row.weekly_xp_reset_day) >= 7 THEN
    v_posts := 0;
    UPDATE public.mtaa_streaks
    SET weekly_xp_posts = 0, weekly_xp_reset_day = v_today
    WHERE user_id = v_uid;
  ELSE
    v_posts := v_row.weekly_xp_posts;
  END IF;

  IF v_posts < 3 THEN
    v_awarded := 40;
    UPDATE public.mtaa_streaks
    SET weekly_xp_posts = v_posts + 1,
        updated_at = now()
    WHERE user_id = v_uid;

    UPDATE public.profiles
    SET xp = GREATEST(0, COALESCE(xp, 0) + v_awarded)
    WHERE id = v_uid;
  END IF;

  PERFORM public.record_mtaa_activity();

  RETURN jsonb_build_object(
    'xp_awarded', v_awarded,
    'weekly_posts_rewarded', LEAST(3, v_posts + CASE WHEN v_awarded > 0 THEN 1 ELSE 0 END)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_mtaa_post_xp() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_mtaa_post_xp() TO authenticated;

-- 10. Atomic RSVP Toggle (+15 XP once per EAT day on first "going")
CREATE OR REPLACE FUNCTION public.toggle_mtaa_rsvp(p_event_id uuid, p_status text DEFAULT 'going')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := public.mtaa_today_eat();
  v_status text := CASE WHEN p_status = 'interested' THEN 'interested' ELSE 'going' END;
  v_existing text;
  v_next_status text := NULL;
  v_count integer := 0;
  v_xp_awarded integer := 0;
  v_last_rsvp_day date;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.mtaa_events WHERE id = p_event_id AND status = 'active') THEN
    RAISE EXCEPTION 'event_not_found';
  END IF;

  SELECT status INTO v_existing
  FROM public.mtaa_rsvps
  WHERE event_id = p_event_id AND user_id = v_uid;

  IF v_existing = v_status THEN
    DELETE FROM public.mtaa_rsvps WHERE event_id = p_event_id AND user_id = v_uid;
    v_next_status := NULL;
  ELSE
    INSERT INTO public.mtaa_rsvps (event_id, user_id, status)
    VALUES (p_event_id, v_uid, v_status)
    ON CONFLICT (event_id, user_id) DO UPDATE SET status = EXCLUDED.status;
    v_next_status := v_status;
  END IF;

  SELECT COUNT(*)::integer INTO v_count
  FROM public.mtaa_rsvps
  WHERE event_id = p_event_id;

  UPDATE public.mtaa_events
  SET rsvp_count = v_count, updated_at = now()
  WHERE id = p_event_id;

  IF v_next_status = 'going' THEN
    INSERT INTO public.mtaa_streaks (user_id, updated_at)
    VALUES (v_uid, now())
    ON CONFLICT (user_id) DO NOTHING;

    SELECT daily_rsvp_xp_day INTO v_last_rsvp_day
    FROM public.mtaa_streaks
    WHERE user_id = v_uid FOR UPDATE;

    IF v_last_rsvp_day IS DISTINCT FROM v_today THEN
      v_xp_awarded := 15;
      UPDATE public.mtaa_streaks SET daily_rsvp_xp_day = v_today WHERE user_id = v_uid;
      UPDATE public.profiles SET xp = GREATEST(0, COALESCE(xp, 0) + v_xp_awarded) WHERE id = v_uid;
    END IF;
    PERFORM public.record_mtaa_activity();
  END IF;

  RETURN jsonb_build_object(
    'rsvp_status', v_next_status,
    'rsvp_count', v_count,
    'xp_awarded', v_xp_awarded
  );
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_mtaa_rsvp(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.toggle_mtaa_rsvp(uuid, text) TO authenticated;

-- 11. Atomic Gem Boost (25 Gems -> 24h Featured Spotlight)
CREATE OR REPLACE FUNCTION public.boost_mtaa_item(p_item_type text, p_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cost integer := 25;
  v_balance integer;
  v_until timestamptz := now() + interval '24 hours';
  v_updated integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  IF p_item_type = 'listing' THEN
    SELECT COUNT(*)::integer INTO v_updated
    FROM public.mtaa_listings
    WHERE id = p_item_id AND user_id = v_uid AND status = 'active';
  ELSIF p_item_type = 'event' THEN
    SELECT COUNT(*)::integer INTO v_updated
    FROM public.mtaa_events
    WHERE id = p_item_id AND user_id = v_uid AND status = 'active';
  ELSE
    RAISE EXCEPTION 'invalid_item_type';
  END IF;

  IF v_updated = 0 THEN
    RAISE EXCEPTION 'item_not_found_or_not_active';
  END IF;

  IF to_regclass('public.wallets') IS NULL THEN
    RAISE EXCEPTION 'wallet_unavailable';
  END IF;

  INSERT INTO public.wallets (user_id, gems)
  VALUES (v_uid, 0)
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.wallets
  SET gems = gems - v_cost
  WHERE user_id = v_uid AND gems >= v_cost
  RETURNING gems INTO v_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'insufficient_gems';
  END IF;

  IF to_regclass('public.gem_ledger') IS NOT NULL THEN
    INSERT INTO public.gem_ledger (user_id, amount, reason)
    VALUES (v_uid, -v_cost, 'mtaa_boost_' || p_item_type);
  END IF;

  IF p_item_type = 'listing' THEN
    UPDATE public.mtaa_listings
    SET is_featured = true, featured_until = v_until, updated_at = now()
    WHERE id = p_item_id;
  ELSE
    UPDATE public.mtaa_events
    SET is_featured = true, featured_until = v_until, updated_at = now()
    WHERE id = p_item_id;
  END IF;

  RETURN jsonb_build_object(
    'gems_balance', v_balance,
    'featured_until', v_until
  );
END;
$$;

REVOKE ALL ON FUNCTION public.boost_mtaa_item(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.boost_mtaa_item(text, uuid) TO authenticated;

-- 12. Founder Admin Moderation RPC
CREATE OR REPLACE FUNCTION public.admin_moderate_mtaa_item(
  p_item_type text,
  p_item_id uuid,
  p_action text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_action text := lower(trim(COALESCE(p_action, '')));
BEGIN
  IF v_uid IS NULL OR NOT public.is_founder_email() THEN
    RAISE EXCEPTION 'forbidden_founder_only';
  END IF;

  IF p_item_type = 'listing' THEN
    IF v_action = 'approve' THEN
      UPDATE public.mtaa_listings SET status = 'active', ai_flag_reason = NULL, updated_at = now() WHERE id = p_item_id;
    ELSIF v_action = 'hold' THEN
      UPDATE public.mtaa_listings SET status = 'pending_review', ai_flag_reason = COALESCE(NULLIF(trim(p_note), ''), ai_flag_reason, 'Held by admin'), updated_at = now() WHERE id = p_item_id;
    ELSIF v_action = 'remove' THEN
      UPDATE public.mtaa_listings SET status = 'removed', is_featured = false, updated_at = now() WHERE id = p_item_id;
    ELSIF v_action = 'feature' THEN
      UPDATE public.mtaa_listings SET is_featured = true, featured_until = now() + interval '7 days', updated_at = now() WHERE id = p_item_id;
    ELSIF v_action = 'unfeature' THEN
      UPDATE public.mtaa_listings SET is_featured = false, featured_until = NULL, updated_at = now() WHERE id = p_item_id;
    ELSE
      RAISE EXCEPTION 'invalid_action';
    END IF;
  ELSIF p_item_type = 'event' THEN
    IF v_action = 'approve' THEN
      UPDATE public.mtaa_events SET status = 'active', ai_flag_reason = NULL, updated_at = now() WHERE id = p_item_id;
    ELSIF v_action = 'hold' THEN
      UPDATE public.mtaa_events SET status = 'pending_review', ai_flag_reason = COALESCE(NULLIF(trim(p_note), ''), ai_flag_reason, 'Held by admin'), updated_at = now() WHERE id = p_item_id;
    ELSIF v_action = 'remove' THEN
      UPDATE public.mtaa_events SET status = 'removed', is_featured = false, updated_at = now() WHERE id = p_item_id;
    ELSIF v_action = 'feature' THEN
      UPDATE public.mtaa_events SET is_featured = true, featured_until = now() + interval '7 days', updated_at = now() WHERE id = p_item_id;
    ELSIF v_action = 'unfeature' THEN
      UPDATE public.mtaa_events SET is_featured = false, featured_until = NULL, updated_at = now() WHERE id = p_item_id;
    ELSE
      RAISE EXCEPTION 'invalid_action';
    END IF;
  ELSE
    RAISE EXCEPTION 'invalid_item_type';
  END IF;

  IF v_action IN ('approve', 'remove') THEN
    UPDATE public.mtaa_reports
    SET status = 'resolved'
    WHERE item_type = p_item_type AND item_id = p_item_id AND status = 'open';
  END IF;

  IF to_regprocedure('public.admin_write_log(text,uuid,text)') IS NOT NULL THEN
    PERFORM public.admin_write_log(
      'mtaa_' || v_action,
      p_item_id,
      p_item_type || COALESCE(' · ' || NULLIF(trim(p_note), ''), '')
    );
  END IF;

  RETURN jsonb_build_object('ok', true, 'action', v_action);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_mtaa_item(text, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_moderate_mtaa_item(text, uuid, text, text) TO authenticated;
