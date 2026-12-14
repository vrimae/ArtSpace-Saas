-- Rollback Migration 002
DROP FUNCTION IF EXISTS public.process_pos_checkout(uuid, text, numeric, text, text, timestamptz, text, jsonb);
DROP INDEX IF EXISTS public.uq_transactions_user_idempotency;
ALTER TABLE public.transactions DROP COLUMN IF EXISTS idempotency_key;
