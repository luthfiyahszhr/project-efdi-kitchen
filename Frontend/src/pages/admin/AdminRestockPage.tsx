import React, { useMemo, useState } from 'react';
import { Eye, Plus, Trash2, Truck } from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import { EmptyState, Modal } from '../../components/ui/Feedback';
import { Button, DatePicker, Input, Select, Textarea } from '../../components/ui/FormControls';
import { useApp } from '../../context/AppContext';
import type { SupplierPurchase } from '../../types/domain';
import { formatRupiah, formatStockNumber, formatTanggalIndonesia, getTodayWibDate } from '../../utils/format';

interface PurchaseRowDraft {
  key: string;
  idItem: number;
  jumlah: string;
  hargaSatuan: string;
}

export const AdminRestockPage: React.FC = () => {
  const {
    currentUser,
    branches,
    suppliers,
    inventory,
    supplierPurchases,
    createSupplierPurchase,
  } = useApp();

  const isOwner = currentUser?.role === 'Owner';
  const activeSuppliers = useMemo(() => suppliers.filter((s) => s.aktif), [suppliers]);

  const [selectedBranchId, setSelectedBranchId] = useState<number>(() =>
    currentUser?.role === 'Admin' && currentUser.idCabang
      ? currentUser.idCabang
      : (branches[0]?.id ?? 1)
  );
  const activeBranchId =
    currentUser?.role === 'Admin' && currentUser.idCabang
      ? currentUser.idCabang
      : selectedBranchId;

  const [historyBranchFilter, setHistoryBranchFilter] = useState<string>('ALL');
  const [supplierId, setSupplierId] = useState<number>(() => activeSuppliers[0]?.id_supplier ?? 0);
  const [tanggalBeli, setTanggalBeli] = useState(() => getTodayWibDate());
  const [catatan, setCatatan] = useState('');
  const [rows, setRows] = useState<PurchaseRowDraft[]>(() => [
    { key: 'row-0', idItem: inventory[0]?.id ?? 0, jumlah: '1', hargaSatuan: '0' },
  ]);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [detailPurchase, setDetailPurchase] = useState<SupplierPurchase | null>(null);

  const effectiveSupplierId =
    activeSuppliers.some((s) => s.id_supplier === supplierId)
      ? supplierId
      : (activeSuppliers[0]?.id_supplier ?? 0);

  const estimatedTotal = useMemo(() => {
    return rows.reduce((sum, r) => {
      const qty = Number(r.jumlah);
      const price = Number(r.hargaSatuan);
      if (Number.isFinite(qty) && qty > 0 && Number.isFinite(price) && price >= 0) {
        return sum + qty * price;
      }
      return sum;
    }, 0);
  }, [rows]);

  const filteredPurchases = useMemo(() => {
    if (!isOwner || historyBranchFilter === 'ALL') return supplierPurchases;
    return supplierPurchases.filter((p) => p.id_cabang === Number(historyBranchFilter));
  }, [historyBranchFilter, isOwner, supplierPurchases]);

  const addRow = () => {
    setRows((prev) => [
      ...prev,
      {
        key: `row-${Date.now()}-${prev.length}`,
        idItem: inventory[0]?.id ?? 0,
        jumlah: '1',
        hargaSatuan: '0',
      },
    ]);
  };

  const removeRow = (key: string) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((r) => r.key !== key));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!effectiveSupplierId) {
      setFormError('Belum ada supplier aktif. Hubungi Owner untuk menambahkan supplier.');
      return;
    }
    const parsedItems: Array<{ idItem: number; jumlah: number; hargaSatuan: number }> = [];
    for (const r of rows) {
      const qty = Number(r.jumlah);
      const price = Number(r.hargaSatuan);
      if (!r.idItem) {
        setFormError('Pilih item bahan/kemasan untuk semua baris.');
        return;
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        setFormError('Jumlah pembelian tiap item harus lebih dari 0.');
        return;
      }
      if (!Number.isFinite(price) || price < 0) {
        setFormError('Harga satuan tidak boleh negatif.');
        return;
      }
      parsedItems.push({ idItem: r.idItem, jumlah: qty, hargaSatuan: price });
    }

    setIsSubmitting(true);
    try {
      const res = await createSupplierPurchase({
        idCabang: activeBranchId,
        idSupplier: effectiveSupplierId,
        tanggalBeli,
        catatan,
        items: parsedItems,
      });
      if (!res.ok) {
        setFormError(res.error || 'Gagal mencatat pembelian supplier.');
        return;
      }
      setCatatan('');
      setRows([{ key: `row-${Date.now()}`, idItem: inventory[0]?.id ?? 0, jumlah: '1', hargaSatuan: '0' }]);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AdminLayout
      title="Pembelian &amp; Restock Supplier"
      subtitle="Catat barang masuk dari supplier. Stok cabang &amp; mutasi PENAMBAHAN diperbarui otomatis."
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Form Pembelian Restock */}
        <section className="lg:col-span-5 card-editorial rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#EFECE4] pb-3">
            <Truck className="h-5 w-5 text-[#205236]" aria-hidden="true" />
            <h2 className="font-brand text-lg font-semibold text-[#1D2820]">
              Catat Pembelian Barang Masuk
            </h2>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-3 text-xs font-medium text-[#B42318]"
              >
                {formError}
              </div>
            )}

            {isOwner && branches.length > 0 && (
              <Select
                id="restock-cabang"
                label="Cabang Tujuan Stok"
                value={String(activeBranchId)}
                onChange={(e) => setSelectedBranchId(Number(e.target.value))}
              >
                {branches.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.nama}
                  </option>
                ))}
              </Select>
            )}

            <Select
              id="restock-supplier"
              label="Supplier"
              value={String(effectiveSupplierId)}
              onChange={(e) => setSupplierId(Number(e.target.value))}
            >
              {activeSuppliers.length === 0 ? (
                <option value="0">Belum ada supplier aktif</option>
              ) : (
                activeSuppliers.map((s) => (
                  <option key={s.id_supplier} value={String(s.id_supplier)}>
                    {s.kode_supplier} — {s.nama_supplier}
                  </option>
                ))
              )}
            </Select>

            <DatePicker
              id="restock-tanggal"
              label="Tanggal Pembelian"
              value={tanggalBeli}
              onChange={(e) => setTanggalBeli(e.target.value)}
              required
            />

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-[#1D2820]">Daftar Item Dibeli</p>
                <Button type="button" variant="outline" size="sm" onClick={addRow}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Tambah Item
                </Button>
              </div>
              <div className="space-y-2.5">
                {rows.map((r) => (
                  <div
                    key={r.key}
                    className="rounded-xl border border-[#DFDBD0] bg-[#FBF9F5] p-3 space-y-2"
                  >
                    <div className="flex items-end gap-2">
                      <div className="flex-1">
                        <Select
                          id={`item-${r.key}`}
                          label="Bahan / Kemasan"
                          value={String(r.idItem)}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((row) =>
                                row.key === r.key ? { ...row, idItem: Number(e.target.value) } : row
                              )
                            )
                          }
                        >
                          {inventory.map((inv) => (
                            <option key={inv.id} value={String(inv.id)}>
                              {inv.nama} ({inv.satuan})
                            </option>
                          ))}
                        </Select>
                      </div>
                      {rows.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeRow(r.key)}
                          aria-label="Hapus baris"
                        >
                          <Trash2 className="h-4 w-4 text-[#B42318]" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        id={`qty-${r.key}`}
                        label="Jumlah Masuk"
                        type="number"
                        step="0.001"
                        min="0.001"
                        value={r.jumlah}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((row) =>
                              row.key === r.key ? { ...row, jumlah: e.target.value } : row
                            )
                          )
                        }
                        required
                      />
                      <Input
                        id={`price-${r.key}`}
                        label="Harga Satuan (Rp)"
                        type="number"
                        step="100"
                        min="0"
                        value={r.hargaSatuan}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((row) =>
                              row.key === r.key ? { ...row, hargaSatuan: e.target.value } : row
                            )
                          )
                        }
                        required
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <Textarea
              id="restock-catatan"
              label="Catatan Pembelian (Opsional)"
              rows={2}
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
            />

            <div className="flex items-center justify-between rounded-xl bg-[#EEF5EC] px-4 py-3 text-sm">
              <span className="font-medium text-[#243128]">Total Biaya Pembelian</span>
              <span className="font-bold text-[#205236] tabular-price">
                {formatRupiah(estimatedTotal)}
              </span>
            </div>

            <Button
              type="submit"
              variant="primary"
              className="w-full"
              loading={isSubmitting}
              disabled={activeSuppliers.length === 0 || inventory.length === 0}
            >
              Simpan Restock &amp; Tambah Stok
            </Button>
          </form>
        </section>

        {/* Right: Riwayat Pembelian Supplier */}
        <section className="lg:col-span-7 space-y-4">
          <div className="card-editorial rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-brand text-lg font-semibold text-[#1D2820]">
                Riwayat Pembelian Supplier
              </h2>
              <p className="text-xs text-[#525E54]">
                {filteredPurchases.length} transaksi tercatat
              </p>
            </div>
            {isOwner && branches.length > 0 && (
              <select
                aria-label="Filter cabang riwayat pembelian"
                value={historyBranchFilter}
                onChange={(e) => setHistoryBranchFilter(e.target.value)}
                className="min-h-[38px] rounded-[10px] border border-[#CFC9BC] bg-[#FBF9F5] px-3 text-xs font-semibold text-[#1D2820] focus:border-[#205236] focus:bg-white focus:outline-none cursor-pointer"
              >
                <option value="ALL">Semua Cabang</option>
                {branches.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.nama}
                  </option>
                ))}
              </select>
            )}
          </div>

          {filteredPurchases.length === 0 ? (
            <EmptyState
              title="Belum ada riwayat pembelian supplier"
              description="Catat restock barang masuk di form sebelah kiri untuk menambah stok cabang."
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-[#DCE5DA] bg-white">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="bg-[#EEF5EC] text-xs font-semibold text-[#243128]">
                    <tr>
                      <th className="px-4 py-3 text-left">Nomor</th>
                      <th className="px-4 py-3 text-left">Supplier</th>
                      <th className="px-4 py-3 text-left">Cabang</th>
                      <th className="px-4 py-3 text-left">Tanggal</th>
                      <th className="px-4 py-3 text-right">Total Biaya</th>
                      <th className="px-4 py-3 text-right">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2EC]">
                    {filteredPurchases.map((p) => (
                      <tr key={p.id_pembelian} className="hover:bg-[#F8FAF7]">
                        <td className="px-4 py-3 font-semibold text-[#205236] code-reference">
                          {p.nomor_pembelian}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#1D2820]">{p.nama_supplier}</p>
                          <p className="text-xs text-[#525E54]">{p.items.length} item</p>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-[#245C3D]">
                          {p.nama_cabang}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#525E54] tabular-nums">
                          {formatTanggalIndonesia(p.tanggal_beli)}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-[#1D2820] tabular-price">
                          {formatRupiah(p.total_biaya)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setDetailPurchase(p)}
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            Rincian
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>

      <Modal
        open={Boolean(detailPurchase)}
        onClose={() => setDetailPurchase(null)}
        title={`Rincian Pembelian — ${detailPurchase?.nomor_pembelian ?? ''}`}
        maxWidthClass="max-w-xl"
      >
        {detailPurchase && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#F4F2EC] p-4 text-xs">
              <div>
                <p className="text-[#525E54]">Supplier</p>
                <p className="font-semibold text-[#1D2820]">{detailPurchase.nama_supplier}</p>
              </div>
              <div>
                <p className="text-[#525E54]">Cabang</p>
                <p className="font-semibold text-[#1D2820]">{detailPurchase.nama_cabang}</p>
              </div>
              <div>
                <p className="text-[#525E54]">Tanggal Beli</p>
                <p className="font-semibold text-[#1D2820]">
                  {formatTanggalIndonesia(detailPurchase.tanggal_beli, true)}
                </p>
              </div>
              <div>
                <p className="text-[#525E54]">Dicatat Oleh</p>
                <p className="font-semibold text-[#1D2820]">{detailPurchase.nama_pencatat}</p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#DFDBD0]">
              <table className="w-full text-sm">
                <thead className="bg-[#EEF5EC] text-xs font-semibold">
                  <tr>
                    <th className="px-3 py-2 text-left">Item</th>
                    <th className="px-3 py-2 text-right">Jumlah</th>
                    <th className="px-3 py-2 text-right">Harga</th>
                    <th className="px-3 py-2 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {detailPurchase.items.map((it) => (
                    <tr key={it.id_detail_beli}>
                      <td className="px-3 py-2 font-medium text-[#1D2820]">{it.nama_item}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatStockNumber(it.jumlah)} {it.satuan}
                      </td>
                      <td className="px-3 py-2 text-right tabular-price">
                        {formatRupiah(it.harga_satuan)}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-price">
                        {formatRupiah(it.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-between rounded-xl bg-[#EEF5EC] px-4 py-3 font-bold text-[#205236] tabular-price">
              <span>Total Biaya</span>
              <span>{formatRupiah(detailPurchase.total_biaya)}</span>
            </div>
          </div>
        )}
      </Modal>
    </AdminLayout>
  );
};
