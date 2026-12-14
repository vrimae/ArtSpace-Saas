-- Rollback Migration 001
DROP INDEX IF EXISTS public.idx_activity_logs_user_created;
DROP INDEX IF EXISTS public.idx_products_user_name;
DROP INDEX IF EXISTS public.idx_inventory_user_date_created;
DROP INDEX IF EXISTS public.idx_transactions_description_trgm;
DROP INDEX IF EXISTS public.idx_transactions_user_type_date;
DROP INDEX IF EXISTS public.idx_transactions_user_date_created;
