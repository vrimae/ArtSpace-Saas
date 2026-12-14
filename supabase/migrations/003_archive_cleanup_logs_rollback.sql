-- Rollback Migration 003
DROP FUNCTION IF EXISTS public.archive_and_cleanup_old_logs(integer);
DROP INDEX IF EXISTS public.idx_activity_logs_archive_user_created;
-- Kembalikan log dari arsip ke activity_logs bila diperlukan sebelum drop tabel arsip:
INSERT INTO public.activity_logs (id, user_id, action, description, actor_name, reason, created_at)
SELECT id, user_id, action, description, actor_name, reason, created_at
FROM public.activity_logs_archive
ON CONFLICT (id) DO NOTHING;
DROP TABLE IF EXISTS public.activity_logs_archive;
