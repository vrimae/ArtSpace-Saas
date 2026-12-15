import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatWhatsAppPhone,
  extractCorePhone,
  normalizeWaConfig,
  buildWhatsAppUrl,
  openWhatsAppWithMessage,
  closePendingWhatsAppTab,
  shouldAutoOpenWhatsApp,
} from '../src/utils/whatsapp.ts';

test('formatWhatsAppPhone & extractCorePhone normalize Indonesian numbers cleanly', () => {
  assert.equal(formatWhatsAppPhone('0812-3456-7890'), '6281234567890');
  assert.equal(formatWhatsAppPhone('81234567890'), '6281234567890');
  assert.equal(formatWhatsAppPhone('+62 812 3456 7890'), '6281234567890');
  assert.equal(formatWhatsAppPhone('62081234567890'), '6281234567890');
  assert.equal(formatWhatsAppPhone('12345'), '');

  assert.equal(extractCorePhone('081234567890'), '81234567890');
  assert.equal(extractCorePhone('62081234567890'), '81234567890');
});

test('normalizeWaConfig loads shop name and custom WhatsApp template cleanly', () => {
  const cfg = normalizeWaConfig({
    shop_name: ' ArtSpace Studio ',
    wa_custom_template: 'Halo {nama}, total {total}',
  });
  assert.equal(cfg.shopName, 'ArtSpace Studio');
  assert.equal(cfg.customTemplate, 'Halo {nama}, total {total}');
});

test('buildWhatsAppUrl encodes pre-filled message for wa.me without gateway token', () => {
  const url = buildWhatsAppUrl('081234567890', 'Halo Kak Budi!\nTotal: Rp 155.000');
  assert.ok(url.startsWith('https://wa.me/6281234567890?text='));
  assert.match(decodeURIComponent(url.split('?text=')[1]), /Halo Kak Budi!\nTotal: Rp 155\.000/);

  assert.equal(buildWhatsAppUrl('123', 'abc'), '');
});

test('openWhatsAppWithMessage redirects pre-opened tab directly or closes invalid tab', () => {
  const mockTab = {
    closed: false,
    location: { href: 'about:blank' },
    close() {
      this.closed = true;
    },
  } as unknown as Window;

  const ok = openWhatsAppWithMessage('081234567890', 'Struk Anda', mockTab);
  assert.equal(ok, true);
  assert.equal(mockTab.location.href, 'https://wa.me/6281234567890?text=Struk%20Anda');

  const invalidTab = {
    closed: false,
    location: { href: 'about:blank' },
    close() {
      this.closed = true;
    },
  } as unknown as Window;
  const bad = openWhatsAppWithMessage('12', 'Struk Anda', invalidTab);
  assert.equal(bad, false);
  assert.equal(invalidTab.closed, true);

  closePendingWhatsAppTab(mockTab);
  assert.equal(mockTab.closed, true);
});

test('shouldAutoOpenWhatsApp requires explicit opt-in and valid Indonesian phone', () => {
  assert.equal(shouldAutoOpenWhatsApp('081234567890', false), false);
  assert.equal(shouldAutoOpenWhatsApp('081234567890', true), true);
  assert.equal(shouldAutoOpenWhatsApp('12345', true), false);
  assert.equal(shouldAutoOpenWhatsApp('', true), false);
});
