import {
  format,
  subDays,
  isSameDay,
  startOfDay,
  startOfMonth,
  endOfMonth,
  subMonths,
  isSameMonth,
  startOfYear,
  endOfYear,
  subYears,
  isSameYear,
  getWeekOfMonth,
} from 'date-fns';
import { id } from 'date-fns/locale';
import { safeParseDate } from './format.ts';
import type { Transaction, InventoryItem, Product } from '../types/index.ts';

export type AnalyticsTimeFilter = 'today' | '7days' | 'month' | 'year';

export interface AnalyticsTrendPoint {
  displayDate: string;
  dateStr?: string;
  monthIdx?: number;
  income: number | null;
  kemarin?: number;
}

export interface AnalyticsMetricsResult {
  trendData: AnalyticsTrendPoint[];
  trendTitle: string;
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
  growthText: string;
  growthColor: string;
  growthTrend: 'up' | 'down' | 'flat';
  growthComparisonText: string;
  topProducts: { name: string; qty: number }[];
  topCategories: { name: string; qty: number }[];
  topCustomers: { name: string; orderCount: number }[];
  inventoryValue: number;
  pieData: { name: string; value: number }[];
}

const ITEM_QTY_REGEX = /(?:^|,\s*)(.*?)\s*\((\d+)x\)/g;
const WA_TAG_REGEX = /\[WA:\s*[^\]]+\]/gi;
const CUSTOMER_MATCH_REGEX = /Pesanan:\s*(.*?)\s*-/;

/**
 * Hitung seluruh metrik Analitik Pro dalam kompleksitas O(N + M) tanpa loop O(N*M).
 */
export const computeAnalyticsMetrics = (
  allTransactions: Transaction[],
  inventory: InventoryItem[],
  products: Product[],
  timeFilter: AnalyticsTimeFilter,
  now: Date = new Date()
): AnalyticsMetricsResult => {
  // Parse tanggal transaksi sekali di depan agar tidak berulang 3-4x per baris
  const parsedTx = allTransactions.map((tx) => ({
    tx,
    dt: safeParseDate(tx.date),
  }));

  // Bangun lookup Map kategori O(M) agar pencarian kategori item menjadi O(1)
  const productCatMap = new Map<string, string>();
  for (const p of products) {
    const key = (p.name || '').toLowerCase().trim();
    if (key && !productCatMap.has(key)) {
      productCatMap.set(key, p.category || 'Umum');
    }
  }

  const inventoryCatMap = new Map<string, string>();
  for (const inv of inventory) {
    const fullName = (inv.name || '').toLowerCase();
    const cleanFull = fullName.trim();
    const baseName = fullName.split('|||')[0].trim();
    if (cleanFull && !inventoryCatMap.has(cleanFull)) {
      inventoryCatMap.set(cleanFull, inv.category || 'Umum');
    }
    if (baseName && !inventoryCatMap.has(baseName)) {
      inventoryCatMap.set(baseName, inv.category || 'Umum');
    }
  }

  let currentTransactions: { tx: Transaction; dt: Date }[];
  let previousTransactions: { tx: Transaction; dt: Date }[];
  let trendData: AnalyticsTrendPoint[];
  let trendTitle: string;

  if (timeFilter === 'today') {
    trendTitle = 'Tren Pendapatan (Hari Ini vs Kemarin)';
    const yesterday = subDays(now, 1);
    currentTransactions = parsedTx.filter((p) => isSameDay(p.dt, now));
    previousTransactions = parsedTx.filter((p) => isSameDay(p.dt, yesterday));

    trendData = Array.from({ length: 24 }, (_, i) => ({
      displayDate: `${i.toString().padStart(2, '0')}:00`,
      income: 0,
      kemarin: 0,
    }));

    for (const p of currentTransactions) {
      if (p.tx.type !== 'income') continue;
      const hour = p.dt.getHours();
      if (trendData[hour]) {
        trendData[hour].income = (trendData[hour].income || 0) + (Number(p.tx.amount) || 0);
      }
    }

    for (const p of previousTransactions) {
      if (p.tx.type !== 'income') continue;
      const hour = p.dt.getHours();
      if (trendData[hour]) {
        trendData[hour].kemarin = (trendData[hour].kemarin || 0) + (Number(p.tx.amount) || 0);
      }
    }

    let cumToday = 0;
    let cumYesterday = 0;
    const currentHour = now.getHours();
    for (let i = 0; i < 24; i++) {
      cumToday += trendData[i].income || 0;
      cumYesterday += trendData[i].kemarin || 0;
      trendData[i].kemarin = cumYesterday;
      trendData[i].income = i <= currentHour ? cumToday : null;
    }
  } else if (timeFilter === '7days') {
    trendTitle = 'Tren Pendapatan (7 Hari Terakhir)';
    const sevenDaysStart = startOfDay(subDays(now, 6)).getTime();
    const fourteenDaysStart = startOfDay(subDays(now, 13)).getTime();

    currentTransactions = parsedTx.filter((p) => p.dt.getTime() >= sevenDaysStart);
    previousTransactions = parsedTx.filter((p) => {
      const ts = p.dt.getTime();
      return ts >= fourteenDaysStart && ts < sevenDaysStart;
    });

    trendData = Array.from({ length: 7 }, (_, i) => {
      const d = subDays(now, 6 - i);
      return { dateStr: format(d, 'yyyy-MM-dd'), displayDate: format(d, 'dd MMM', { locale: id }), income: 0 };
    });
    const trendByDate = new Map(trendData.map((d) => [d.dateStr!, d]));

    for (const p of currentTransactions) {
      if (p.tx.type !== 'income') continue;
      const day = trendByDate.get(format(p.dt, 'yyyy-MM-dd'));
      if (day) day.income = (day.income || 0) + (Number(p.tx.amount) || 0);
    }
  } else if (timeFilter === 'month') {
    trendTitle = 'Tren Pendapatan (Bulan Ini)';
    const prevMonthDate = subMonths(now, 1);
    const startPrevTs = startOfMonth(prevMonthDate).getTime();
    const endPrevTs = endOfMonth(prevMonthDate).getTime();

    currentTransactions = parsedTx.filter((p) => isSameMonth(p.dt, now));
    previousTransactions = parsedTx.filter((p) => {
      const ts = p.dt.getTime();
      return ts >= startPrevTs && ts <= endPrevTs;
    });

    trendData = [
      { displayDate: 'M1', income: 0 },
      { displayDate: 'M2', income: 0 },
      { displayDate: 'M3', income: 0 },
      { displayDate: 'M4', income: 0 },
      { displayDate: 'M5', income: 0 },
    ];
    for (const p of currentTransactions) {
      if (p.tx.type !== 'income') continue;
      const week = getWeekOfMonth(p.dt);
      if (week >= 1 && week <= 5) {
        trendData[week - 1].income = (trendData[week - 1].income || 0) + (Number(p.tx.amount) || 0);
      }
    }
  } else {
    trendTitle = 'Tren Pendapatan (Tahun Ini)';
    const prevYearDate = subYears(now, 1);
    const startPrevTs = startOfYear(prevYearDate).getTime();
    const endPrevTs = endOfYear(prevYearDate).getTime();

    currentTransactions = parsedTx.filter((p) => isSameYear(p.dt, now));
    previousTransactions = parsedTx.filter((p) => {
      const ts = p.dt.getTime();
      return ts >= startPrevTs && ts <= endPrevTs;
    });

    trendData = Array.from({ length: 12 }, (_, i) => ({
      monthIdx: i,
      displayDate: format(new Date(now.getFullYear(), i, 1), 'MMM', { locale: id }),
      income: 0,
    }));
    for (const p of currentTransactions) {
      if (p.tx.type !== 'income') continue;
      const m = p.dt.getMonth();
      if (trendData[m]) trendData[m].income = (trendData[m].income || 0) + (Number(p.tx.amount) || 0);
    }
  }

  let totalIncome = 0;
  let totalExpense = 0;
  for (const p of currentTransactions) {
    const amt = Number(p.tx.amount) || 0;
    if (p.tx.type === 'income') totalIncome += amt;
    else if (p.tx.type === 'expense') totalExpense += amt;
  }
  const netProfit = totalIncome - totalExpense;

  let prevTotalIncome = 0;
  for (const p of previousTransactions) {
    if (p.tx.type === 'income') prevTotalIncome += Number(p.tx.amount) || 0;
  }

  let growthPercent = 0;
  if (prevTotalIncome > 0) {
    growthPercent = ((totalIncome - prevTotalIncome) / prevTotalIncome) * 100;
  } else if (totalIncome > 0) {
    growthPercent = 100;
  }

  let growthText = 'Sama';
  let growthColor = 'var(--color-text-secondary)';
  let growthTrend: 'up' | 'down' | 'flat' = 'flat';
  if (growthPercent > 0) {
    growthText = `Naik ${Math.abs(growthPercent).toFixed(1)}%`;
    growthColor = '#10B981';
    growthTrend = 'up';
  } else if (growthPercent < 0) {
    growthText = `Turun ${Math.abs(growthPercent).toFixed(1)}%`;
    growthColor = '#EF4444';
    growthTrend = 'down';
  }

  const comparisonLabels: Record<AnalyticsTimeFilter, string> = {
    today: 'dibanding kemarin',
    '7days': 'dibanding minggu lalu',
    month: 'dibanding bulan lalu',
    year: 'dibanding tahun lalu',
  };

  const productMap: Record<string, { name: string; qty: number }> = {};
  const categoryMap: Record<string, number> = {};
  const customerMap: Record<string, number> = {};

  for (const p of currentTransactions) {
    if (p.tx.type !== 'income') continue;
    const desc = p.tx.description || '';

    const custMatch = CUSTOMER_MATCH_REGEX.exec(desc);
    if (custMatch && custMatch[1]) {
      const custName = custMatch[1].trim();
      if (custName && custName.toLowerCase() !== 'umum') {
        customerMap[custName] = (customerMap[custName] || 0) + 1;
      }
    }

    if (!desc.includes('Pesanan:')) continue;
    const parts = desc.split(' - ');
    if (parts.length <= 1) continue;

    const itemsStr = parts.slice(1).join(' - ').replace(WA_TAG_REGEX, '');
    ITEM_QTY_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = ITEM_QTY_REGEX.exec(itemsStr)) !== null) {
      let namePart = match[1].trim();
      namePart = namePart
        .replace(/\s*\(\+[^)]+\)/g, '')
        .replace(/\s*\(\?[^)]+\)/g, '')
        .replace(/\s*\(✦[^)]+\)/g, '')
        .replace(/\s*\[Catatan:[^\]]+\]/g, '')
        .trim();
      const qty = parseInt(match[2], 10);
      if (!isNaN(qty) && namePart) {
        const cleanName = namePart.toLowerCase().trim();
        if (!productMap[cleanName]) {
          productMap[cleanName] = { name: namePart, qty: 0 };
        }
        productMap[cleanName].qty += qty;

        const cat = productCatMap.get(cleanName) || inventoryCatMap.get(cleanName) || 'Umum';
        categoryMap[cat] = (categoryMap[cat] || 0) + qty;
      }
    }
  }

  const topProducts = Object.values(productMap)
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5);
  const topCategories = Object.entries(categoryMap)
    .map(([name, qty]) => ({ name, qty }))
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5);
  const topCustomers = Object.entries(customerMap)
    .map(([name, orderCount]) => ({ name, orderCount }))
    .sort((a, b) => b.orderCount - a.orderCount)
    .slice(0, 5);

  const inventoryValue = inventory.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0),
    0
  );

  return {
    trendData,
    trendTitle,
    totalIncome,
    totalExpense,
    netProfit,
    growthText,
    growthColor,
    growthTrend,
    growthComparisonText: comparisonLabels[timeFilter],
    topProducts,
    topCategories,
    topCustomers,
    inventoryValue,
    pieData: [
      { name: 'Pemasukan', value: totalIncome },
      { name: 'Pengeluaran', value: totalExpense },
    ],
  };
};
