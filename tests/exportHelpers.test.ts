import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateMenuAndCustomerSales } from '../src/utils/export.ts';

test('aggregateMenuAndCustomerSales parses special regex chars & addons in O(N+M)', () => {
  const products = [
    { id: 'p1', name: 'Pin [Special] + $5', price: 15000, category: 'Umum' },
    { id: 'p2', name: 'Single Bouquet', price: 35000, category: 'Flower Craft' },
  ];
  const salesTx = [
    {
      tipe: 'income',
      amount: 65000,
      category: 'Penjualan',
      description: 'Pin [Special] + $5 (2x), Single Bouquet (+ Cellophane) (1x) [WA: 08123]',
      date: '2026-12-14T10:00:00',
      'nama pelanggan': 'Nadia',
    },
  ];

  const { menuSales, customers } = aggregateMenuAndCustomerSales(salesTx, products);
  assert.equal(menuSales['Pin [Special] + $5']?.qty, 2);
  assert.equal(menuSales['Pin [Special] + $5']?.revenue, 30000);
  assert.equal(menuSales['Single Bouquet']?.qty, 1);
  assert.equal(customers['Nadia']?.orders, 1);
  assert.equal(customers['Nadia']?.favMenus['Pin [Special] + $5'], 1);
});
