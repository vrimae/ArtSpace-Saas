import { useState, useEffect, useMemo } from 'react';
import { getTransactions, addTransaction, updateTransaction, deleteTransaction, getProducts } from '../utils/storage';
import { exportToCSV, exportToExcelAdvanced } from '../utils/export';
import type { Transaction, Product } from '../types';
import { format } from 'date-fns';
import { Plus, Download, Pencil, Trash2, Calendar, X } from 'lucide-react';
import { useToast } from './Toast';
import { formatCurrencyInput } from '../utils/currencyInput';
import { formatCurrency, safeFormatDate } from '../utils/format';
import { getErrorMessage, parseValidNumber } from '../utils/errorHelpers';

const Finance = () => {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [exportConfirm, setExportConfirm] = useState<{ type: 'CSV' | 'Excel'; count: number } | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'daily' | 'monthly'>('all');
  const [selectedDate, setSelectedDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [selectedMonth, setSelectedMonth] = useState(format(new Date(), 'yyyy-MM'));
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const PAGE_SIZE = 50;
  const { showToast } = useToast();
  
  const [formData, setFormData] = useState({
    type: 'expense',
    amount: '',
    category: 'Supply',
    description: '',
    paymentMethod: 'Tunai',
    date: format(new Date(), 'yyyy-MM-dd')
  });

  const fetchData = async (pageNum = 0, append = false) => {
    if (!append) setLoading(true);
    const [txData, prodData] = await Promise.all([
      getTransactions(PAGE_SIZE, pageNum * PAGE_SIZE), 
      getProducts()
    ]);
    
    if (append) {
      setTransactions(prev => [...prev, ...txData]);
    } else {
      setTransactions(txData);
    }
    setProducts(prodData);
    setHasMore(txData.length === PAGE_SIZE);
    if (!append) setLoading(false);
  };

  useEffect(() => {
    let cancelled = false;
    Promise.all([getTransactions(PAGE_SIZE, 0), getProducts()]).then(([txData, prodData]) => {
      if (cancelled) return;
      setTransactions(txData);
      setProducts(prodData);
      setHasMore(txData.length === PAGE_SIZE);
      setPage(0);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadMore = () => {
    const nextPage = page + 1;
    setPage(nextPage);
    fetchData(nextPage, true);
  };

  const openAddModal = () => {
    setEditingId(null);
    setFormData({ type: 'expense', amount: '', category: 'Supply', description: '', paymentMethod: 'Tunai', date: format(new Date(), 'yyyy-MM-dd') });
    setIsModalOpen(true);
  };

  const openEditModal = (t: Transaction) => {
    setEditingId(t.id);
    let dateStr = t?.date || '';
    try { dateStr = safeFormatDate(t.date, 'yyyy-MM-dd'); } catch { /* ignore */ }
    
    let currentDesc = String(t?.description || '');
    let currentMethod = 'Tunai';
    const match = currentDesc.match(/^\[(.*?)\]\s/);
    if (match) {
      currentMethod = match[1];
      currentDesc = currentDesc.replace(match[0], '').trim();
    }

    setFormData({ type: t.type, amount: String(t?.amount || '0'), category: t?.category || 'Supply', description: currentDesc, paymentMethod: currentMethod, date: dateStr });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    let actionName = "Admin";
    let actionReason = "Edit Transaksi";
    
    if (editingId) {
      const name = window.prompt('Masukkan Nama Anda (wajib untuk edit):');
      if (!name) return;
      const reason = window.prompt('Masukkan Alasan perubahan (wajib):');
      if (!reason) return;
      actionName = name;
      actionReason = reason;
    }

    const parsedAmount = parseValidNumber(formData.amount, 0.01);
    if (parsedAmount === null) {
      showToast('error', 'Nominal Tidak Valid', 'Masukkan nominal transaksi berupa angka lebih dari 0.');
      return;
    }

    setIsSubmitting(true);
    const finalDesc = formData.paymentMethod ? `[${formData.paymentMethod}] ${formData.description.trim()}` : formData.description.trim();
    try {
      if (editingId) {
        await updateTransaction(editingId, { 
          type: formData.type as 'income' | 'expense', 
          amount: parsedAmount, 
          category: formData.category, 
          description: finalDesc, 
          date: formData.date 
        }, actionName, actionReason);
        showToast('success', 'Transaksi Diperbarui', 'Perubahan berhasil disimpan');
      } else {
        await addTransaction({
          type: formData.type as 'income' | 'expense',
          amount: parsedAmount,
          category: formData.category,
          description: finalDesc,
          date: formData.date
        });
        showToast('success', 'Transaksi Tersimpan', 'Transaksi berhasil dicatat');
      }
    
      setIsModalOpen(false);
      setEditingId(null);
      fetchData();
    } catch (err: unknown) {
      console.error('Finance handleSave error:', err);
      showToast('error', 'Gagal Menyimpan Transaksi', getErrorMessage(err, 'Terjadi kesalahan saat menyimpan transaksi.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (isDeleting) return;
    const name = window.prompt('Masukkan Nama Anda (wajib untuk hapus):');
    if (!name) return;
    const reason = window.prompt('Masukkan Alasan penghapusan (wajib):');
    if (!reason) return;

    setIsDeleting(true);
    try {
      await deleteTransaction(id, name, reason);
      setDeleteConfirmId(null);
      showToast('success', 'Transaksi Dihapus', 'Data telah dihapus');
      fetchData();
    } catch (err: unknown) {
      console.error('Finance handleDelete error:', err);
      showToast('error', 'Gagal Menghapus', getErrorMessage(err, 'Tidak dapat menghapus transaksi.'));
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredTransactions = useMemo(() => transactions.filter(t => {
    if (!t) return false;
    if (filterMode === 'all') return true;
    
    if (filterMode === 'daily') {
      const localDateStr = safeFormatDate(t?.date, 'yyyy-MM-dd');
      return localDateStr === selectedDate;
    }
    if (filterMode === 'monthly') {
      const localMonthStr = safeFormatDate(t?.date, 'yyyy-MM');
      return localMonthStr === selectedMonth;
    }
    return true;
  }), [transactions, filterMode, selectedDate, selectedMonth]);

  const productCategoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      const key = (p?.name || '').trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, p.category || 'Umum');
      }
    }
    return map;
  }, [products]);

  const parseTransactionData = (t: Transaction) => {
    let namaPembeli = '-';
    let detailMenu = String(t?.description || '');
    let kategoriMenu = '-';
    let paymentMethod = '-';

    const match = detailMenu.match(/^\[(.*?)\]\s/);
    if (match) {
      paymentMethod = match[1];
      detailMenu = detailMenu.replace(match[0], '');
    }

    let withoutPrefix = '';
    if (detailMenu.startsWith('Pesanan:')) {
      withoutPrefix = detailMenu.replace('Pesanan:', '').trim();
    } else if (detailMenu.startsWith('Pelunasan PO:')) {
      withoutPrefix = detailMenu.replace('Pelunasan PO:', '').trim();
    }

    if (withoutPrefix) {
      const dashIdx = withoutPrefix.indexOf(' - ');
      if (dashIdx !== -1) {
        namaPembeli = withoutPrefix.substring(0, dashIdx).trim();
        detailMenu = withoutPrefix.substring(dashIdx + 3).trim();
      } else {
        namaPembeli = withoutPrefix;
      }
    }

    const categoriesFound = new Set<string>();
    const tokenRegex = /(?:^|,\s*)(.*?)\s*\(\d+x\)/g;
    let tokenMatch: RegExpExecArray | null;
    while ((tokenMatch = tokenRegex.exec(detailMenu)) !== null) {
      const cleanedName = tokenMatch[1]
        .replace(/\s*\(\+[^)]+\)/g, '')
        .replace(/\s*\(\?[^)]+\)/g, '')
        .replace(/\s*\(✦[^)]+\)/g, '')
        .replace(/\s*\[Catatan:[^\]]+\]/g, '')
        .replace(/\s*\[WA:\s*[^\]]+\]/gi, '')
        .trim()
        .toLowerCase();
      const cat = productCategoryMap.get(cleanedName);
      if (cat) categoriesFound.add(cat);
    }
    if (categoriesFound.size > 0) {
      kategoriMenu = Array.from(categoriesFound).join(', ');
    }

    return { namaPembeli, detailMenu, kategoriMenu, paymentMethod };
  };

  const prepareExportData = (txList: typeof filteredTransactions) =>
    txList.map(t => {
      const parsed = parseTransactionData(t);

      return {
        'id': t.id,
        'tipe': t.type === 'income' ? 'income' : 'expense',
        'metode pembayaran': parsed.paymentMethod,
        'amount': t.amount,
        'category': t.category,
        'description': parsed.detailMenu,
        'date': t.date,
        'nama pelanggan': parsed.namaPembeli,
        'category menu': parsed.kategoriMenu,
      };
    });

  const handleExportCSV = () => {
    if (filteredTransactions.length === 0) { showToast('error', 'Tidak Ada Data', 'Tidak ada transaksi untuk diekspor'); return; }
    setExportConfirm({ type: 'CSV', count: filteredTransactions.length });
  };

  const handleExportExcel = () => {
    if (filteredTransactions.length === 0) { showToast('error', 'Tidak Ada Data', 'Tidak ada transaksi untuk diekspor'); return; }
    setExportConfirm({ type: 'Excel', count: filteredTransactions.length });
  };

  const executeExport = () => {
    if (!exportConfirm) return;
    const periodName = filterMode === 'all' ? 'semua' : filterMode === 'daily' ? selectedDate : selectedMonth;
    if (exportConfirm.type === 'CSV') {
      exportToCSV(`keuangan_vrimae_${periodName}`, prepareExportData(filteredTransactions));
      showToast('success', 'Export Berhasil', `${filteredTransactions.length} transaksi diekspor ke CSV`);
    } else {
      exportToExcelAdvanced(
        `laporan_vrimae_${periodName}`,
        prepareExportData(filteredTransactions),
        products
      );
      showToast('success', 'Export Berhasil', `Laporan lengkap (4 sheet) berhasil diekspor ke Excel`);
    }
    setExportConfirm(null);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Keuangan</h1>
          <p className="page-subtitle">Kelola pemasukan dan pengeluaran</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="filter-group" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <select 
              className="form-select" 
              value={filterMode} 
              onChange={e => setFilterMode(e.target.value as 'all' | 'daily' | 'monthly')}
              style={{ width: 'auto', padding: '0.4rem 2rem 0.4rem 0.8rem', minWidth: '140px' }}
            >
              <option value="all">Semua Waktu</option>
              <option value="daily">Harian</option>
              <option value="monthly">Bulanan</option>
            </select>
            
            {filterMode === 'daily' && (
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <Calendar size={16} style={{ position: 'absolute', left: '0.75rem', color: 'var(--color-primary)', pointerEvents: 'none' }} />
                <input 
                  type="date" 
                  value={selectedDate} 
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="form-input" 
                  style={{ padding: '0.4rem 0.6rem 0.4rem 2.2rem', width: 'auto', minWidth: '150px', cursor: 'pointer', borderColor: 'var(--color-primary)' }}
                  title="Pilih Tanggal"
                />
              </div>
            )}
            
            {filterMode === 'monthly' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <select 
                  className="form-select" 
                  value={selectedMonth.split('-')[1] || '01'} 
                  onChange={(e) => setSelectedMonth(`${selectedMonth.split('-')[0] || new Date().getFullYear()}-${e.target.value}`)}
                  style={{ width: 'auto', padding: '0.4rem 2rem 0.4rem 0.8rem', cursor: 'pointer', borderColor: 'var(--color-primary)' }}
                >
                  <option value="01">Januari</option>
                  <option value="02">Februari</option>
                  <option value="03">Maret</option>
                  <option value="04">April</option>
                  <option value="05">Mei</option>
                  <option value="06">Juni</option>
                  <option value="07">Juli</option>
                  <option value="08">Agustus</option>
                  <option value="09">September</option>
                  <option value="10">Oktober</option>
                  <option value="11">November</option>
                  <option value="12">Desember</option>
                </select>
                <select 
                  className="form-select" 
                  value={selectedMonth.split('-')[0] || new Date().getFullYear().toString()} 
                  onChange={(e) => setSelectedMonth(`${e.target.value}-${selectedMonth.split('-')[1] || '01'}`)}
                  style={{ width: 'auto', padding: '0.4rem 2rem 0.4rem 0.8rem', cursor: 'pointer', borderColor: 'var(--color-primary)' }}
                >
                  <option value="2024">2024</option>
                  <option value="2025">2025</option>
                  <option value="2026">2026</option>
                  <option value="2027">2027</option>
                </select>
              </div>
            )}
          </div>
          <button className="btn btn-outline" onClick={handleExportCSV}><Download size={14} /> CSV</button>
          <button className="btn btn-outline" onClick={handleExportExcel}><Download size={14} /> Excel</button>
          <button className="btn btn-primary" onClick={openAddModal}><Plus size={14} /> Transaksi</button>
        </div>
      </div>

      <div className="card">
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Tipe</th>
                <th>Metode</th>
                <th>Kategori</th>
                <th>Pelanggan</th>
                <th>Kategori Menu</th>
                <th>Deskripsi</th>
                <th style={{ textAlign: 'right' }}>Jumlah</th>
                <th style={{ textAlign: 'center', width: '90px' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9}><div className="loading-spinner" /></td></tr>
              ) : filteredTransactions.length === 0 ? (
                <tr><td colSpan={9} className="text-center text-muted p-6 text-sm">Belum ada transaksi pada periode ini.</td></tr>
              ) : (
                filteredTransactions.map(t => {
                  const parsed = parseTransactionData(t);
                  return (
                  <tr key={t.id}>
                    <td className="text-sm text-secondary">{safeFormatDate(t.date, 'dd MMM yyyy')}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span className={`badge ${t.type === 'income' ? 'badge-income' : 'badge-expense'}`}>{t.type === 'income' ? 'Masuk' : 'Keluar'}</span>
                      {t.poStatus && (
                        <span className="badge" style={{ background: t.poStatus === 'pending' ? 'var(--color-warning)' : '#22C55E', color: '#fff', marginLeft: '0.25rem' }}>
                          {t.poStatus === 'pending' ? 'PO' : 'PO ✅'}
                        </span>
                      )}
                    </td>
                    <td className="text-sm">{parsed.paymentMethod !== '-' ? <span className="badge badge-neutral">{parsed.paymentMethod}</span> : <span className="text-muted">-</span>}</td>
                    <td className="text-sm"><span className="badge badge-neutral">{t.category}</span></td>
                    <td className="text-sm">{parsed.namaPembeli !== '-' ? parsed.namaPembeli : <span className="text-muted">-</span>}</td>
                    <td className="text-sm">{parsed.kategoriMenu !== '-' ? <span className="badge badge-primary">{parsed.kategoriMenu}</span> : <span className="text-muted">-</span>}</td>
                    <td className="text-sm" style={{ maxWidth: '200px', whiteSpace: 'normal' }}>{parsed.detailMenu}</td>
                    <td className={`font-bold text-right ${t.type === 'income' ? 'text-income' : 'text-expense'}`} style={{ whiteSpace: 'nowrap' }}>{t.type === 'income' ? '+' : '-'}{formatCurrency(t.amount)}</td>
                    <td>
                      <div className="flex items-center justify-center gap-1">
                        <button className="btn-icon" onClick={() => openEditModal(t)} title="Edit"><Pencil size={14} /></button>
                        <button className="btn-icon" onClick={() => { setDeleteConfirmId(t.id); }} title="Hapus" style={{ color: 'var(--color-expense)' }}><Trash2 size={14} /></button>
                      </div>
                    </td>
                  </tr>
                )})
              )}
            </tbody>
          </table>
          {hasMore && !loading && (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '1rem' }}>
              <button className="btn btn-outline" onClick={loadMore}>Muat Lebih Banyak</button>
            </div>
          )}
        </div>
      </div>

      {isModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h2 className="text-xl font-bold">{editingId ? 'Edit Transaksi' : 'Tambah Transaksi'}</h2>
              <button onClick={() => { setIsModalOpen(false); setEditingId(null); }} className="modal-close-btn">
                <X size={28} strokeWidth={2.5} />
              </button>
            </div>
            <form onSubmit={handleSave}>
              <div className="form-group">
                <label className="form-label">Tipe Transaksi</label>
                <select className="form-select" value={formData.type} onChange={e => setFormData({...formData, type: e.target.value})}>
                  <option value="income">Pemasukan</option>
                  <option value="expense">Pengeluaran</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Metode Pembayaran</label>
                <select className="form-select" value={formData.paymentMethod} onChange={e => setFormData({...formData, paymentMethod: e.target.value})}>
                  <option value="Tunai">Tunai (Cash)</option>
                  <option value="Transfer Bank">Transfer Bank / M-Banking</option>
                  <option value="QRIS">QRIS</option>
                  <option value="DANA">DANA</option>
                  <option value="SeaBank">SeaBank</option>
                  <option value="Transfer">Transfer</option>
                  <option value="Kartu Debit/Kredit">Kartu Debit / Kredit</option>
                  <option value="Lainnya">Lainnya</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Kategori</label>
                {formData.type === 'expense' ? (
                  <select className="form-select" value={formData.category} onChange={e => setFormData({...formData, category: e.target.value})}>
                    <option value="Supply">Supply (Bahan Baku)</option>
                    <option value="Rent">Rent (Sewa Tempat)</option>
                    <option value="Other">Lain-lain</option>
                  </select>
                ) : (
                  <input type="text" className="form-input" value={formData.category} onChange={e => setFormData({...formData, category: e.target.value})} placeholder="Kategori" required />
                )}
              </div>
              <div className="form-group">
                <label className="form-label">Deskripsi</label>
                <input type="text" className="form-input" value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} placeholder="Deskripsi" required />
              </div>
              <div className="form-group">
                <label className="form-label">Jumlah (Rp)</label>
                <input type="text" inputMode="numeric" pattern="[0-9\.]*" className="form-input" value={formData.amount ? formatCurrencyInput(formData.amount) : ''} onChange={e => setFormData({...formData, amount: e.target.value.replace(/[^0-9]/g, '')})} required placeholder="10.000" />
              </div>
              <div className="form-group">
                <label className="form-label">Tanggal</label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <Calendar size={16} style={{ position: 'absolute', left: '1rem', color: 'var(--color-text)', opacity: 0.5, pointerEvents: 'none' }} />
                  <input type="date" className="form-input" value={formData.date} onChange={e => setFormData({...formData, date: e.target.value})} style={{ paddingLeft: '2.5rem', cursor: 'pointer' }} required />
                </div>
              </div>
              <div className="flex justify-end gap-2" style={{ marginTop: '1.5rem' }}>
                <button type="button" className="btn btn-outline" onClick={() => { setIsModalOpen(false); setEditingId(null); }}>Batal</button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>{isSubmitting ? 'Menyimpan...' : (editingId ? 'Simpan Perubahan' : 'Simpan')}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteConfirmId && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '400px' }}>
            <div className="text-center">
              <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'var(--color-expense-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem' }}>
                <Trash2 size={24} style={{ color: 'var(--color-expense)' }} />
              </div>
              <h2 className="text-lg font-bold mb-2">Hapus Transaksi?</h2>
              <p className="text-sm text-secondary mb-4">Transaksi ini akan dihapus secara permanen.</p>

              <div className="flex justify-center gap-2">
                <button className="btn btn-outline" onClick={() => setDeleteConfirmId(null)}>Batal</button>
                <button className="btn btn-danger" onClick={() => handleDelete(deleteConfirmId)} disabled={isDeleting}>{isDeleting ? 'Menghapus...' : 'Ya, Hapus'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {exportConfirm && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '400px' }}>
            <div className="text-center">
              <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'var(--color-primary-lighter)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem' }}>
                <Download size={24} style={{ color: 'var(--color-primary)' }} />
              </div>
              <h2 className="text-lg font-bold mb-2">Konfirmasi Unduhan</h2>
              <p className="text-sm text-secondary mb-6">
                Apakah Anda yakin ingin mengunduh <strong>{exportConfirm.count}</strong> data transaksi ini dalam format <strong>{exportConfirm.type}</strong>?
              </p>
              <div className="flex justify-center gap-2">
                <button className="btn btn-outline" onClick={() => setExportConfirm(null)}>Batal</button>
                <button className="btn btn-primary" onClick={executeExport}>Ya, Unduh</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Finance;
