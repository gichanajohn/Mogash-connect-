-- Live Streaming Gifts & Real Wallet Transfers
-- Allows viewers to send real Gems as live gifts to Hosts or Co-Hosts atomically.

CREATE TABLE IF NOT EXISTS public.live_gift_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id text NOT NULL,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  gift_id text NOT NULL,
  amount integer NOT NULL CHECK (amount > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS live_gift_events_room_idx
  ON public.live_gift_events (room_id, created_at DESC);

CREATE INDEX IF NOT EXISTS live_gift_events_recipient_idx
  ON public.live_gift_events (recipient_id, created_at DESC);

ALTER TABLE public.live_gift_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "live_gift_events_select_own" ON public.live_gift_events;
CREATE POLICY "live_gift_events_select_own"
  ON public.live_gift_events
  FOR SELECT
  TO authenticated
  USING (sender_id = auth.uid() OR recipient_id = auth.uid());

CREATE OR REPLACE FUNCTION public.send_live_gift(
  p_recipient_id uuid,
  p_amount integer,
  p_gift_id text,
  p_room_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sender_id uuid := auth.uid();
  v_sender_gems integer := 0;
  v_recipient_gems integer := 0;
BEGIN
  IF v_sender_id IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  IF p_recipient_id IS NULL OR p_recipient_id = v_sender_id THEN
    RAISE EXCEPTION 'invalid_recipient';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 5000 THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;

  IF to_regclass('public.wallets') IS NULL THEN
    RAISE EXCEPTION 'wallet_unavailable';
  END IF;

  -- Ensure wallet rows exist
  INSERT INTO public.wallets (user_id, gems)
  VALUES (v_sender_id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.wallets (user_id, gems)
  VALUES (p_recipient_id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  -- Atomic debit with balance check
  UPDATE public.wallets
  SET gems = gems - p_amount
  WHERE user_id = v_sender_id
    AND gems >= p_amount
  RETURNING gems INTO v_sender_gems;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'insufficient_gems';
  END IF;

  -- Credit recipient (100% creator share in-app)
  UPDATE public.wallets
  SET gems = coalesce(gems, 0) + p_amount
  WHERE user_id = p_recipient_id
  RETURNING gems INTO v_recipient_gems;

  INSERT INTO public.live_gift_events (room_id, sender_id, recipient_id, gift_id, amount)
  VALUES (coalesce(nullif(trim(p_room_id), ''), 'live'), v_sender_id, p_recipient_id, coalesce(nullif(trim(p_gift_id), ''), 'gift'), p_amount);

  RETURN jsonb_build_object(
    'sender_balance', v_sender_gems,
    'recipient_balance', v_recipient_gems
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.send_live_gift(uuid, integer, text, text) TO authenticated;
