import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateInventoryDeductions } from '../src/utils/inventoryDeduction.ts';
import type { InventoryItem } from '../src/types/index.ts';

const baseInventory: InventoryItem[] = [
  {
    id: 'inv-cellophane',
    name: 'Kertas Cellophane Bouquet',
    category: 'Kemasan / Packaging',
    quantity: 5,
    unit: 'pack',
    unitPrice: 35000,
    totalPrice: 175000,
    date: '2026-11-30',
  },
  {
    id: 'inv-matcha',
    name: 'Matcha Powder Uji Premium',
    category: 'Bahan Baku / Material',
    quantity: 30,
    unit: 'pack',
    unitPrice: 65000,
    totalPrice: 1950000,
    date: '2026-11-30',
  },
  {
    id: 'inv-cookie',
    name: 'Choco Soft Cookie',
    category: 'Barang / Produk Utama',
    quantity: 35,
    unit: 'pcs',
    unitPrice: 10000,
    totalPrice: 350000,
    date: '2026-11-30',
  },
];

test('stok sebelum - qty terjual = stok sesudah via resep (Single Bouquet -> Kertas Cellophane)', () => {
  const deductions = calculateInventoryDeductions(
    [
      {
        quantity: 1,
        product: {
          id: 'prod-single-bouquet',
          name: 'Single Bouquet',
          recipes: [{ inventoryId: 'inv-cellophane', quantity: 1 }],
        },
      },
      {
        quantity: 2,
        product: {
          id: 'prod-matcha',
          name: 'Iced Matcha Latte',
          recipes: [{ inventoryId: 'inv-matcha', quantity: 1 }],
        },
      },
    ],
    baseInventory
  );

  const cellophane = deductions.find((d) => d.inventoryId === 'inv-cellophane');
  const matcha = deductions.find((d) => d.inventoryId === 'inv-matcha');

  assert.ok(cellophane, 'Kertas Cellophane Bouquet should be deducted');
  assert.equal(cellophane.previousQuantity - cellophane.deductedQuantity, cellophane.newQuantity);
  assert.equal(cellophane.newQuantity, 4);

  assert.ok(matcha, 'Matcha Powder should be deducted');
  assert.equal(matcha.previousQuantity - matcha.deductedQuantity, matcha.newQuantity);
  assert.equal(matcha.newQuantity, 28);
});

test('stok sebelum - qty terjual = stok sesudah via fallback nama produk jadi', () => {
  const deductions = calculateInventoryDeductions(
    [
      {
        quantity: 3,
        product: {
          id: 'prod-cookie',
          name: 'Choco Soft Cookie',
        },
      },
    ],
    baseInventory
  );

  assert.equal(deductions.length, 1);
  assert.equal(deductions[0].previousQuantity, 35);
  assert.equal(deductions[0].deductedQuantity, 3);
  assert.equal(deductions[0].newQuantity, 32);
  assert.equal(deductions[0].newTotalPrice, 320000);
});
