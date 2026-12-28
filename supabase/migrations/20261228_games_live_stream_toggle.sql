-- Global Admin Switch for Live Streaming inside Games (2026-12-28)
-- Lets the Founder Admin turn Live Stream ON or OFF across all games at any time.
-- Safe & Idempotent.

CREATE TABLE IF NOT EXISTS public.platform_feature_flags (
  key text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT true,
  updated_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.platform_feature_flags (key, enabled)
VALUES ('games_live_stream', true)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.platform_feature_flags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read platform feature flags" ON public.platform_feature_flags;
CREATE POLICY "Public read platform feature flags"
  ON public.platform_feature_flags
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Founder write platform feature flags" ON public.platform_feature_flags;
CREATE POLICY "Founder write platform feature flags"
  ON public.platform_feature_flags
  FOR ALL
  TO authenticated
  USING (public.is_founder_email())
  WITH CHECK (public.is_founder_email());

CREATE OR REPLACE FUNCTION public.get_games_live_stream_enabled()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT enabled FROM public.platform_feature_flags WHERE key = 'games_live_stream'),
    true
  );
$$;

GRANT EXECUTE ON FUNCTION public.get_games_live_stream_enabled() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_games_live_stream(p_enabled boolean)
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
  VALUES ('games_live_stream', v_next, v_uid, now())
  ON CONFLICT (key) DO UPDATE
  SET enabled = EXCLUDED.enabled,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at;

  IF to_regprocedure('public.admin_write_log(text,uuid,text)') IS NOT NULL THEN
    PERFORM public.admin_write_log(
      'toggle_games_live_stream',
      NULL,
      CASE WHEN v_next THEN 'enabled' ELSE 'disabled' END
    );
  END IF;

  RETURN v_next;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_games_live_stream(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_games_live_stream(boolean) TO authenticated;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.platform_feature_flags;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN OTHERS THEN NULL;
END $$;
