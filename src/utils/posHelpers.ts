import type { Product } from '../types';

/**
 * Validasi dan parsing harga menu POS.
 * Mengizinkan Rp 0 untuk produk custom, namun menolak input kosong, NaN, atau negatif.
 */
export const parseMenuPrice = (rawPrice: string | number | null | undefined): number | null => {
  if (rawPrice === null || rawPrice === undefined) return null;
  const trimmed = String(rawPrice).trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
};

/**
 * Hitung jumlah produk per kategori untuk tab Kasir (termasuk produk Rp 0 / Custom).
 */
export const computeCategoryCounts = (
  products: Product[],
  categories: string[]
): Record<string, number> => {
  const categorySet = new Set(categories);
  const counts: Record<string, number> = { all: products.length, other: 0 };
  for (const cat of categories) {
    counts[cat] = 0;
  }
  for (const p of products) {
    if (!p.category || !categorySet.has(p.category)) {
      counts.other = (counts.other || 0) + 1;
    } else {
      counts[p.category] = (counts[p.category] || 0) + 1;
    }
  }
  return counts;
};

/**
 * Filter daftar produk di grid Kasir berdasarkan kategori dan pencarian nama.
 * Tetap menampilkan produk dengan harga Rp 0 (Custom) tanpa menyembunyikannya.
 */
export const filterPosProducts = (
  products: Product[],
  categories: string[],
  categoryFilter: string,
  searchQuery: string
): Product[] => {
  const q = searchQuery.trim().toLowerCase();
  const categorySet = new Set(categories);

  return products.filter(p => {
    if (categoryFilter !== 'all') {
      if (categoryFilter === 'other') {
        if (p.category && categorySet.has(p.category)) return false;
      } else if (p.category !== categoryFilter) {
        return false;
      }
    }
    if (q && !(p.name || '').toLowerCase().includes(q)) return false;
    return true;
  });
};

/**
 * Format label harga untuk kartu grid Kasir.
 */
export const formatPosPriceBadge = (
  price: number,
  formatCurrencyFn: (val: number) => string
): { label: string; isCustom: boolean } => {
  const numeric = Number(price) || 0;
  if (numeric <= 0) {
    return { label: formatCurrencyFn(0), isCustom: true };
  }
  return { label: formatCurrencyFn(numeric), isCustom: false };
};

/**
 * Generator idempotency key unik per sesi checkout untuk mencegah transaksi ganda.
 */
export const buildTransactionIdempotencyKey = (prefix = 'TX'): string => {
  const rand = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
};
