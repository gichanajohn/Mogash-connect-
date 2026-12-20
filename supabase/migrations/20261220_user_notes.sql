-- Instagram-Style 24-Hour Notes visible to followers (with optional song clip)
CREATE TABLE IF NOT EXISTS public.user_notes (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  text text NOT NULL DEFAULT '' CHECK (char_length(text) <= 60),
  song_id text,
  song_title text,
  song_artist text,
  song_artwork text,
  song_preview_url text,
  song_start_sec numeric DEFAULT 0,
  audience text NOT NULL DEFAULT 'everyone' CHECK (audience IN ('everyone', 'close_friends')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')
);

CREATE INDEX IF NOT EXISTS user_notes_expires_idx
  ON public.user_notes (expires_at DESC);

ALTER TABLE public.user_notes ENABLE ROW LEVEL SECURITY;

-- Anyone signed in can view their own note, public/followers notes, or mutual close-friends notes
DROP POLICY IF EXISTS "user_notes_select_active" ON public.user_notes;
CREATE POLICY "user_notes_select_active"
  ON public.user_notes
  FOR SELECT
  TO authenticated
  USING (
    expires_at > now()
    AND (
      user_id = auth.uid()
      OR audience = 'everyone'
      OR EXISTS (
        SELECT 1
        FROM public.follows f1
        JOIN public.follows f2
          ON f2.follower_id = f1.following_id
         AND f2.following_id = f1.follower_id
        WHERE f1.follower_id = auth.uid()
          AND f1.following_id = user_notes.user_id
      )
    )
  );

DROP POLICY IF EXISTS "user_notes_upsert_own" ON public.user_notes;
CREATE POLICY "user_notes_upsert_own"
  ON public.user_notes
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "user_notes_update_own" ON public.user_notes;
CREATE POLICY "user_notes_update_own"
  ON public.user_notes
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "user_notes_delete_own" ON public.user_notes;
CREATE POLICY "user_notes_delete_own"
  ON public.user_notes
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- Enable Realtime updates when available
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.user_notes;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END IF;
END $$;
