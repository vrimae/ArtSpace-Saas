-- Migration 001: Composite B-Tree & GIN Trigram Indexes for ArtSpace POS
-- Aman dijalankan tanpa downtime (menggunakan IF NOT EXISTS).
-- Catatan: Jalankan pada jam sepi atau luar transaksi bila memakai CONCURRENTLY di dashboard SQL Supabase.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Index utama daftar & riwayat transaksi per user urut terbaru
CREATE INDEX IF NOT EXISTS idx_transactions_user_date_created
  ON public.transactions (user_id, date DESC, created_at DESC);

-- 2. Index tipe pemasukan/pengeluaran untuk ringkasan dashboard & laporan
CREATE INDEX IF NOT EXISTS idx_transactions_user_type_date
  ON public.transactions (user_id, type, date DESC);

-- 3. Index trigram untuk pencarian member "[WA: ...]" dan filter "[PO|pending..."
CREATE INDEX IF NOT EXISTS idx_transactions_description_trgm
  ON public.transactions USING gin (description gin_trgm_ops);

-- 4. Index inventori & produk
CREATE INDEX IF NOT EXISTS idx_inventory_user_date_created
  ON public.inventory (user_id, date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_products_user_name
  ON public.products (user_id, name);

-- 5. Index log aktivitas terbaru
CREATE INDEX IF NOT EXISTS idx_activity_logs_user_created
  ON public.activity_logs (user_id, created_at DESC);
