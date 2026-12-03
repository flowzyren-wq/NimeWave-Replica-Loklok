-- ==============================================================================
-- MIGRASI: SISTEM TOKEN MENONTON -> PENUKARAN NIMEWAVE CRYSTALL & KOMUNITAS WHATSAPP
-- File: supabase/migrations/20261202000000_token_exchange_and_community_whatsapp.sql
-- ==============================================================================

-- 1. Tambah kolom token_balance pada tabel user_balances
ALTER TABLE public.user_balances
  ADD COLUMN IF NOT EXISTS token_balance INTEGER DEFAULT 0 NOT NULL CHECK (token_balance >= 0);

-- 2. Buat tabel token_transactions untuk mencatat perolehan token menonton & penukaran Crystall
CREATE TABLE IF NOT EXISTS public.token_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('earn', 'exchange')),
  activity_type TEXT,
  target_id TEXT,
  token_delta INTEGER NOT NULL,
  crystal_delta INTEGER DEFAULT 0 NOT NULL,
  description TEXT NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_token_tx_unique_watch_claim
  ON public.token_transactions (user_id, activity_type, target_id)
  WHERE kind = 'earn' AND activity_type IS NOT NULL AND target_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_token_tx_user_created
  ON public.token_transactions (user_id, created_at DESC);

ALTER TABLE public.token_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own token transactions" ON public.token_transactions;
CREATE POLICY "Users can read own token transactions"
  ON public.token_transactions
  FOR SELECT
  TO authenticated
  USING ((auth.uid())::text = user_id::text);

-- 3. RPC SECURITY DEFINER: Berikan Token Menonton (Anti-Duplikasi per episode/film)
CREATE OR REPLACE FUNCTION public.grant_watch_tokens(
  p_activity_type TEXT,
  p_target_id TEXT,
  p_tokens INTEGER,
  p_description TEXT,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_new_balance INTEGER;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Pengguna belum terautentikasi.');
  END IF;

  IF p_tokens IS NULL OR p_tokens <= 0 OR p_tokens > 100 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Jumlah token reward tidak valid.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.token_transactions
    WHERE user_id = v_user_id
      AND kind = 'earn'
      AND activity_type = p_activity_type
      AND target_id = p_target_id
  ) THEN
    SELECT COALESCE(token_balance, 0) INTO v_new_balance
    FROM public.user_balances
    WHERE user_id = v_user_id;

    RETURN jsonb_build_object(
      'success', false,
      'duplicate', true,
      'new_token_balance', COALESCE(v_new_balance, 0),
      'message', 'Token untuk aktivitas menonton ini sudah pernah diklaim.'
    );
  END IF;

  INSERT INTO public.user_balances (user_id, token_balance, updated_at)
  VALUES (v_user_id, p_tokens, NOW())
  ON CONFLICT (user_id) DO UPDATE
  SET token_balance = public.user_balances.token_balance + p_tokens,
      updated_at = NOW()
  RETURNING token_balance INTO v_new_balance;

  INSERT INTO public.token_transactions (
    user_id, kind, activity_type, target_id, token_delta, crystal_delta, description, metadata
  ) VALUES (
    v_user_id, 'earn', p_activity_type, p_target_id, p_tokens, 0, p_description, COALESCE(p_metadata, '{}'::jsonb)
  );

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'tokens_awarded', p_tokens,
    'new_token_balance', v_new_balance
  );
END;
$$;

-- 4. RPC SECURITY DEFINER: Tukar Token menjadi Paket NimeWave Crystall (1 Token = 100 Crystall)
CREATE OR REPLACE FUNCTION public.exchange_tokens_for_crystals(
  p_package_id TEXT,
  p_package_name TEXT,
  p_token_cost INTEGER,
  p_crystal_amount INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_current_tokens INTEGER := 0;
  v_new_tokens INTEGER := 0;
  v_new_crystals INTEGER := 0;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Pengguna belum terautentikasi.');
  END IF;

  IF p_token_cost IS NULL OR p_token_cost <= 0 OR p_crystal_amount IS NULL OR p_crystal_amount <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Data paket penukaran tidak valid.');
  END IF;

  -- Validasi rasio 1 Token = 100 NimeWave Crystall
  IF p_crystal_amount > p_token_cost * 100 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Rasio penukaran melebihi batas resmi (1 Token = 100 Crystall).');
  END IF;

  INSERT INTO public.user_balances (user_id, crystal_balance, token_balance, updated_at)
  VALUES (v_user_id, 0, 0, NOW())
  ON CONFLICT (user_id) DO NOTHING;

  SELECT token_balance INTO v_current_tokens
  FROM public.user_balances
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF COALESCE(v_current_tokens, 0) < p_token_cost THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', format('Saldo Token tidak cukup. Dibutuhkan %s Token, saldo saat ini %s Token.', p_token_cost, COALESCE(v_current_tokens, 0))
    );
  END IF;

  UPDATE public.user_balances
  SET token_balance = token_balance - p_token_cost,
      crystal_balance = crystal_balance + p_crystal_amount,
      updated_at = NOW()
  WHERE user_id = v_user_id
  RETURNING token_balance, crystal_balance INTO v_new_tokens, v_new_crystals;

  INSERT INTO public.token_transactions (
    user_id, kind, token_delta, crystal_delta, description, metadata
  ) VALUES (
    v_user_id,
    'exchange',
    -p_token_cost,
    p_crystal_amount,
    format('Tukar %s Token menjadi %s NimeWave Crystall (%s)', p_token_cost, p_crystal_amount, p_package_name),
    jsonb_build_object('package_id', p_package_id, 'package_name', p_package_name)
  );

  RETURN jsonb_build_object(
    'success', true,
    'new_token_balance', v_new_tokens,
    'new_crystal_balance', v_new_crystals
  );
END;
$$;

-- 5. Perbarui konfigurasi pengumuman komunitas & maintenance ke Grup WhatsApp NimeWave
UPDATE public.system_configs
SET value = '{
  "is_active": true,
  "title": "[ KOMUNITAS NIMEWAVE ]",
  "content": "Gabung ke komunitas NimeWave di WhatsApp! ✨\n\n• Ngobrol bareng komunitas NimeWave\n• Dapatkan info & update terbaru\n• Laporkan bug atau masalah\n• Berikan saran untuk NimeWave\n\nJangan sampai ketinggalan info terbaru!\nTekan tombol di bawah untuk bergabung. 👇",
  "button_text": "JOIN WHATSAPP",
  "button_url": "https://chat.whatsapp.com/ITVYwpETb1JH9O3pas12C3?s=cl&p=a&iam=2",
  "secondary_button_text": "TUTUP",
  "secondary_button_url": "#close",
  "version_tag": "Komunitas Resmi NimeWave",
  "dismissible": true
}'::jsonb,
    updated_at = NOW()
WHERE key = 'app_announcement';

UPDATE public.system_configs
SET value = value || '{
  "secondary_button_text": "Komunitas WhatsApp",
  "secondary_button_url": "https://chat.whatsapp.com/ITVYwpETb1JH9O3pas12C3?s=cl&p=a&iam=2"
}'::jsonb,
    updated_at = NOW()
WHERE key = 'maintenance_mode';
