-- Migration 003: Safe Archival & Cleanup for Activity Logs
-- Memindahkan log lebih tua dari retention_days ke tabel arsip sebelum dihapus agar hot table tetap ringan.

CREATE TABLE IF NOT EXISTS public.activity_logs_archive (
  id uuid PRIMARY KEY,
  user_id uuid,
  action text,
  description text,
  actor_name text,
  reason text,
  created_at timestamptz,
  archived_at timestamptz DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_archive_user_created
  ON public.activity_logs_archive (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.archive_and_cleanup_old_logs(retention_days integer DEFAULT 90)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_moved integer := 0;
BEGIN
  WITH moved AS (
    DELETE FROM public.activity_logs
    WHERE created_at < (now() - make_interval(days => GREATEST(retention_days, 7)))
    RETURNING id, user_id, action, description, actor_name, reason, created_at
  )
  INSERT INTO public.activity_logs_archive (id, user_id, action, description, actor_name, reason, created_at)
  SELECT id, user_id, action, description, actor_name, reason, created_at FROM moved
  ON CONFLICT (id) DO NOTHING;

  GET DIAGNOSTICS v_moved = ROW_COUNT;
  RETURN v_moved;
END;
$$;
