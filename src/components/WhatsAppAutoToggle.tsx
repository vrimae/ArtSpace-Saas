import { MessageCircle } from 'lucide-react';

interface WhatsAppAutoToggleProps {
  value: boolean;
  onChange: (next: boolean) => void;
  label?: string;
}

/**
 * Pilihan eksplisit sebelum checkout/pelunasan agar WhatsApp tidak otomatis terbuka
 * jika kasir hanya ingin mencatat data member tanpa menunggu WhatsApp loading.
 */
const WhatsAppAutoToggle = ({
  value,
  onChange,
  label = 'Kirim pesan WhatsApp setelah bayar?',
}: WhatsAppAutoToggleProps) => (
  <div
    style={{
      marginBottom: '0.9rem',
      padding: '0.65rem 0.75rem',
      borderRadius: '10px',
      background: 'var(--color-surface-alt)',
      border: '1px solid var(--color-border)',
    }}
  >
    <div
      style={{
        fontSize: '0.78rem',
        fontWeight: 700,
        color: 'var(--color-text-secondary)',
        marginBottom: '0.45rem',
        display: 'flex',
        alignItems: 'center',
        gap: '0.35rem',
      }}
    >
      <MessageCircle size={14} color="#22C55E" /> {label}
    </div>
    <div style={{ display: 'flex', gap: '0.5rem' }}>
      <button
        type="button"
        onClick={() => onChange(false)}
        style={{
          flex: 1,
          padding: '0.5rem 0.6rem',
          borderRadius: '8px',
          border: `1.5px solid ${!value ? 'var(--color-primary)' : 'var(--color-border)'}`,
          background: !value ? 'rgba(236, 72, 153, 0.1)' : 'var(--color-surface)',
          color: !value ? 'var(--color-primary)' : 'var(--color-text-secondary)',
          fontWeight: 700,
          fontSize: '0.78rem',
          cursor: 'pointer',
        }}
      >
        Tidak (Cepat)
      </button>
      <button
        type="button"
        onClick={() => onChange(true)}
        style={{
          flex: 1,
          padding: '0.5rem 0.6rem',
          borderRadius: '8px',
          border: `1.5px solid ${value ? '#16A34A' : 'var(--color-border)'}`,
          background: value ? 'rgba(34, 197, 94, 0.12)' : 'var(--color-surface)',
          color: value ? '#16A34A' : 'var(--color-text-secondary)',
          fontWeight: 700,
          fontSize: '0.78rem',
          cursor: 'pointer',
        }}
      >
        Ya, Buka WhatsApp
      </button>
    </div>
  </div>
);

export default WhatsAppAutoToggle;
