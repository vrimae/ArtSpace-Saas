import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseMenuPrice,
  computeCategoryCounts,
  filterPosProducts,
  formatPosPriceBadge,
  buildTransactionIdempotencyKey,
} from '../src/utils/posHelpers.ts';
import type { Product } from '../src/types/index.ts';

const sampleProducts: Product[] = [
  { id: 'p1', name: 'Keychain Custom', price: 0, image: '', category: 'Umum', costPerUnit: 0 },
  { id: 'p2', name: 'Single Bouquet', price: 0, image: '', category: 'Flower Craft', costPerUnit: 0 },
  { id: 'p3', name: 'Canvas Painting A4', price: 75000, image: '', category: 'Painting', costPerUnit: 25000 },
  { id: 'p4', name: 'Clay Mirror', price: 45000, image: '', category: 'Custom Tak Terdaftar', costPerUnit: 15000 },
];

const categories = ['Umum', 'Flower Craft', 'Painting'];

test('parseMenuPrice accepts 0 and positive numbers, rejects empty/NaN/negative', () => {
  assert.equal(parseMenuPrice('0'), 0);
  assert.equal(parseMenuPrice(0), 0);
  assert.equal(parseMenuPrice('35000'), 35000);
  assert.equal(parseMenuPrice(''), null);
  assert.equal(parseMenuPrice('abc'), null);
  assert.equal(parseMenuPrice('-500'), null);
});

test('filterPosProducts & computeCategoryCounts include Rp 0 custom products in Kasir grid', () => {
  const counts = computeCategoryCounts(sampleProducts, categories);
  assert.equal(counts.all, 4);
  assert.equal(counts['Umum'], 1);
  assert.equal(counts['Flower Craft'], 1);
  assert.equal(counts['Painting'], 1);
  assert.equal(counts.other, 1);

  const allShown = filterPosProducts(sampleProducts, categories, 'all', '');
  assert.equal(allShown.length, 4);
  assert.ok(allShown.some(p => p.name === 'Keychain Custom'));
  assert.ok(allShown.some(p => p.name === 'Single Bouquet'));

  const searched = filterPosProducts(sampleProducts, categories, 'all', 'bouquet');
  assert.equal(searched.length, 1);
  assert.equal(searched[0].id, 'p2');

  const otherOnly = filterPosProducts(sampleProducts, categories, 'other', '');
  assert.equal(otherOnly.length, 1);
  assert.equal(otherOnly[0].id, 'p4');
});

test('formatPosPriceBadge marks Rp 0 items cleanly as Custom', () => {
  const fmt = (v: number) => `Rp ${v}`;
  assert.deepEqual(formatPosPriceBadge(0, fmt), { label: 'Rp 0', isCustom: true });
  assert.deepEqual(formatPosPriceBadge(35000, fmt), { label: 'Rp 35000', isCustom: false });
});

test('buildTransactionIdempotencyKey generates unique keys per call', () => {
  const k1 = buildTransactionIdempotencyKey();
  const k2 = buildTransactionIdempotencyKey();
  assert.notEqual(k1, k2);
  assert.ok(k1.startsWith('TX-'));
});
