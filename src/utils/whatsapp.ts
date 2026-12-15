export type WaProvider = 'fonnte' | 'watzap';

export interface WaGatewayConfig {
  token: string;
  url: string;
  provider: WaProvider;
  numberKey: string;
  customTemplate: string;
  shopName: string;
}

/**
 * Normalizes Indonesian phone numbers into WhatsApp international digits (628...).
 * Handles leading 0, 8, +62, spaces/dashes, and accidental 620... prefixes.
 */
export function formatWhatsAppPhone(raw: string): string {
  let digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('620')) {
    digits = '62' + digits.replace(/^620+/, '');
  } else if (digits.startsWith('0')) {
    digits = '62' + digits.replace(/^0+/, '');
  } else if (digits.startsWith('8')) {
    digits = '62' + digits;
  }
  if (digits.length < 9 || digits.length > 16) return '';
  return digits;
}

/**
 * Extracts core subscriber digits (without leading 62 or 0) for [WA: ...] tags.
 */
export function extractCorePhone(raw: string): string {
  const formatted = formatWhatsAppPhone(raw);
  if (formatted) return formatted.replace(/^62/, '');
  return (raw || '').replace(/\D/g, '').replace(/^(620*|0+)/, '');
}

/**
 * Loads store WhatsApp template & shop info from user metadata.
 */
export function normalizeWaConfig(meta: Record<string, unknown> | undefined | null): WaGatewayConfig {
  const m = meta || {};
  return {
    token: '',
    url: '',
    provider: 'fonnte',
    numberKey: '',
    customTemplate: String(m.wa_custom_template || ''),
    shopName: String(m.shop_name || 'Vrimae').trim() || 'Vrimae',
  };
}

/**
 * Builds a pre-filled WhatsApp click-to-chat URL.
 */
export function buildWhatsAppUrl(rawPhone: string, message: string): string {
  const phone = formatWhatsAppPhone(rawPhone);
  if (!phone) return '';
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

/**
 * Synchronously opens a blank tab inside the user's click gesture so async
 * payment saving does not trigger browser popup blockers before redirecting to wa.me.
 */
export function openPendingWhatsAppTab(rawPhone: string): Window | null {
  if (typeof window === 'undefined') return null;
  if (!formatWhatsAppPhone(rawPhone)) return null;
  try {
    const win = window.open('', '_blank');
    if (win) {
      try {
        win.document.write(
          '<!doctype html><html><body style="font-family:sans-serif;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;"><div style="text-align:center;"><h3 style="margin-bottom:8px;">Memverifikasi pembayaran...</h3><p style="color:#94a3b8;font-size:14px;">Menyiapkan pesan WhatsApp untuk pelanggan.</p></div></body></html>'
        );
      } catch {
        // Ignore document write restrictions in hardened webviews
      }
    }
    return win;
  } catch {
    return null;
  }
}

/**
 * Redirects a pre-opened tab to `wa.me` (or opens a new tab if none was pre-opened).
 * Returns true if a window reference was obtained.
 */
export function openWhatsAppWithMessage(
  rawPhone: string,
  message: string,
  preOpenedTab?: Window | null
): boolean {
  const url = buildWhatsAppUrl(rawPhone, message);
  if (!url) {
    closePendingWhatsAppTab(preOpenedTab);
    return false;
  }
  if (preOpenedTab && !preOpenedTab.closed) {
    preOpenedTab.location.href = url;
    return true;
  }
  if (typeof window !== 'undefined') {
    const opened = window.open(url, '_blank');
    return Boolean(opened);
  }
  return false;
}

export function closePendingWhatsAppTab(tab?: Window | null): void {
  if (!tab) return;
  try {
    if (!tab.closed) tab.close();
  } catch {
    // Ignore close errors
  }
}

/**
 * Determines whether WhatsApp should auto-open after checkout/settlement:
 * only when user explicitly opts in and the phone number is valid.
 */
export function shouldAutoOpenWhatsApp(rawPhone: string, autoOpenEnabled: boolean): boolean {
  if (!autoOpenEnabled) return false;
  return Boolean(formatWhatsAppPhone(rawPhone));
}
