-- Migration 002: Idempotency Key & Atomic Checkout RPC (Row-Level Locking)
-- Mencegah double-submit dan race condition stok antar kasir secara ACID.

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS idempotency_key text;

CREATE UNIQUE INDEX IF NOT EXISTS uq_transactions_user_idempotency
  ON public.transactions (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public.process_pos_checkout(
  p_user_id uuid,
  p_type text,
  p_amount numeric,
  p_category text,
  p_description text,
  p_date timestamptz,
  p_idempotency_key text,
  p_deductions jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_id uuid;
  v_tx_id uuid;
  v_item jsonb;
  v_inv_id uuid;
  v_used numeric;
  v_curr_qty numeric;
  v_unit_price numeric;
  v_new_qty numeric;
BEGIN
  -- 1. Validasi hak milik sesi
  IF auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Unauthorized user mismatch';
  END IF;

  -- 2. Cek idempotency key: jika sudah ada, kembalikan ID lama tanpa insert ulang
  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT id INTO v_existing_id
    FROM public.transactions
    WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key
    LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('transaction_id', v_existing_id, 'deduplicated', true);
    END IF;
  END IF;

  -- 3. Insert transaksi utama
  INSERT INTO public.transactions (user_id, type, amount, category, description, date, idempotency_key)
  VALUES (p_user_id, p_type, p_amount, p_category, p_description, p_date, NULLIF(trim(p_idempotency_key), ''))
  RETURNING id INTO v_tx_id;

  -- 4. Lock baris inventori & kurangi stok secara atomik
  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_deductions, '[]'::jsonb))
  LOOP
    v_inv_id := (v_item->>'inventory_id')::uuid;
    v_used := COALESCE((v_item->>'used_qty')::numeric, 0);
    IF v_inv_id IS NULL OR v_used <= 0 THEN
      CONTINUE;
    END IF;

    SELECT quantity, COALESCE(unit_price, 0)
      INTO v_curr_qty, v_unit_price
    FROM public.inventory
    WHERE id = v_inv_id AND user_id = p_user_id
    FOR UPDATE;

    IF FOUND THEN
      v_new_qty := GREATEST(0, COALESCE(v_curr_qty, 0) - v_used);
      UPDATE public.inventory
      SET quantity = v_new_qty,
          total_price = v_new_qty * v_unit_price
      WHERE id = v_inv_id AND user_id = p_user_id;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('transaction_id', v_tx_id, 'deduplicated', false);
END;
$$;
