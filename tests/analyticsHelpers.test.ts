import assert from 'node:assert/strict';
import test from 'node:test';
import { computeAnalyticsMetrics } from '../src/utils/analyticsHelpers.ts';
import type { Transaction, InventoryItem, Product } from '../src/types/index.ts';

test('computeAnalyticsMetrics accurately computes metrics in O(N+M) including exact month start boundaries', () => {
  const now = new Date('2026-12-14T15:00:00');
  const txs: Transaction[] = [
    {
      id: 't1',
      type: 'income',
      amount: 100000,
      category: 'Penjualan',
      description: '[QRIS] Pesanan: Rina - Single Bouquet (+ Cellophane) (2x) [WA: 08123]',
      date: '2026-12-14T10:00:00',
    },
    {
      id: 't2',
      type: 'expense',
      amount: 25000,
      category: 'Operasional',
      description: 'Beli lakban',
      date: '2026-12-14T11:00:00',
    },
    {
      id: 't3',
      type: 'income',
      amount: 80000,
      category: 'Penjualan',
      description: '[Tunai] Pesanan: Umum - Single Bouquet (1x)',
      // Exact start of previous month (00:00:00) must be included in previous comparison!
      date: '2026-11-01T00:00:00',
    },
  ];
  const products: Product[] = [
    { id: 'p1', name: 'Single Bouquet', price: 50000, image: '', category: 'Flower Craft', costPerUnit: 20000 },
  ];
  const inventory: InventoryItem[] = [
    { id: 'i1', name: 'Kertas Cellophane', category: 'Kemasan', quantity: 10, unit: 'pack', unitPrice: 15000, totalPrice: 150000, date: '2026-12-01' },
  ];

  const todayStats = computeAnalyticsMetrics(txs, inventory, products, 'today', now);
  assert.equal(todayStats.totalIncome, 100000);
  assert.equal(todayStats.totalExpense, 25000);
  assert.equal(todayStats.netProfit, 75000);
  assert.equal(todayStats.topProducts[0]?.name, 'Single Bouquet');
  assert.equal(todayStats.topProducts[0]?.qty, 2);
  assert.equal(todayStats.topCategories[0]?.name, 'Flower Craft');
  assert.equal(todayStats.topCustomers[0]?.name, 'Rina');
  assert.equal(todayStats.inventoryValue, 150000);

  const monthStats = computeAnalyticsMetrics(txs, inventory, products, 'month', now);
  assert.equal(monthStats.totalIncome, 100000);
  // Previous month had Rp 80.000 -> growth = (100000 - 80000) / 80000 = +25.0%
  assert.equal(monthStats.growthText, 'Naik 25.0%');
});
