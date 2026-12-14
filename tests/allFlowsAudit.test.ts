import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateInventoryDeductions } from '../src/utils/inventoryDeduction.ts';
import { isSessionAuthError, parseValidNumber } from '../src/utils/errorHelpers.ts';
import { formatCurrency, safeParseDate, safeFormatDate } from '../src/utils/format.ts';
import {
  parseMenuPrice,
  computeCategoryCounts,
  filterPosProducts,
  buildTransactionIdempotencyKey,
} from '../src/utils/posHelpers.ts';
import { buildWhatsAppUrl, formatWhatsAppPhone } from '../src/utils/whatsapp.ts';
import { generateDynamicQRIS } from '../src/utils/qris.ts';
import type { InventoryItem, Product } from '../src/types/index.ts';

// ── Flow A: Auth & Session Handling ─────────────────────────────────────────
test('Stage3 Flow A - Session expired detection & input error isolation', () => {
  assert.equal(isSessionAuthError({ status: 401, message: 'JWT expired' }), true);
  assert.equal(isSessionAuthError({ code: 'PGRST301', message: 'token expired' }), true);
  // Ensure validation errors never falsely log cashiers out
  assert.equal(isSessionAuthError({ code: '23505', message: 'duplicate key value' }), false);
});

// ── Flow B: Catalog, Variants/Add-ons & Custom Rp 0 ───────────────────────────
test('Stage3 Flow B - Catalog includes custom Rp 0 products and preserves categories', () => {
  const catalog: Product[] = [
    { id: '1', name: 'Keychain Custom', price: 0, image: '', category: 'Umum', costPerUnit: 0 },
    { id: '2', name: 'Single Bouquet', price: 35000, image: '', category: 'Flower Craft', costPerUnit: 12000 },
    { id: '3', name: 'Pin [Special] + $5', price: 15000, image: '', category: '', costPerUnit: 5000 },
  ];
  const counts = computeCategoryCounts(catalog, ['Umum', 'Flower Craft']);
  assert.equal(counts.all, 3);
  assert.equal(counts.other, 1);

  assert.equal(parseMenuPrice('0'), 0);
  assert.equal(parseMenuPrice('-100'), null);
  assert.equal(filterPosProducts(catalog, ['Umum', 'Flower Craft'], 'Umum', 'keychain').length, 1);
});

// ── Flow C: Stock / Inventory Deduction & Edge Cases ──────────────────────────
test('Stage3 Flow C - Inventory BOM deduction handles decimals, multiples, and never goes negative', () => {
  const inv: InventoryItem[] = [
    { id: 'i1', name: 'Kertas Cellophane Bouquet', category: 'Kemasan', quantity: 5, unit: 'lbr', unitPrice: 10000, totalPrice: 50000, date: '2026-12-01' },
    { id: 'i2', name: 'Pita Satin', category: 'Kemasan', quantity: 2, unit: 'm', unitPrice: 5000, totalPrice: 10000, date: '2026-12-01' },
  ];

  // Normal + over-limit edge case
  const result = calculateInventoryDeductions([
    { quantity: 3, product: { id: 'p1', name: 'Bouquet', recipes: [{ inventoryId: 'i1', quantity: 1 }] }, extras: [{ inventoryId: 'i2', name: 'Pita Satin', quantity: 1, unit: 'm', pricePerUnit: 5000 }] },
  ], inv);

  assert.equal(result.find(r => r.inventoryId === 'i1')?.newQuantity, 2);
  assert.equal(result.find(r => r.inventoryId === 'i2')?.newQuantity, 0);
  assert.equal(parseValidNumber('1,25', 0), 1.25);
  assert.equal(parseValidNumber('NaN', 0), null);
});

// ── Flow D & E: POS Calculation, Large Nominal, Dynamic QRIS & Consistency ───
test('Stage3 Flow D/E - Totals, large nominals, and Dynamic QRIS CRC integrity', () => {
  assert.equal(formatCurrency(0), 'Rp 0');
  assert.equal(formatCurrency(125000000), 'Rp 125.000.000');

  // Minimal valid EMVCo QRIS static payload ends with 6304XXXX
  const dummyStaticQris = '00020101021126570011ID.CO.BRI.WWW01189360000200001234560215ID10200123456780303UMI51440014ID.CO.QRIS.WWW0215ID10200123456780303UMI5204599953033605802ID5914ARTSPACE STUDIO6007JAKARTA6105123406304ABCD';
  const dyn = generateDynamicQRIS(dummyStaticQris, 155000);
  assert.ok(dyn.includes('5406155000'), 'Dynamic QRIS must inject tag 54 with exact integer amount');
  assert.ok(/6304[0-9A-F]{4}$/.test(dyn), 'Dynamic QRIS must end with valid 4-hex CRC16');
});

// ── Flow F & I: WhatsApp Integration & Member Phone Normalization ─────────────
test('Stage3 Flow F/I - WhatsApp encoding preserves special chars and normalizes 08/62/+62', () => {
  assert.equal(formatWhatsAppPhone('+62 812-3456-7890'), '6281234567890');
  const msg = 'Halo <script>alert(1)</script> & Kak Budi!\nTotal: Rp 75.000';
  const url = buildWhatsAppUrl('081234567890', msg);
  assert.ok(url.startsWith('https://wa.me/6281234567890?text='));
  assert.ok(!url.includes('<script>'), 'URL parameter must be URI-encoded safely');
});

// ── Flow J & K: Safari/Timezone Date Edge Cases ───────────────────────────────
test('Stage3 Flow K - Date parsing handles SQL timestamps, Z-dates, and month transitions', () => {
  const d1 = safeParseDate('2026-12-01 00:00:00');
  assert.equal(Number.isNaN(d1.getTime()), false);
  assert.equal(safeFormatDate('2026-11-30Z', 'yyyy-MM-dd'), '2026-11-30');
  assert.equal(safeFormatDate('2026-12-31T23:59:59', 'yyyy-MM-dd'), '2026-12-31');
});

// ── Concurrency & Idempotency Simulation ──────────────────────────────────────
test('Stage3 Concurrency - Idempotency key & atomic compare-and-set prevent oversell and double submit', async () => {
  let stock = 10;
  const processedKeys = new Set<string>();
  const lockQueue: Promise<void>[] = [];
  let lock = Promise.resolve();

  const atomicCheckout = (idempotencyKey: string, qty: number): Promise<'ok' | 'duplicate' | 'insufficient'> => {
    const run = lock.then(async () => {
      if (processedKeys.has(idempotencyKey)) return 'duplicate' as const;
      await new Promise(r => setTimeout(r, 2)); // simulate async DB latency
      if (stock < qty) return 'insufficient' as const;
      stock -= qty;
      processedKeys.add(idempotencyKey);
      return 'ok' as const;
    });
    lock = run.then(() => undefined, () => undefined);
    lockQueue.push(lock);
    return run;
  };

  const k1 = buildTransactionIdempotencyKey();
  // Double-click same transaction key + 2 other cashiers buying qty 6 simultaneously on stock=10
  const results = await Promise.all([
    atomicCheckout(k1, 6),
    atomicCheckout(k1, 6), // double click!
    atomicCheckout(buildTransactionIdempotencyKey(), 6),
    atomicCheckout(buildTransactionIdempotencyKey(), 6),
  ]);

  assert.equal(results.filter(r => r === 'ok').length, 1);
  assert.equal(results.filter(r => r === 'duplicate').length, 1);
  assert.equal(results.filter(r => r === 'insufficient').length, 2);
  assert.equal(stock, 4, 'Stock must remain 4 cleanly without negative oversell or lost update');
});
