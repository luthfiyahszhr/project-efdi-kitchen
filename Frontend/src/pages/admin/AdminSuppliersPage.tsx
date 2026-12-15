import React, { useMemo, useState } from 'react';
import { Edit3, Plus, Power, Search } from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import { EmptyState, Modal } from '../../components/ui/Feedback';
import { Button, Input, Textarea } from '../../components/ui/FormControls';
import { useApp } from '../../context/AppContext';
import type { Supplier } from '../../types/domain';

export const AdminSuppliersPage: React.FC = () => {
  const { currentUser, suppliers, saveSupplier, setSupplierActive } = useApp();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'semua' | 'aktif' | 'nonaktif'>('semua');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | undefined>(undefined);

  const [kodeSupplier, setKodeSupplier] = useState('');
  const [namaSupplier, setNamaSupplier] = useState('');
  const [namaKontak, setNamaKontak] = useState('');
  const [noKontak, setNoKontak] = useState('');
  const [alamat, setAlamat] = useState('');
  const [catatan, setCatatan] = useState('');
  const [aktif, setAktif] = useState(true);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (statusFilter === 'aktif' && !s.aktif) return false;
      if (statusFilter === 'nonaktif' && s.aktif) return false;
      if (q) {
        const hay = `${s.kode_supplier} ${s.nama_supplier} ${s.nama_kontak ?? ''} ${s.alamat ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [search, statusFilter, suppliers]);

  if (currentUser?.role !== 'Owner') {
    return (
      <AdminLayout title="Master Supplier">
        <EmptyState
          title="Akses Terbatas untuk Owner"
          description="Halaman Master Supplier hanya dapat diakses dan dikelola oleh akun Owner."
        />
      </AdminLayout>
    );
  }

  const openAdd = () => {
    setEditingId(undefined);
    const nextNum = suppliers.length + 1;
    setKodeSupplier(`SUP-${String(nextNum).padStart(3, '0')}`);
    setNamaSupplier('');
    setNamaKontak('');
    setNoKontak('');
    setAlamat('');
    setCatatan('');
    setAktif(true);
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setEditingId(s.id_supplier);
    setKodeSupplier(s.kode_supplier);
    setNamaSupplier(s.nama_supplier);
    setNamaKontak(s.nama_kontak ?? '');
    setNoKontak(s.no_kontak ?? '');
    setAlamat(s.alamat ?? '');
    setCatatan(s.catatan ?? '');
    setAktif(s.aktif);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (kodeSupplier.trim().length < 2 || namaSupplier.trim().length < 2) {
      setFormError('Kode dan nama supplier minimal 2 karakter.');
      return;
    }
    setIsSaving(true);
    try {
      const res = await saveSupplier({
        id: editingId,
        kodeSupplier,
        namaSupplier,
        namaKontak,
        noKontak,
        alamat,
        catatan,
        aktif,
      });
      if (!res.ok) {
        setFormError(res.error || 'Gagal menyimpan supplier.');
        return;
      }
      setModalOpen(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AdminLayout
      title="Master Supplier"
      subtitle="Kelola daftar pemasok bahan baku & kemasan Efdi Kitchen (khusus Owner)."
      actions={
        <Button variant="primary" size="sm" onClick={openAdd}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Tambah Supplier
        </Button>
      }
    >
      <div className="space-y-4">
        <section className="card-editorial rounded-2xl p-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#525E54]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode, nama supplier, atau kontak..."
              className="min-h-[40px] w-full rounded-[10px] border border-[#CFC9BC] bg-[#FBF9F5] pl-10 pr-3 text-sm text-[#1D2820] placeholder:text-[#848C82] focus:border-[#205236] focus:bg-white focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter status supplier"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'semua' | 'aktif' | 'nonaktif')}
            className="min-h-[40px] rounded-[10px] border border-[#CFC9BC] bg-[#FBF9F5] px-3 text-xs font-semibold text-[#1D2820] focus:border-[#205236] focus:bg-white focus:outline-none cursor-pointer"
          >
            <option value="semua">Semua Status</option>
            <option value="aktif">Aktif</option>
            <option value="nonaktif">Nonaktif</option>
          </select>
        </section>

        {filtered.length === 0 ? (
          <EmptyState
            title="Belum ada supplier yang sesuai"
            description="Tambahkan data supplier baru untuk digunakan saat restock bahan baku & kemasan."
          />
        ) : (
          <section className="overflow-hidden rounded-2xl border border-[#DCE5DA] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-[#EEF5EC] text-xs font-semibold text-[#243128]">
                  <tr>
                    <th className="px-4 py-3 text-left">Kode</th>
                    <th className="px-4 py-3 text-left">Nama Supplier</th>
                    <th className="px-4 py-3 text-left">Kontak</th>
                    <th className="px-4 py-3 text-left">Alamat</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2EC]">
                  {filtered.map((s) => (
                    <tr key={s.id_supplier} className="hover:bg-[#F8FAF7]">
                      <td className="px-4 py-3 font-semibold text-[#205236] code-reference">
                        {s.kode_supplier}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#1D2820]">{s.nama_supplier}</p>
                        {s.catatan && (
                          <p className="text-xs text-[#525E54]">{s.catatan}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#525E54] tabular-nums">
                        <p className="font-medium text-[#1D2820]">{s.nama_kontak || '-'}</p>
                        <p>{s.no_kontak || '-'}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#525E54]">{s.alamat || '-'}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            s.aktif
                              ? 'bg-[#E6F4EA] text-[#137333]'
                              : 'bg-[#F4F2EC] text-[#525E54]'
                          }`}
                        >
                          {s.aktif ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button variant="outline" size="sm" onClick={() => openEdit(s)}>
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            Ubah
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void setSupplierActive(s.id_supplier, !s.aktif)}
                          >
                            <Power className="h-3.5 w-3.5" aria-hidden="true" />
                            {s.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Ubah Data Supplier' : 'Tambah Supplier Baru'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-3 text-xs font-medium text-[#B42318]"
            >
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              id="sup-kode"
              label="Kode Supplier"
              value={kodeSupplier}
              onChange={(e) => setKodeSupplier(e.target.value)}
              required
            />
            <div className="sm:col-span-2">
              <Input
                id="sup-nama"
                label="Nama Supplier"
                value={namaSupplier}
                onChange={(e) => setNamaSupplier(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              id="sup-kontak-nama"
              label="Nama PIC / Kontak"
              value={namaKontak}
              onChange={(e) => setNamaKontak(e.target.value)}
            />
            <Input
              id="sup-kontak-no"
              label="No. HP / WhatsApp"
              placeholder="08... atau +62..."
              value={noKontak}
              onChange={(e) => setNoKontak(e.target.value)}
            />
          </div>
          <Textarea
            id="sup-alamat"
            label="Alamat Supplier"
            rows={2}
            value={alamat}
            onChange={(e) => setAlamat(e.target.value)}
          />
          <Input
            id="sup-catatan"
            label="Catatan (Opsional)"
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
          />
          <label className="inline-flex items-center gap-2 text-sm font-medium text-[#1D2820] cursor-pointer">
            <input
              type="checkbox"
              checked={aktif}
              onChange={(e) => setAktif(e.target.checked)}
              className="h-4 w-4 accent-[#205236]"
            />
            <span>Supplier aktif</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={isSaving}>
              Simpan Supplier
            </Button>
          </div>
        </form>
      </Modal>
    </AdminLayout>
  );
};
