import * as XLSX from 'xlsx';
import { formatCurrency } from './format.ts';

export interface ExportTransactionRow {
  id?: string;
  tipe?: string;
  'metode pembayaran'?: string;
  amount: number;
  category: string;
  description: string;
  date: string;
  'nama pelanggan'?: string;
  'category menu'?: string;
}

export interface ExportProductRef {
  id: string;
  name: string;
  price: number;
  category: string;
}

const TOKEN_QTY_REGEX = /(?:^|,\s*)(.*?)\s*\((\d+)x\)/g;

const cleanExportItemToken = (raw: string): string =>
  raw
    .replace(/\s*\(\+[^)]+\)/g, '')
    .replace(/\s*\(\?[^)]+\)/g, '')
    .replace(/\s*\(✦[^)]+\)/g, '')
    .replace(/\s*\[Catatan:[^\]]+\]/g, '')
    .replace(/\s*\[WA:\s*[^\]]+\]/gi, '')
    .trim();

/**
 * Agregasi penjualan menu & pelanggan dalam satu lintasan O(N + M),
 * menggantikan loop nested `new RegExp` O(N * M).
 */
export const aggregateMenuAndCustomerSales = (
  salesTx: ExportTransactionRow[],
  products: ExportProductRef[]
) => {
  const productByName = new Map<string, ExportProductRef>();
  for (const p of products) {
    const key = (p.name || '').trim().toLowerCase();
    if (key && !productByName.has(key)) {
      productByName.set(key, p);
    }
  }

  const menuSales: Record<string, { qty: number; revenue: number; category: string }> = {};
  const customers: Record<string, { orders: number; spent: number; favMenus: Record<string, number>; lastVisit: string }> = {};

  for (const tx of salesTx) {
    const desc = String(tx.description || '');
    const custName = tx['nama pelanggan'] || '-';
    if (custName !== '-') {
      if (!customers[custName]) {
        customers[custName] = { orders: 0, spent: 0, favMenus: {}, lastVisit: tx.date };
      }
      customers[custName].orders += 1;
      customers[custName].spent += Number(tx.amount) || 0;
      if (tx.date > customers[custName].lastVisit) customers[custName].lastVisit = tx.date;
    }

    TOKEN_QTY_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = TOKEN_QTY_REGEX.exec(desc)) !== null) {
      const cleaned = cleanExportItemToken(match[1]);
      if (!cleaned) continue;
      const product = productByName.get(cleaned.toLowerCase());
      if (!product) continue;

      const qty = parseInt(match[2], 10) || 1;
      if (!menuSales[product.name]) {
        menuSales[product.name] = { qty: 0, revenue: 0, category: product.category };
      }
      menuSales[product.name].qty += qty;
      menuSales[product.name].revenue += qty * product.price;

      if (custName !== '-' && customers[custName]) {
        customers[custName].favMenus[product.name] = (customers[custName].favMenus[product.name] || 0) + 1;
      }
    }
  }

  return { menuSales, customers };
};

// ── Helpers ──
const autoSizeCols = <T extends object>(data: T[], headers: string[]) => {
  return headers.map(key => {
    let maxLength = key.length;
    data.forEach(row => {
      const val = (row as Record<string, unknown>)[key];
      if (val !== null && val !== undefined) {
        const strVal = String(val);
        if (strVal.length > maxLength) maxLength = strVal.length;
      }
    });
    return { wch: Math.min(maxLength + 4, 50) };
  });
};

// ═══════════════════════════════════════════════════════════
// Simple CSV export (UTF-8 BOM compatible with Excel Windows/macOS)
// ═══════════════════════════════════════════════════════════
export const exportToCSV = <T extends object>(filename: string, data: T[]) => {
  if (data.length === 0) return;
  const escapeCsvCell = (val: unknown) => {
    const str = val === null || val === undefined ? '' : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };
  const headers = Object.keys(data[0]).map(escapeCsvCell).join(',');
  const rows = data.map(obj =>
    Object.values(obj).map(escapeCsvCell).join(',')
  ).join('\n');
  const csvContent = `\uFEFF${headers}\n${rows}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${filename}.csv`);
};

// ═══════════════════════════════════════════════════════════
// Simple export (for Inventory page)
// ═══════════════════════════════════════════════════════════
export const exportToExcel = <T extends object>(filename: string, data: T[]) => {
  if (data.length === 0) return;
  const formattedData = data.map(row => {
    const newRow: Record<string, unknown> = { ...(row as Record<string, unknown>) };
    if (typeof newRow.unitPrice === 'number' && newRow.unitPrice) newRow.unitPrice = formatCurrency(newRow.unitPrice);
    if (typeof newRow.totalPrice === 'number' && newRow.totalPrice) newRow.totalPrice = formatCurrency(newRow.totalPrice);
    return newRow;
  });
  const worksheet = XLSX.utils.json_to_sheet(formattedData);
  const keys = Object.keys(formattedData[0]);
  worksheet['!cols'] = autoSizeCols(formattedData, keys);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Data');
  XLSX.writeFile(workbook, `${filename}.xlsx`);
};

// ═══════════════════════════════════════════════════════════
// Advanced multi-sheet export (for Finance page)
// ═══════════════════════════════════════════════════════════
export const exportToExcelAdvanced = (
  filename: string,
  transactions: ExportTransactionRow[],
  products: ExportProductRef[]
) => {
  if (transactions.length === 0) return;

  const workbook = XLSX.utils.book_new();

  // ── Parse shared data dalam 1 pass O(N + M) ──
  const salesTx = transactions.filter(t => t.tipe === 'income');
  const { menuSales, customers } = aggregateMenuAndCustomerSales(salesTx, products);
  const menuRanking = Object.entries(menuSales).sort((a, b) => b[1].qty - a[1].qty);
  const totalSold = menuRanking.reduce((s, [, v]) => s + v.qty, 0);
  const custRanking = Object.entries(customers).sort((a, b) => b[1].orders - a[1].orders);

  // ═══════════════════════════════════════════════════
  // SHEET 1: Riwayat Transaksi
  // ═══════════════════════════════════════════════════
  const ws1Data = transactions.map((t, idx) => ({
    'No': idx + 1,
    'Tanggal': t.date,
    'Tipe': t.tipe === 'income' ? 'Pemasukan' : 'Pengeluaran',
    'Metode Pembayaran': t['metode pembayaran'] || '-',
    'Kategori': t.category,
    'Deskripsi': t.description,
    'Nama Pelanggan': t['nama pelanggan'] || '-',
    'Kategori Menu': t['category menu'] || '-',
    'Jumlah (Rp)': formatCurrency(t.amount),
  }));

  const ws1 = XLSX.utils.json_to_sheet(ws1Data);
  ws1['!cols'] = autoSizeCols(ws1Data, Object.keys(ws1Data[0]));
  XLSX.utils.book_append_sheet(workbook, ws1, 'Riwayat Transaksi');

  // ═══════════════════════════════════════════════════
  // SHEET 2: Analisis Menu
  // ═══════════════════════════════════════════════════
  const menuRows = menuRanking.map(([name, data], idx) => {
    const catLabel = data.category || 'Umum';
    const pct = totalSold > 0 ? ((data.qty / totalSold) * 100).toFixed(1) + '%' : '0%';
    return [idx + 1, name, catLabel, data.qty, formatCurrency(data.revenue), pct];
  });

  menuRows.push(['', 'TOTAL', '', totalSold, formatCurrency(menuRanking.reduce((s, [, v]) => s + v.revenue, 0)), '100%']);

  const catSales: Record<string, { qty: number; revenue: number }> = {};
  menuRanking.forEach(([, data]) => {
    const catLabel = data.category || 'Umum';
    if (!catSales[catLabel]) catSales[catLabel] = { qty: 0, revenue: 0 };
    catSales[catLabel].qty += data.qty;
    catSales[catLabel].revenue += data.revenue;
  });

  const catRows = Object.entries(catSales).sort((a, b) => b[1].qty - a[1].qty).map(([cat, data]) => {
    const pct = totalSold > 0 ? ((data.qty / totalSold) * 100).toFixed(1) + '%' : '0%';
    return [cat, data.qty, formatCurrency(data.revenue), pct];
  });

  const ws2Data = [
    ['📊 ANALISIS PENJUALAN MENU'],
    ['(Pilih tabel ini di Excel lalu Insert -> Chart -> Bar Chart)'],
    [],
    ['Peringkat', 'Nama Menu', 'Kategori', 'Jumlah Terjual', 'Pendapatan (Rp)', 'Persentase'],
    ...menuRows,
    [], [],
    ['🥧 DISTRIBUSI PER KATEGORI'],
    ['(Pilih tabel ini di Excel lalu Insert -> Chart -> Pie Chart)'],
    [],
    ['Kategori', 'Jumlah Terjual', 'Pendapatan (Rp)', 'Persentase'],
    ...catRows
  ];

  const ws2 = XLSX.utils.aoa_to_sheet(ws2Data);
  ws2['!cols'] = [{ wch: 15 }, { wch: 30 }, { wch: 15 }, { wch: 15 }, { wch: 20 }, { wch: 15 }];
  XLSX.utils.book_append_sheet(workbook, ws2, 'Analisis Menu');

  // ═══════════════════════════════════════════════════
  // SHEET 3: Analisis Pelanggan
  // ═══════════════════════════════════════════════════
  const custRows = custRanking.map(([name, data], idx) => {
    const fav = Object.entries(data.favMenus).sort((a, b) => b[1] - a[1])[0];
    const avg = data.orders > 0 ? Math.round(data.spent / data.orders) : 0;
    return [idx + 1, name, data.orders, formatCurrency(data.spent), formatCurrency(avg), fav ? `${fav[0]} (${fav[1]}x)` : '-', data.lastVisit];
  });

  const topSpendersRows = [...custRanking].sort((a, b) => b[1].spent - a[1].spent).slice(0, 10).map(([name, data], idx) => {
    return [idx + 1, name, formatCurrency(data.spent), data.orders];
  });

  const ws3Data = [
    ['👥 ANALISIS PELANGGAN'],
    [`Total pelanggan unik: ${custRanking.length}`],
    [],
    ['Peringkat', 'Nama Pelanggan', 'Total Pesanan', 'Total Belanja (Rp)', 'Rata-rata (Rp)', 'Menu Favorit', 'Kunjungan Terakhir'],
    ...custRows,
    [], [],
    ['💰 TOP PELANGGAN (TOTAL BELANJA)'],
    ['(Pilih tabel ini di Excel lalu Insert -> Chart -> Bar Chart)'],
    [],
    ['Peringkat', 'Nama Pelanggan', 'Total Belanja (Rp)', 'Jumlah Pesanan'],
    ...topSpendersRows
  ];

  const ws3 = XLSX.utils.aoa_to_sheet(ws3Data);
  ws3['!cols'] = [{ wch: 10 }, { wch: 25 }, { wch: 15 }, { wch: 20 }, { wch: 20 }, { wch: 30 }, { wch: 15 }];
  XLSX.utils.book_append_sheet(workbook, ws3, 'Analisis Pelanggan');

  // ═══════════════════════════════════════════════════
  // SHEET 4: Ringkasan Keuangan
  // ═══════════════════════════════════════════════════
  const totalIncome = transactions.filter(t => t.tipe === 'income').reduce((s, t) => s + t.amount, 0);
  const totalExpense = transactions.filter(t => t.tipe === 'expense').reduce((s, t) => s + t.amount, 0);
  const profit = totalIncome - totalExpense;
  const margin = totalIncome > 0 ? ((profit / totalIncome) * 100).toFixed(1) + '%' : '0%';

  const dailyData: Record<string, { income: number; expense: number }> = {};
  transactions.forEach(t => {
    const dayKey = String(t.date || '').substring(0, 10);
    if (!dailyData[dayKey]) dailyData[dayKey] = { income: 0, expense: 0 };
    if (t.tipe === 'income') dailyData[dayKey].income += t.amount;
    else dailyData[dayKey].expense += t.amount;
  });

  const dailyRows = Object.entries(dailyData)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, data]) => {
      const dailyProfit = data.income - data.expense;
      return [date, formatCurrency(data.income), formatCurrency(data.expense), formatCurrency(dailyProfit)];
    });

  const paymentStats: Record<string, number> = { Tunai: 0, 'Non-Tunai (QRIS/Transfer/E-Wallet)': 0 };
  transactions.forEach(t => {
    const method = t['metode pembayaran'];
    if (t.tipe === 'income' && method && method !== '-') {
      if (method === 'Tunai') {
        paymentStats['Tunai'] += t.amount;
      } else {
        paymentStats['Non-Tunai (QRIS/Transfer/E-Wallet)'] += t.amount;
      }
    }
  });

  const ws4Data = [
    ['💰 RINGKASAN KEUANGAN'],
    [],
    ['Total Pemasukan (Rp)', formatCurrency(totalIncome)],
    ['Total Pengeluaran (Rp)', formatCurrency(totalExpense)],
    ['Laba Bersih (Rp)', formatCurrency(profit)],
    ['Margin Keuntungan', margin],
    [], [],
    ['💳 METODE PEMBAYARAN (PENDAPATAN)'],
    ['(Pilih tabel ini di Excel lalu Insert -> Chart -> Pie Chart)'],
    [],
    ['Metode', 'Total Pendapatan (Rp)'],
    ['Tunai', formatCurrency(paymentStats['Tunai'])],
    ['Non-Tunai (QRIS/Transfer/E-Wallet)', formatCurrency(paymentStats['Non-Tunai (QRIS/Transfer/E-Wallet)'])],
    [], [],
    ['📅 DATA HARIAN (PEMASUKAN VS PENGELUARAN)'],
    ['(Pilih tabel ini di Excel lalu Insert -> Chart -> Line Chart)'],
    [],
    ['Tanggal', 'Pemasukan (Rp)', 'Pengeluaran (Rp)', 'Laba Harian (Rp)'],
    ...dailyRows
  ];

  const ws4 = XLSX.utils.aoa_to_sheet(ws4Data);
  ws4['!cols'] = [{ wch: 34 }, { wch: 25 }, { wch: 25 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(workbook, ws4, 'Ringkasan Keuangan');

  XLSX.writeFile(workbook, `${filename}.xlsx`);
};

const downloadBlob = (blob: Blob, filename: string) => {
  const link = document.createElement('a');
  if (link.download !== undefined) {
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
};
