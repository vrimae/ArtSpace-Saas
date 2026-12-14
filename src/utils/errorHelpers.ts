/**
 * Determines whether a Supabase / PostgREST error genuinely indicates an expired
 * or unauthorized session (instead of treating general input/DB errors like
 * "invalid input syntax" as expired sessions).
 */
export function isSessionAuthError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { code?: unknown; message?: unknown };
  const code = String(errObj.code || '');
  const msg = String(errObj.message || '').toLowerCase();
  return (
    code === 'PGRST301' ||
    code === '42501' ||
    msg.includes('jwt') ||
    msg.includes('expired') ||
    msg.includes('banned') ||
    msg.includes('user_not_found') ||
    msg.includes('refresh_token') ||
    msg.includes('refresh token')
  );
}

/**
 * Parses localized numeric inputs (supports comma decimals) and validates
 * optional minimum value, returning null when invalid.
 */
export function parseValidNumber(raw: string | number, minValue = 0): number | null {
  const num = typeof raw === 'number' ? raw : parseFloat(String(raw || '').replace(',', '.').trim());
  if (!Number.isFinite(num) || num < minValue) return null;
  return num;
}

/**
 * Mengambil pesan error yang ramah pengguna dari object unknown.
 */
export function getErrorMessage(error: unknown, fallback = 'Terjadi kesalahan.'): string {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const msg = (error as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  return fallback;
}
