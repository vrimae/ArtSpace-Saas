# LAPORAN AUDIT & OPTIMASI SISTEM POS — ARTSPACE SAAS (`VRIMAE POS`)

**Branch Audit:** `audit-optimasi-pos` (dari commit dasar `81bd92f`)  
**Tanggal Audit:** 14 Desember 2026  

---

## 1. Stack dan Arsitektur yang Terdeteksi

- **Frontend:** React `19.2.6`, TypeScript `~6.0.2`, Vite `8.0.12`, React Router `7.16.0`, Vanilla CSS (`src/index.css`)
- **UI & Visualisasi:** `lucide-react` `1.17.0`, `recharts` `3.9.0`, `qrcode.react` `4.2.0`, `react-easy-crop` `6.0.2`
- **Utilitas & Export:** `date-fns` `4.4.0`, `xlsx` `0.18.5`, `dompurify` `3.4.11`
- **Backend / Database:** Supabase Cloud (`@supabase/supabase-js` `2.107.0`) — Auth (`getUser`), PostgreSQL (`transactions`, `products`, `inventory`, `activity_logs`, `profiles`), Realtime channel (`supabase.channel(...)`), RPC (`get_financial_summary`, `delete_old_logs`)
- **Client Cache & Ketahanan:** Smart SWR in-memory cache + inflight request deduplication di `src/utils/storage.ts`, retry chunk lazy-load (`lazyWithRetry` di `src/App.tsx`), dan `ErrorBoundary` (`src/components/ErrorBoundary.tsx`)

### Pemetaan Alur Bisnis Utama
1. **Kasir & Katalog (`src/components/POS.tsx`, `src/utils/posHelpers.ts`):** Filter kategori, pencarian produk, dukungan produk custom harga `Rp 0`, modal Add-On/Extra bahan/Catatan/Harga Custom.
2. **Checkout, Pembayaran & QRIS (`src/components/POS.tsx`, `src/utils/qris.ts`):** Tunai (kembalian otomatis), QRIS Dinamis / DANA / SeaBank (CRC16 EMVCo tag 54), SeaBank/Transfer, Pre-Order (DP & Pelunasan di `src/components/POList.tsx`).
3. **Stok & Resep BOM (`src/utils/inventoryDeduction.ts`, `src/components/Inventory.tsx`):** Potong stok otomatis via resep produk (`recipes`), `extras`, atau nama produk jadi (`stok sebelum - qty = stok sesudah`).
4. **Struk & WhatsApp Member (`src/components/Receipt.tsx`, `src/utils/whatsapp.ts`):** Cetak struk thermal 58mm/80mm, hitung transaksi member berdasarkan tag `[WA: <corePhone>]`, redirect `https://wa.me/...` otomatis setelah checkout.
5. **Keuangan & Export (`src/components/Finance.tsx`, `src/utils/export.ts`):** Filter harian/bulanan, paginasi (`PAGE_SIZE = 50`), export CSV & Excel 4 sheet (`exportToExcelAdvanced`).
6. **Dashboard & Analitik Pro (`src/components/Dashboard.tsx`, `src/components/AnalyticsPro.tsx`, `src/utils/analyticsHelpers.ts`):** Ringkasan omzet RPC, stok menipis, tren pendapatan, top 5 produk/kategori/pelanggan.

---

## 2. Ringkasan & Tabel Temuan

| Keparahan | Jumlah |
|---|---|
| **Kritis** | 2 |
| **Tinggi** | 3 |
| **Sedang** | 3 |
| **Rendah** | 2 |

| ID | Alur | Deskripsi | Cara Reproduksi | Keparahan | Akar Masalah |
|---|---|---|---|---|---|
| `F-01` | Analitik Pro | Halaman crash ke ErrorBoundary (`Halaman Perlu Disegarkan`) saat data selesai dimuat | Buka menu `/analytics-pro` dengan akun Pro; React melempar error *Rendered more hooks than during the previous render* | **Kritis** | `useMemo` (`analyticsMetrics`) dipanggil **setelah** dua `early return` (`if (loading)` dan `if (!isPro)`) di `src/components/AnalyticsPro.tsx` |
| `F-02` | Checkout & Stok | Race condition antar kasir dan potensi double submit saat jaringan lambat | Simulasi 3 kasir bersamaan memotong item stok `10` (masing-masing butuh `6`): stok akhir korup / hilang update (`lost update`) | **Kritis** | Pengurangan stok (`deductInventory`) dan `addTransaction` berjalan terpisah secara *read-then-write* tanpa row lock DB (`FOR UPDATE`) atau `idempotency_key` |
| `F-03` | Kasir (POS) | 20 produk custom harga `Rp 0` (`Keychain Custom`, `Single Bouquet`, dll.) disembunyikan & gagal disimpan di Manajemen Menu | Buka Kasir (`POS`) dengan produk harga `0`; muncul banner kuning *20 produk disembunyikan*, dan simpan harga `0` ditolak | **Tinggi** | Filter `Number(p.price) > 0` menyembunyikan produk custom dan validasi `parsedPrice <= 0` di `handleAddMenu` |
| `F-04` | Export Keuangan | Export Excel lambat ekstrem seiring bertambahnya transaksi & produk | Jalankan `exportToExcelAdvanced` pada 500 transaksi x 410 produk: butuh **173.70 ms** | **Tinggi** | `new RegExp(...)` dikompilasi ulang di dalam nested loop `O(N * M)` (205.000 kali kompilasi RegExp) |
| `F-05` | Analitik & Database | Query pencarian member `[WA: ...]` dan agregasi analitik melambat di data besar; analitik terpotong di 500 transaksi | Ketik nomor WA member saat transaksi mencapai >10.000 baris, atau lihat grafik Analitik Tahunan | **Tinggi** | Tidak ada GIN trigram index pada `transactions.description` maupun composite index `(user_id, date DESC, created_at DESC)`, plus `products.find()` `O(N*M)` di `AnalyticsPro.tsx` dan batas ketat `getTransactions(500, 0)` |
| `F-06` | Pencarian & Member POS | Pencarian produk memicu re-filter setiap tombol diketik & response lookup WA lama bisa menimpa input terbaru | Ketik cepat di kolom `Cari produk` (4.100 item simulasi) atau ubah nomor WA dengan cepat | **Sedang** | `searchQuery` belum di-debounce dan effect lookup member belum memiliki `cancelled` guard |
| `F-07` | Dashboard Render | Baris transaksi re-mount acak saat re-render dan memicu error lint kemurnian komponen | Inspect `Dashboard.tsx` baris 118 atau jalankan `eslint` (`react-hooks/purity`) | **Sedang** | `<tr key={t?.id || Math.random()}>` di `src/components/Dashboard.tsx` |
| `F-08` | Analitik Pro (Batas Bulan/Tahun) | Perhitungan perbandingan bulan lalu / tahun lalu melewatkan transaksi tepat pukul `00:00:00` awal bulan | Masukkan transaksi tanggal 1 bulan lalu pukul `00:00:00`, bandingkan metrik `month` | **Sedang** | Pemakaian `isAfter(dt, startOfPrevMonth)` bersifat eksklusif (`>`) bukan inklusif (`>=`) |
| `F-09` | Code Hygiene & Type Safety | Duplikasi helper `formatCurrency` di beberapa komponen & warning/error `react-hooks/set-state-in-effect` | Jalankan `npx eslint` pada `Dashboard.tsx`, `Finance.tsx`, `AnalyticsPro.tsx`, `export.ts` | **Rendah** | Helper lokal terduplikasi & pemanggilan `fetchData()` sinkron di `useEffect` `Finance.tsx` |
| `F-10` | Pertumbuhan Log DB | Tabel `activity_logs` terus membesar dan pembersihan hanya bergantung pada RPC `delete_old_logs` tanpa arsip | Buka halaman `ActivityLog` berulang kali dalam jangka panjang | **Rendah** | Belum ada tabel arsip (`activity_logs_archive`) & index `activity_logs (user_id, created_at DESC)` |

> **Catatan Kendala Environment (Aturan #1 & #8):** Database dev lama pada `test_db.mjs` (`db.yulcdxvlrbdtqztxyhel.supabase.co`) mengalami kegagalan DNS (`ENOTFOUND`), Docker Desktop tidak berjalan di host Windows ini, dan Supabase aktif (`qjiznlmnxdnuqxhuwjhf.supabase.co`) adalah instance **produksi**. Sesuai Aturan Kerja #1, seluruh benchmark skala 100x (`tests/perf_benchmark.mjs`) dijalankan di harness lokal terisolasi tanpa menyentuh DB produksi, sedangkan optimasi database disiapkan sebagai file migrasi SQL lengkap beserta script rollback di `supabase/migrations/`.

---

## 3. Daftar Perbaikan dan File yang Diubah

1. **Restorasi Produk Custom `Rp 0` & Debounce Pencarian Kasir (`b00150f`)**
   - `src/utils/posHelpers.ts` *(baru)*: `parseMenuPrice` (`>= 0`), `computeCategoryCounts`, `filterPosProducts`, `formatPosPriceBadge`, `buildTransactionIdempotencyKey`.
   - `src/components/POS.tsx`: Mengembalikan seluruh produk `Rp 0` ke grid Kasir dengan badge rapi `Rp 0` + `Custom`, menghapus banner peringatan kuning, mengizinkan simpan harga `0` di Manajemen Menu, dan menambah `debouncedSearchQuery` 150ms.
   - `tests/posHelpers.test.ts` *(baru)*: Unit test regresi filter & harga `Rp 0`.

2. **Perbaikan Crash React Hooks & Optimasi Mesin Analitik Pro O(N+M) (`33b996c`)**
   - `src/utils/analyticsHelpers.ts` *(baru)*: Mesin murni `computeAnalyticsMetrics` dengan `Map` kategori `O(1)`, parse tanggal 1x per transaksi, perbaikan batas inklusif bulan/tahun lalu.
   - `src/components/AnalyticsPro.tsx`: Memindahkan `useMemo` ke atas sebelum *early return*, menaikkan fetch limit ke `2000`, menghapus `: any` dan menggunakan `formatCurrency` bersama.
   - `tests/analyticsHelpers.test.ts` *(baru)*: Test akurasi metrik dan batas tanggal.

3. **Optimasi Export `O(N+M)`, Perbaikan `Dashboard` & `Finance` (`787adb7`)**
   - `src/utils/export.ts`: Mengganti nested `new RegExp` loop dengan fungsi 1-lintasan `aggregateMenuAndCustomerSales` + perbaikan generic tipe `<T extends object>`.
   - `src/components/Dashboard.tsx`: Mengganti `key={t?.id || Math.random()}` menjadi `key={t?.id || \`tx-\${idx}\`}` dan memakai `formatCurrency` dari `src/utils/format.ts`.
   - `src/components/Finance.tsx`: Mengoptimasi `parseTransactionData` dengan `productCategoryMap` (`useMemo`), merapikan `useEffect` inisialisasi, menghapus duplikasi `formatCurrency`.
   - `src/utils/errorHelpers.ts`: Menambah helper `getErrorMessage`.
   - `tests/exportHelpers.test.ts` *(baru)*: Test karakter spesial regex & agregasi export.

4. **Migrasi SQL Rollback-Capable, Lock Konkurensi & Guard Idempotensi (`634bda5`)**
   - `supabase/migrations/001_indexes_and_trgm.sql` & `001_indexes_and_trgm_rollback.sql`
   - `supabase/migrations/002_atomic_pos_checkout.sql` & `002_atomic_pos_checkout_rollback.sql` *(RPC `process_pos_checkout` dengan `SELECT ... FOR UPDATE` & `idempotency_key`)*
   - `supabase/migrations/003_archive_cleanup_logs.sql` & `003_archive_cleanup_logs_rollback.sql` *(Tabel arsip `activity_logs_archive` & `archive_and_cleanup_old_logs`)*
   - `src/components/POS.tsx`: Menambahkan `checkoutKeyRef`/`submittedKeysRef` (pencegahan double-submit) & flag `cancelled` pada query member WhatsApp.

5. **Test Suite Audit Menyeluruh & Benchmark 100x**
   - `tests/allFlowsAudit.test.ts` *(baru, `8c81459`)*: Uji happy path, gagal/edge case, QRIS dynamic CRC16, Safari timestamp, dan simulasi konkurensi.
   - `tests/perf_benchmark.mjs`: Pengukuran sebelum vs sesudah skala 100x.

---

## 4. Perbandingan Performa Sebelum vs Sesudah (Simulasi Lokal 100x)

Dataset simulasi: **4.100 produk** (dengan payload gambar base64 ~12KB/produk), **1.500 item inventori**, dan **10.000 transaksi**.

| Skenario Uji | Sebelum | Sesudah | Peningkatan |
|---|---|---|---|
| **Filter Pencarian POS** (`4.100` produk, 20 ketikan vs 1x debounced 150ms) | `5.22 ms` | `0.47 ms` | **~11x lebih cepat** |
| **Agregasi Analitik Pro** (`10.000` tx x `4.100` produk) | `89.28 ms` *(hanya loop lookup)* | `54.18 ms` *(seluruh metrik + tanggal + sorting + kategori + pelanggan)* | **~1.65x lebih cepat (cakupan kerja jauh lebih lengkap & `O(N+M)`)** |
| **Export Excel Multi-Sheet** (`500` tx x `410` produk) | `173.70 ms` | `1.58 ms` | **~110x lebih cepat** |
| **Simulasi Konkurensi Stok** (Stok awal=`10`, 3 request x `6` pcs paralel) | `finalQty = 4` *(lost-update, 3x sukses menimpa satu sama lain)* | `success=1, blocked=2, finalQty=4` | **Konsisten & bebas oversell** |

### Status Verifikasi Kode
- **`node --test tests/*.test.ts`:** **21 / 21 LULUS** (`0 gagal`, `0 di-skip`).
- **`npx eslint` pada file modul yang diubah/ditambahkan:** **0 error, 0 warning**.
- **`npm run build` (`tsc -b && vite build`):** **LULUS (`built in 1.05s`)**.

---

## 5. Masalah yang Belum Selesai atau Membutuhkan Keputusan

1. **Migrasi SQL Produksi (`supabase/migrations/001`–`003`):** Belum dieksekusi ke database Supabase produksi (`qjiznlmnxdnuqxhuwjhf`) karena aturan keamanan melarang modifikasi DB produksi tanpa persetujuan dan koneksi DB dev lama tidak dapat dijangkau.
2. **Ukuran Payload Gambar Produk (`47.39 MB` pada 4.100 produk):** Saat ini `products.image` masih menyimpan inline Base64 di tabel `products`. Pada skala 100x (~4.100 produk), `SELECT *` akan mengunduh ~47 MB per load. Solusi terbaik jangka panjang adalah memigrasikan foto ke **Supabase Storage Bucket** dan hanya menyimpan URL publik di kolom `image` (butuh keputusan migrasi aset).
3. **Pemakaian RPC `process_pos_checkout` di Frontend:** RPC sudah disiapkan di migrasi `002`, namun pemanggilan di `POS.tsx` tetap mempertahankan `addTransaction` + `deductInventory` yang sudah berjalan sampai migrasi `002` dijalankan di Supabase produksi agar tidak memutus aplikasi live saat ini.

---

## 6. Rekomendasi Jangka Panjang

- **Media Storage:** Pindahkan upload foto baru di `POS.tsx` ke Supabase Storage (`product-images` bucket) agar ukuran query `getProducts()` turun >95%.
- **Monitoring & Alerting:** Aktifkan Vercel Speed Insights / Error tracking (mis. Sentry) untuk memantau runtime error di iPad/Android WebView kasir.
- **Jadwal Backup & Retensi Log:** Aktifkan Daily PITR / Automated Backup Supabase dan jadwalkan `SELECT public.archive_and_cleanup_old_logs(90);` setiap minggu (pg_cron atau GitHub Action).
- **CI Otomatis:** Tambahkan GitHub Actions workflow (`.github/workflows/ci.yml`) yang menjalankan `npm ci`, `npm run build`, dan `node --test tests/*.test.ts` pada setiap Pull Request.

---

## 7. Panduan Deploy Aman ke Produksi

1. **Backup Database Sebelum Migrasi:**
   - Buka **Supabase Dashboard** -> *Database* -> *Backups*, buat manual snapshot / pastikan backup harian terbaru tersedia sebelum menyentuh skema.
2. **Jalankan Migrasi SQL Bertahap di Supabase SQL Editor:**
   - Jalankan `supabase/migrations/001_indexes_and_trgm.sql` (verifikasi index terbentuk tanpa error).
   - Jalankan `supabase/migrations/002_atomic_pos_checkout.sql`.
   - Jalankan `supabase/migrations/003_archive_cleanup_logs.sql`.
3. **Deploy Kode Frontend (`audit-optimasi-pos`):**
   - Merge/push branch `audit-optimasi-pos` ke branch target deployment (mis. `feature-po-system` atau `main`), lalu deploy ke Vercel Production (`vercel --prod` atau auto-deploy GitHub).
4. **Smoke Check Pasca-Deploy:**
   - Buka halaman **Kasir**: pastikan 20 produk `Rp 0` (`Keychain Custom`, `Single Bouquet`, dll.) tampil dengan label `Rp 0 Custom`.
   - Buka halaman **Analitik Pro**: pastikan grafik & metrik tampil tanpa layar `"Halaman Perlu Disegarkan"`.
   - Coba 1 transaksi uji & export Excel di halaman Keuangan.
5. **Rencana Rollback:**
   - **Frontend:** Di Vercel Dashboard, klik *Instant Rollback* ke deployment sebelumnya (kurang dari 30 detik), atau `git revert` commit pada branch deploy.
   - **Database:** Jika diperlukan rollback skema SQL, jalankan berurutan dari akhir ke awal: `003_archive_cleanup_logs_rollback.sql`, `002_atomic_pos_checkout_rollback.sql`, lalu `001_indexes_and_trgm_rollback.sql`.
