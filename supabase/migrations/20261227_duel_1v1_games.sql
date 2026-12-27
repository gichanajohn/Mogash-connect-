-- =====================================================================
-- Theophilux Connect — Live 1v1 Friend Duels (Imposter Word + Song Clip)
-- Strictly 2 players per room, idempotent moves, ms speed scoring, H2H
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.duel_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  game_kind TEXT NOT NULL CHECK (game_kind IN ('imposter', 'song_clip')),
  pack_key TEXT NOT NULL DEFAULT 'mixed',
  host_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  guest_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  host_ready BOOLEAN NOT NULL DEFAULT FALSE,
  guest_ready BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'countdown', 'active', 'reveal', 'finished', 'abandoned')),
  current_round INT NOT NULL DEFAULT 1,
  total_rounds INT NOT NULL DEFAULT 5,
  round_phase TEXT NOT NULL DEFAULT 'clues'
    CHECK (round_phase IN ('clues', 'decision', 'audio', 'reveal')),
  payload_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  countdown_ends_at TIMESTAMPTZ,
  round_started_at TIMESTAMPTZ,
  round_ends_at TIMESTAMPTZ,
  host_total_pts INT NOT NULL DEFAULT 0,
  guest_total_pts INT NOT NULL DEFAULT 0,
  host_total_ms INT NOT NULL DEFAULT 0,
  guest_total_ms INT NOT NULL DEFAULT 0,
  host_streak INT NOT NULL DEFAULT 0,
  guest_streak INT NOT NULL DEFAULT 0,
  winner_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  rematch_room_id UUID REFERENCES public.duel_rooms(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_duel_rooms_code ON public.duel_rooms (upper(code));
CREATE INDEX IF NOT EXISTS idx_duel_rooms_players ON public.duel_rooms (host_id, guest_id, status);
CREATE INDEX IF NOT EXISTS idx_duel_rooms_finished_pair ON public.duel_rooms (status, host_id, guest_id);

CREATE TABLE IF NOT EXISTS public.duel_round_moves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.duel_rooms(id) ON DELETE CASCADE,
  round_number INT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  clues JSONB NOT NULL DEFAULT '[]'::jsonb,
  picked_option TEXT,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  wrong_attempts INT NOT NULL DEFAULT 0,
  response_ms INT NOT NULL DEFAULT 0,
  points_awarded INT NOT NULL DEFAULT 0,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (room_id, round_number, user_id)
);

CREATE INDEX IF NOT EXISTS idx_duel_moves_room_round ON public.duel_round_moves (room_id, round_number);

-- Enable Row Level Security (only the 2 room participants can read their room)
ALTER TABLE public.duel_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duel_round_moves ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "duel_rooms_select_participants" ON public.duel_rooms;
CREATE POLICY "duel_rooms_select_participants"
  ON public.duel_rooms
  FOR SELECT
  TO authenticated
  USING (auth.uid() = host_id OR auth.uid() = guest_id OR (status = 'waiting' AND guest_id IS NULL));

DROP POLICY IF EXISTS "duel_moves_select_participants" ON public.duel_round_moves;
CREATE POLICY "duel_moves_select_participants"
  ON public.duel_round_moves
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.duel_rooms r
      WHERE r.id = duel_round_moves.room_id
        AND (r.host_id = auth.uid() OR r.guest_id = auth.uid())
    )
  );

-- Direct client writes go through SECURITY DEFINER RPCs for atomic 1v1 enforcement
DROP POLICY IF EXISTS "duel_rooms_no_direct_write" ON public.duel_rooms;
DROP POLICY IF EXISTS "duel_moves_no_direct_write" ON public.duel_round_moves;

-- Helper: generate uppercase 6-char room code without confusing characters
CREATE OR REPLACE FUNCTION public.generate_duel_code()
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  chars CONSTANT TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code_out TEXT := '';
  i INT;
  exists_row BOOLEAN;
BEGIN
  LOOP
    code_out := '';
    FOR i IN 1..6 LOOP
      code_out := code_out || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    END LOOP;
    SELECT EXISTS(SELECT 1 FROM public.duel_rooms WHERE upper(code) = code_out) INTO exists_row;
    EXIT WHEN NOT exists_row;
  END LOOP;
  RETURN code_out;
END;
$$;

-- 1. Create a new 1v1 duel room
CREATE OR REPLACE FUNCTION public.create_duel_room(
  p_game_kind TEXT,
  p_pack_key TEXT,
  p_total_rounds INT,
  p_payload_json JSONB
)
RETURNS public.duel_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_rounds INT;
  v_room public.duel_rooms;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_game_kind NOT IN ('imposter', 'song_clip') THEN
    RAISE EXCEPTION 'Invalid game kind';
  END IF;

  v_rounds := GREATEST(3, LEAST(10, COALESCE(p_total_rounds, CASE WHEN p_game_kind = 'song_clip' THEN 7 ELSE 5 END)));

  INSERT INTO public.duel_rooms (
    code,
    game_kind,
    pack_key,
    host_id,
    total_rounds,
    round_phase,
    payload_json
  )
  VALUES (
    public.generate_duel_code(),
    p_game_kind,
    left(COALESCE(NULLIF(trim(p_pack_key), ''), 'mixed'), 40),
    v_uid,
    v_rounds,
    CASE WHEN p_game_kind = 'song_clip' THEN 'audio' ELSE 'clues' END,
    COALESCE(p_payload_json, '[]'::jsonb)
  )
  RETURNING * INTO v_room;

  RETURN v_room;
END;
$$;

-- 2. Join a 1v1 duel room atomically (strictly max 2 players)
CREATE OR REPLACE FUNCTION public.join_duel_room(p_code TEXT)
RETURNS public.duel_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.duel_rooms;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_room
  FROM public.duel_rooms
  WHERE upper(code) = upper(trim(p_code))
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found. Check the 6-character code.';
  END IF;

  -- Already inside this room (reconnect safe)
  IF v_room.host_id = v_uid OR v_room.guest_id = v_uid THEN
    RETURN v_room;
  END IF;

  IF v_room.guest_id IS NOT NULL THEN
    RAISE EXCEPTION 'Room is full — this duel is strictly 1v1.';
  END IF;

  IF v_room.status NOT IN ('waiting') THEN
    RAISE EXCEPTION 'This duel has already started or ended.';
  END IF;

  UPDATE public.duel_rooms
  SET guest_id = v_uid,
      guest_ready = FALSE,
      updated_at = NOW()
  WHERE id = v_room.id
  RETURNING * INTO v_room;

  RETURN v_room;
END;
$$;

-- 3. Toggle Ready; when both players are online & ready, start synchronized countdown
CREATE OR REPLACE FUNCTION public.set_duel_ready(
  p_room_id UUID,
  p_ready BOOLEAN
)
RETURNS public.duel_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.duel_rooms;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_room FROM public.duel_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found';
  END IF;
  IF v_room.host_id <> v_uid AND v_room.guest_id <> v_uid THEN
    RAISE EXCEPTION 'Not a participant in this duel';
  END IF;
  IF v_room.status <> 'waiting' THEN
    RETURN v_room;
  END IF;

  IF v_room.host_id = v_uid THEN
    v_room.host_ready := COALESCE(p_ready, TRUE);
  ELSE
    v_room.guest_ready := COALESCE(p_ready, TRUE);
  END IF;

  IF v_room.guest_id IS NOT NULL AND v_room.host_ready AND v_room.guest_ready THEN
    UPDATE public.duel_rooms
    SET host_ready = v_room.host_ready,
        guest_ready = v_room.guest_ready,
        status = 'countdown',
        current_round = 1,
        round_phase = CASE WHEN game_kind = 'song_clip' THEN 'audio' ELSE 'clues' END,
        countdown_ends_at = NOW() + INTERVAL '4 seconds',
        updated_at = NOW()
    WHERE id = v_room.id
    RETURNING * INTO v_room;
  ELSE
    UPDATE public.duel_rooms
    SET host_ready = v_room.host_ready,
        guest_ready = v_room.guest_ready,
        updated_at = NOW()
    WHERE id = v_room.id
    RETURNING * INTO v_room;
  END IF;

  RETURN v_room;
END;
$$;

-- 4. Start active round (idempotent transition from countdown or reveal)
CREATE OR REPLACE FUNCTION public.start_duel_round(
  p_room_id UUID,
  p_round_number INT,
  p_duration_sec INT DEFAULT 16
)
RETURNS public.duel_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.duel_rooms;
  v_dur INT := GREATEST(8, LEAST(60, COALESCE(p_duration_sec, 16)));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_room FROM public.duel_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found';
  END IF;
  IF v_room.host_id <> v_uid AND v_room.guest_id <> v_uid THEN
    RAISE EXCEPTION 'Not a participant';
  END IF;

  IF v_room.status = 'active' AND v_room.current_round = p_round_number THEN
    RETURN v_room;
  END IF;
  IF v_room.status IN ('finished', 'abandoned') THEN
    RETURN v_room;
  END IF;

  IF p_round_number > v_room.total_rounds THEN
    UPDATE public.duel_rooms
    SET status = 'finished',
        round_phase = 'reveal',
        winner_id = CASE
          WHEN host_total_pts > guest_total_pts THEN host_id
          WHEN guest_total_pts > host_total_pts THEN guest_id
          WHEN host_total_ms <= guest_total_ms THEN host_id
          ELSE guest_id
        END,
        updated_at = NOW()
    WHERE id = v_room.id
    RETURNING * INTO v_room;
    RETURN v_room;
  END IF;

  -- Allow advancing only if countdown finished or moving cleanly to next round
  UPDATE public.duel_rooms
  SET status = 'active',
      current_round = p_round_number,
      round_phase = CASE WHEN game_kind = 'song_clip' THEN 'audio' ELSE 'clues' END,
      round_started_at = NOW() + INTERVAL '800 milliseconds',
      round_ends_at = NOW() + INTERVAL '800 milliseconds' + make_interval(secs => v_dur),
      updated_at = NOW()
  WHERE id = v_room.id
  RETURNING * INTO v_room;

  RETURN v_room;
END;
$$;

-- 5. Save a single clue word during Imposter Word Duel (idempotent array append)
CREATE OR REPLACE FUNCTION public.submit_duel_clue(
  p_room_id UUID,
  p_round_number INT,
  p_clue TEXT
)
RETURNS public.duel_round_moves
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.duel_rooms;
  v_clean TEXT := left(trim(regexp_replace(COALESCE(p_clue, ''), '\s+', ' ', 'g')), 24);
  v_move public.duel_round_moves;
  v_clues JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF length(v_clean) < 1 THEN
    RAISE EXCEPTION 'Enter a clue word first';
  END IF;

  SELECT * INTO v_room FROM public.duel_rooms WHERE id = p_room_id;
  IF NOT FOUND OR (v_room.host_id <> v_uid AND v_room.guest_id <> v_uid) THEN
    RAISE EXCEPTION 'Not a participant';
  END IF;

  INSERT INTO public.duel_round_moves (room_id, round_number, user_id, clues)
  VALUES (p_room_id, p_round_number, v_uid, jsonb_build_array(v_clean))
  ON CONFLICT (room_id, round_number, user_id) DO NOTHING
  RETURNING * INTO v_move;

  IF FOUND THEN
    RETURN v_move;
  END IF;

  SELECT * INTO v_move
  FROM public.duel_round_moves
  WHERE room_id = p_room_id AND round_number = p_round_number AND user_id = v_uid
  FOR UPDATE;

  v_clues := COALESCE(v_move.clues, '[]'::jsonb);
  IF jsonb_array_length(v_clues) < 2 THEN
    v_clues := v_clues || jsonb_build_array(v_clean);
    UPDATE public.duel_round_moves
    SET clues = v_clues
    WHERE id = v_move.id
    RETURNING * INTO v_move;
  END IF;

  RETURN v_move;
END;
$$;

-- 6. Lock a player's round answer & compute server-authoritative points + speed score
CREATE OR REPLACE FUNCTION public.submit_duel_move(
  p_room_id UUID,
  p_round_number INT,
  p_picked_option TEXT,
  p_is_correct BOOLEAN,
  p_response_ms INT,
  p_wrong_attempts INT DEFAULT 0,
  p_max_duration_ms INT DEFAULT 15000
)
RETURNS public.duel_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.duel_rooms;
  v_existing public.duel_round_moves;
  v_is_host BOOLEAN;
  v_clamped_ms INT;
  v_max_ms INT := GREATEST(5000, LEAST(60000, COALESCE(p_max_duration_ms, 15000)));
  v_speed_bonus INT := 0;
  v_base_pts INT := 0;
  v_streak_prev INT := 0;
  v_streak_bonus INT := 0;
  v_points INT := 0;
  v_submitted_count INT := 0;
  v_host_pts INT;
  v_guest_pts INT;
  v_host_ms INT;
  v_guest_ms INT;
  v_host_streak INT;
  v_guest_streak INT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_room FROM public.duel_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found';
  END IF;
  IF v_room.host_id <> v_uid AND v_room.guest_id <> v_uid THEN
    RAISE EXCEPTION 'Not a participant';
  END IF;
  IF v_room.status IN ('finished', 'abandoned') THEN
    RETURN v_room;
  END IF;

  v_is_host := (v_room.host_id = v_uid);

  -- Idempotency: ignore duplicate submissions for the same round
  SELECT * INTO v_existing
  FROM public.duel_round_moves
  WHERE room_id = p_room_id AND round_number = p_round_number AND user_id = v_uid;

  IF FOUND AND v_existing.submitted_at IS NOT NULL THEN
    RETURN v_room;
  END IF;

  v_clamped_ms := GREATEST(150, LEAST(v_max_ms, COALESCE(p_response_ms, v_max_ms)));
  v_streak_prev := CASE WHEN v_is_host THEN v_room.host_streak ELSE v_room.guest_streak END;

  IF COALESCE(p_is_correct, FALSE) THEN
    v_base_pts := 600;
    v_speed_bonus := ROUND(GREATEST(0, (v_max_ms - v_clamped_ms)::numeric / v_max_ms::numeric) * 400)::int;
    IF v_streak_prev >= 1 THEN
      v_streak_bonus := LEAST(300, v_streak_prev * 100);
    END IF;
    v_points := GREATEST(100, v_base_pts + v_speed_bonus + v_streak_bonus - (GREATEST(0, COALESCE(p_wrong_attempts, 0)) * 75));
  ELSE
    v_points := 0;
  END IF;

  INSERT INTO public.duel_round_moves (
    room_id, round_number, user_id, picked_option, is_correct, wrong_attempts, response_ms, points_awarded, submitted_at
  )
  VALUES (
    p_room_id, p_round_number, v_uid, left(COALESCE(p_picked_option, ''), 120), COALESCE(p_is_correct, FALSE),
    GREATEST(0, LEAST(5, COALESCE(p_wrong_attempts, 0))), v_clamped_ms, v_points, NOW()
  )
  ON CONFLICT (room_id, round_number, user_id) DO UPDATE SET
    picked_option = EXCLUDED.picked_option,
    is_correct = EXCLUDED.is_correct,
    wrong_attempts = EXCLUDED.wrong_attempts,
    response_ms = EXCLUDED.response_ms,
    points_awarded = EXCLUDED.points_awarded,
    submitted_at = NOW();

  -- Recompute authoritative cumulative scores straight from duel_round_moves
  SELECT COALESCE(SUM(points_awarded), 0), COALESCE(SUM(response_ms), 0)
  INTO v_host_pts, v_host_ms
  FROM public.duel_round_moves
  WHERE room_id = p_room_id AND user_id = v_room.host_id AND submitted_at IS NOT NULL;

  SELECT COALESCE(SUM(points_awarded), 0), COALESCE(SUM(response_ms), 0)
  INTO v_guest_pts, v_guest_ms
  FROM public.duel_round_moves
  WHERE room_id = p_room_id AND user_id = v_room.guest_id AND submitted_at IS NOT NULL;

  v_host_streak := CASE
    WHEN v_is_host AND COALESCE(p_is_correct, FALSE) THEN v_room.host_streak + 1
    WHEN v_is_host THEN 0
    ELSE v_room.host_streak
  END;

  v_guest_streak := CASE
    WHEN (NOT v_is_host) AND COALESCE(p_is_correct, FALSE) THEN v_room.guest_streak + 1
    WHEN (NOT v_is_host) THEN 0
    ELSE v_room.guest_streak
  END;

  SELECT COUNT(*) INTO v_submitted_count
  FROM public.duel_round_moves
  WHERE room_id = p_room_id AND round_number = p_round_number AND submitted_at IS NOT NULL;

  IF v_submitted_count >= 2 THEN
    IF p_round_number >= v_room.total_rounds THEN
      UPDATE public.duel_rooms
      SET host_total_pts = v_host_pts,
          guest_total_pts = v_guest_pts,
          host_total_ms = v_host_ms,
          guest_total_ms = v_guest_ms,
          host_streak = v_host_streak,
          guest_streak = v_guest_streak,
          status = 'finished',
          round_phase = 'reveal',
          winner_id = CASE
            WHEN v_host_pts > v_guest_pts THEN v_room.host_id
            WHEN v_guest_pts > v_host_pts THEN v_room.guest_id
            WHEN v_host_ms <= v_guest_ms THEN v_room.host_id
            ELSE v_room.guest_id
          END,
          updated_at = NOW()
      WHERE id = p_room_id
      RETURNING * INTO v_room;
    ELSE
      UPDATE public.duel_rooms
      SET host_total_pts = v_host_pts,
          guest_total_pts = v_guest_pts,
          host_total_ms = v_host_ms,
          guest_total_ms = v_guest_ms,
          host_streak = v_host_streak,
          guest_streak = v_guest_streak,
          status = 'reveal',
          round_phase = 'reveal',
          updated_at = NOW()
      WHERE id = p_room_id
      RETURNING * INTO v_room;
    END IF;
  ELSE
    UPDATE public.duel_rooms
    SET host_total_pts = v_host_pts,
        guest_total_pts = v_guest_pts,
        host_total_ms = v_host_ms,
        guest_total_ms = v_guest_ms,
        host_streak = v_host_streak,
        guest_streak = v_guest_streak,
        updated_at = NOW()
    WHERE id = p_room_id
    RETURNING * INTO v_room;
  END IF;

  RETURN v_room;
END;
$$;

-- 7. Forfeit on exit/disconnect timeout (awards win to remaining player)
CREATE OR REPLACE FUNCTION public.forfeit_duel_room(p_room_id UUID)
RETURNS public.duel_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.duel_rooms;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_room FROM public.duel_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND OR (v_room.host_id <> v_uid AND v_room.guest_id <> v_uid) THEN
    RAISE EXCEPTION 'Not a participant';
  END IF;
  IF v_room.status IN ('finished', 'abandoned') THEN
    RETURN v_room;
  END IF;

  IF v_room.guest_id IS NULL THEN
    UPDATE public.duel_rooms
    SET status = 'abandoned',
        updated_at = NOW()
    WHERE id = p_room_id
    RETURNING * INTO v_room;
  ELSE
    UPDATE public.duel_rooms
    SET status = 'finished',
        round_phase = 'reveal',
        winner_id = CASE WHEN v_room.host_id = v_uid THEN v_room.guest_id ELSE v_room.host_id END,
        updated_at = NOW()
    WHERE id = p_room_id
    RETURNING * INTO v_room;
  END IF;

  RETURN v_room;
END;
$$;

-- 8. Query lifetime Head-to-Head record between two friends
CREATE OR REPLACE FUNCTION public.get_duel_h2h(
  p_game_kind TEXT,
  p_opponent_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_my_wins INT := 0;
  v_opp_wins INT := 0;
  v_played INT := 0;
BEGIN
  IF v_uid IS NULL OR p_opponent_id IS NULL THEN
    RETURN jsonb_build_object('my_wins', 0, 'opp_wins', 0, 'played', 0);
  END IF;

  SELECT
    COUNT(*)::int,
    COUNT(*) FILTER (WHERE winner_id = v_uid)::int,
    COUNT(*) FILTER (WHERE winner_id = p_opponent_id)::int
  INTO v_played, v_my_wins, v_opp_wins
  FROM public.duel_rooms
  WHERE status = 'finished'
    AND game_kind = p_game_kind
    AND (
      (host_id = v_uid AND guest_id = p_opponent_id)
      OR (host_id = p_opponent_id AND guest_id = v_uid)
    );

  RETURN jsonb_build_object('my_wins', v_my_wins, 'opp_wins', v_opp_wins, 'played', v_played);
END;
$$;

-- Grants
GRANT EXECUTE ON FUNCTION public.create_duel_room(TEXT, TEXT, INT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_duel_room(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_duel_ready(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.start_duel_round(UUID, INT, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_duel_clue(UUID, INT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_duel_move(UUID, INT, TEXT, BOOLEAN, INT, INT, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.forfeit_duel_room(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_duel_h2h(TEXT, UUID) TO authenticated;

-- Enable Realtime replication if publication exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.duel_rooms;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.duel_round_moves;
  END IF;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;
