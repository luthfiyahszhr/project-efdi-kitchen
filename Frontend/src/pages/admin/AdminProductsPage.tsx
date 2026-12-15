import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Layers,
  Plus,
  Power,
  RotateCcw,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import {
  Pagination,
  ProductPhoto,
  UploadArea,
} from '../../components/ui/DataDisplay';
import { EmptyState, Modal } from '../../components/ui/Feedback';
import {
  Button,
  Input,
  Select,
  Textarea,
} from '../../components/ui/FormControls';
import { useApp } from '../../context/AppContext';
import type { JenisPaket, Product, ProductComposition } from '../../types/domain';
import { formatRupiah, formatStockNumber } from '../../utils/format';

const STANDARD_JENIS_LIST: JenisPaket[] = [
  'Makan Berat',
  'Snack',
  'Lain Lain',
  'Nasi Box',
  'Tumpeng',
  'Prasmanan',
  'Snack Box',
];

export const AdminProductsPage: React.FC = () => {
  const {
    currentUser,
    products,
    addonGroups,
    inventory,
    saveProduct,
    toggleProductActive,
    attachProductAddonGroup,
    detachProductAddonGroup,
    pushToast,
  } = useApp();

  const [search, setSearch] = useState('');
  const [jenisFilter, setJenisFilter] = useState<'Semua' | JenisPaket>('Semua');
  const [statusFilter, setStatusFilter] = useState<'semua' | 'aktif' | 'nonaktif'>('semua');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | undefined>(undefined);

  const availableCategories = useMemo<JenisPaket[]>(() => {
    const set = new Set<JenisPaket>(products.map((p) => p.jenis));
    for (const std of STANDARD_JENIS_LIST) {
      set.add(std);
    }
    return Array.from(set);
  }, [products]);

  const filterCategories = useMemo<('Semua' | JenisPaket)[]>(() => {
    const used = Array.from(new Set(products.map((p) => p.jenis)));
    return ['Semua', ...used];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (q) {
        const hay = `${p.nama} ${p.jenis} ${p.ringkasanIsi} ${p.deskripsi}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (jenisFilter !== 'Semua' && p.jenis !== jenisFilter) return false;
      if (statusFilter === 'aktif' && !p.aktif) return false;
      if (statusFilter === 'nonaktif' && p.aktif) return false;
      return true;
    });
  }, [jenisFilter, products, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedProducts = useMemo(
    () => filteredProducts.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredProducts, safePage, pageSize]
  );

  const rangeStart = filteredProducts.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, filteredProducts.length);

  const [nama, setNama] = useState('');
  const [jenis, setJenis] = useState<JenisPaket>('Makan Berat');
  const [ringkasanIsi, setRingkasanIsi] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [isiText, setIsiText] = useState('');
  const [hargaStr, setHargaStr] = useState('');
  const [fotoUrl, setFotoUrl] = useState('');
  const [fotoName, setFotoName] = useState('');
  const [aktif, setAktif] = useState(true);
  const [komposisi, setKomposisi] = useState<ProductComposition[]>([]);
  const [draftAddonGroupIds, setDraftAddonGroupIds] = useState<number[]>([]);
  const [addonBusyId, setAddonBusyId] = useState<number | null>(null);
  const [formError, setFormError] = useState('');
  const [fotoError, setFotoError] = useState('');

  const editingProduct = useMemo(
    () => (editingId ? products.find((p) => p.id === editingId) : undefined),
    [editingId, products]
  );

  const openAdd = () => {
    setEditingId(undefined);
    setNama('');
    setJenis(products[0]?.jenis ?? 'Makan Berat');
    setRingkasanIsi('');
    setDeskripsi('');
    setIsiText('');
    setHargaStr('25000');
    setFotoUrl('');
    setFotoName('');
    setAktif(true);
    const recipeInventory = inventory.filter((i) => i.tipe !== 'Alat');
    setKomposisi([{ itemId: recipeInventory[0]?.id ?? 1, jumlahPerPorsi: 1 }]);
    setDraftAddonGroupIds([]);
    setFormError('');
    setFotoError('');
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditingId(p.id);
    setNama(p.nama);
    setJenis(p.jenis);
    setRingkasanIsi(p.ringkasanIsi);
    setDeskripsi(p.deskripsi);
    setIsiText(p.isiLengkap.join('\n'));
    setHargaStr(String(p.hargaPerPorsi));
    setFotoUrl(p.fotoUrl);
    setFotoName(p.fotoUrl ? `${p.nama}.jpg` : '');
    setAktif(p.aktif);
    setKomposisi(p.komposisi.map((k) => ({ ...k })));
    const activeMappedIds =
      p.produkGrupAddOn && p.produkGrupAddOn.length > 0
        ? p.produkGrupAddOn.filter((m) => m.aktif).map((m) => m.id_grup_addon)
        : (p.grupAddOn ?? []).map((g) => g.id_grup_addon);
    setDraftAddonGroupIds(activeMappedIds);
    setFormError('');
    setFotoError('');
    setModalOpen(true);
  };

  const addCompRow = () => {
    const recipeInventory = inventory.filter((i) => i.tipe !== 'Alat');
    const unused = recipeInventory.find(
      (inv) => !komposisi.some((k) => k.itemId === inv.id)
    );
    setKomposisi((prev) => [
      ...prev,
      { itemId: unused?.id ?? recipeInventory[0]?.id ?? 1, jumlahPerPorsi: 1 },
    ]);
  };

  const removeCompRow = (idx: number) => {
    setKomposisi((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const harga = Number(hargaStr);
    if (!Number.isFinite(harga) || harga <= 0) {
      setFormError('Harga per porsi harus lebih dari Rp0.');
      return;
    }

    const cleanComp = komposisi.filter((k) => k.jumlahPerPorsi > 0);
    const isiLines = isiText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const res = await saveProduct({
      id: editingId,
      nama,
      jenis,
      ringkasanIsi: ringkasanIsi.trim() || isiLines.join(', '),
      deskripsi: deskripsi.trim() || ringkasanIsi.trim(),
      isiLengkap: isiLines.length > 0 ? isiLines : [ringkasanIsi.trim()],
      hargaPerPorsi: harga,
      fotoUrl,
      aktif,
      komposisi: cleanComp,
      ...(editingId === undefined
        ? {
            grupAddon: draftAddonGroupIds.map((gid, idx) => ({
              id_grup_addon: gid,
              urutan: idx + 1,
            })),
          }
        : {}),
    });

    if (!res.ok) {
      setFormError(res.error || 'Gagal menyimpan produk.');
      return;
    }

    setModalOpen(false);
  };

  const handleToggleExistingAddonMapping = async (
    groupId: number,
    currentlyActive: boolean,
    nextUrutan: number
  ) => {
    if (!editingId) {
      setDraftAddonGroupIds((prev) =>
        currentlyActive ? prev.filter((id) => id !== groupId) : [...prev, groupId]
      );
      return;
    }

    setAddonBusyId(groupId);
    try {
      const res = currentlyActive
        ? await detachProductAddonGroup(editingId, groupId)
        : await attachProductAddonGroup(editingId, groupId, nextUrutan);
      if (!res.ok) {
        setFormError(res.error || 'Pemetaan grup add-on gagal diperbarui.');
      }
    } finally {
      setAddonBusyId(null);
    }
  };

  const hasFilters =
    search.trim() !== '' || jenisFilter !== 'Semua' || statusFilter !== 'semua';

  const resetFilters = () => {
    setSearch('');
    setJenisFilter('Semua');
    setStatusFilter('semua');
    setPage(1);
  };

  if (currentUser?.role !== 'Owner') {
    return (
      <AdminLayout title="Kelola Katalog Paket">
        <EmptyState
          title="Akses Terbatas untuk Owner"
          description="Halaman Kelola Katalog Paket hanya dapat diakses oleh akun Owner."
        />
      </AdminLayout>
    );
  }

  return (
    <AdminLayout
      title="Kelola Katalog Paket"
      subtitle="Atur menu paket katering, harga per porsi, foto, status aktif, komposisi bahan, serta pemetaan grup add-on."
      actions={
        <Button variant="primary" size="sm" onClick={openAdd}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Tambah Paket Baru
        </Button>
      }
    >
      <div className="space-y-4">
        {/* Search, Category & Status Filter Bar */}
        <section className="card-editorial rounded-2xl p-4 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#525E54]"
                aria-hidden="true"
              />
              <label htmlFor="admin-prod-search" className="sr-only">
                Cari menu paket
              </label>
              <input
                id="admin-prod-search"
                type="search"
                maxLength={100}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari nama menu atau isi paket..."
                className="min-h-[40px] w-full rounded-[10px] border border-[#CFC9BC] bg-[#FBF9F5] pl-10 pr-3.5 text-sm text-[#1D2820] placeholder:text-[#788279] focus:border-[#205236] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#205236]/15"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter jenis menu"
                value={jenisFilter}
                onChange={(e) => {
                  setJenisFilter(e.target.value as 'Semua' | JenisPaket);
                  setPage(1);
                }}
                className="min-h-[40px] rounded-[10px] border border-[#CFC9BC] bg-[#FBF9F5] px-3 text-xs font-semibold text-[#1D2820] focus:border-[#205236] focus:bg-white focus:outline-none cursor-pointer"
              >
                {filterCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'Semua' ? 'Semua Jenis' : cat}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter status aktif menu"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'semua' | 'aktif' | 'nonaktif');
                  setPage(1);
                }}
                className="min-h-[40px] rounded-[10px] border border-[#CFC9BC] bg-[#FBF9F5] px-3 text-xs font-semibold text-[#1D2820] focus:border-[#205236] focus:bg-white focus:outline-none cursor-pointer"
              >
                <option value="semua">Semua Status</option>
                <option value="aktif">Aktif</option>
                <option value="nonaktif">Nonaktif</option>
              </select>

              {hasFilters && (
                <Button variant="ghost" size="sm" onClick={resetFilters}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE4] pt-2.5 text-xs text-[#525E54] tabular-nums">
            <span>
              {filteredProducts.length > 0 ? (
                <>
                  Menampilkan{' '}
                  <strong className="font-semibold text-[#1D2820]">
                    {rangeStart}–{rangeEnd}
                  </strong>{' '}
                  dari{' '}
                  <strong className="font-semibold text-[#1D2820]">
                    {filteredProducts.length}
                  </strong>{' '}
                  menu
                </>
              ) : (
                <>Tidak ada menu yang sesuai filter</>
              )}
            </span>
            <span>Total katalog terdaftar: {products.length} menu</span>
          </div>
        </section>

        {filteredProducts.length === 0 ? (
          <EmptyState
            title="Menu tidak ditemukan"
            description="Tidak ada menu yang cocok dengan pencarian atau filter status yang dipilih."
            action={
              hasFilters ? (
                <Button variant="secondary" size="sm" onClick={resetFilters}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Atur Ulang Filter
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <section className="card-editorial overflow-hidden rounded-2xl">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-sm">
                  <thead className="bg-[#EBF3EA] text-xs font-semibold text-[#1D2820]">
                    <tr>
                      <th className="px-4 py-3 text-left">Menu Paket</th>
                      <th className="px-4 py-3 text-left">Jenis</th>
                      <th className="px-4 py-3 text-right">Harga/Porsi</th>
                      <th className="px-4 py-3 text-left">Komposisi &amp; Add-On</th>
                      <th className="px-4 py-3 text-left">Status</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE4]">
                    {paginatedProducts.map((p) => {
                      const activeAddonCount =
                        p.produkGrupAddOn !== undefined && p.produkGrupAddOn.length > 0
                          ? p.produkGrupAddOn.filter((m) => m.aktif).length
                          : (p.grupAddOn?.length ?? 0);

                      return (
                        <tr key={p.id} className="hover:bg-[#FBF9F5]">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <ProductPhoto
                                src={p.fotoUrl}
                                alt={p.nama}
                                className="h-12 w-16 shrink-0 rounded-lg border border-[#DFDBD0]"
                              />
                              <div className="min-w-0">
                                <p className="font-brand text-base font-semibold text-[#1D2820]">
                                  {p.nama}
                                </p>
                                <p className="max-w-xs truncate text-xs text-[#525E54]">
                                  {p.ringkasanIsi}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold text-[#1D2820] whitespace-nowrap">
                            {p.jenis}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-[#205236] whitespace-nowrap tabular-price">
                            {formatRupiah(p.hargaPerPorsi)}
                          </td>
                          <td className="px-4 py-3 text-xs text-[#525E54] tabular-nums">
                            <div>
                              {p.komposisi.length} item (
                              {p.komposisi
                                .slice(0, 2)
                                .map((k) => {
                                  const inv = inventory.find((i) => i.id === k.itemId);
                                  return inv
                                    ? `${inv.nama} ${formatStockNumber(k.jumlahPerPorsi)} ${inv.satuan}`
                                    : '';
                                })
                                .filter(Boolean)
                                .join(', ')}
                              {p.komposisi.length > 2 ? ', ...' : ''})
                            </div>
                            {activeAddonCount > 0 && (
                              <span className="mt-1 inline-flex items-center gap-1 rounded-md border border-[#C6D9C3] bg-[#EBF3EA] px-2 py-0.5 text-[11px] font-semibold text-[#205236]">
                                <Layers className="h-3 w-3" aria-hidden="true" />
                                {activeAddonCount} grup add-on aktif
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {p.aktif ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#A8DAB5] bg-[#E6F4EA] px-2.5 py-1 text-[11.5px] font-semibold leading-none text-[#137333]">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Aktif
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-neutral-300 bg-neutral-100 px-2.5 py-1 text-[11.5px] font-semibold leading-none text-neutral-700">
                                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                Nonaktif
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => openEdit(p)}
                              >
                                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                Sunting
                              </Button>
                              <Button
                                variant={p.aktif ? 'ghost' : 'secondary'}
                                size="sm"
                                onClick={async () => {
                                  const result = await toggleProductActive(p.id);
                                  if (!result.ok) {
                                    pushToast({
                                      type: 'error',
                                      title: 'Status produk gagal diubah',
                                      message: result.error,
                                    });
                                  }
                                }}
                              >
                                <Power className="h-3.5 w-3.5" aria-hidden="true" />
                                {p.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <Pagination
              page={safePage}
              totalPages={totalPages}
              totalItems={filteredProducts.length}
              pageSize={pageSize}
              itemLabel="menu"
              pageSizeOptions={[5, 10, 20]}
              alwaysShow
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          </>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Sunting Paket Katering' : 'Tambah Paket Baru'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-3 text-xs font-semibold text-[#B42318]"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              id="prod-nama"
              label="Nama Paket (Unik)"
              required
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Contoh: Nasi Box Ayam Bakar"
            />
            <Select
              id="prod-jenis"
              label="Jenis Paket"
              value={jenis}
              onChange={(e) => setJenis(e.target.value as JenisPaket)}
            >
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              id="prod-harga"
              label="Harga per Porsi (Rp)"
              type="number"
              min={1}
              required
              value={hargaStr}
              onChange={(e) => setHargaStr(e.target.value)}
              className="tabular-price"
            />
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#1D2820] cursor-pointer">
                <input
                  type="checkbox"
                  checked={aktif}
                  onChange={(e) => setAktif(e.target.checked)}
                  className="h-4 w-4 accent-[#205236]"
                />
                <span>Tampilkan sebagai paket aktif di katalog</span>
              </label>
            </div>
          </div>

          <Input
            id="prod-ringkasan"
            label="Ringkasan Isi Singkat"
            required
            value={ringkasanIsi}
            onChange={(e) => setRingkasanIsi(e.target.value)}
            placeholder="Contoh: Nasi putih, ayam goreng, sayur tumis, dan sambal."
          />

          <Textarea
            id="prod-deskripsi"
            label="Deskripsi Lengkap"
            rows={2}
            value={deskripsi}
            onChange={(e) => setDeskripsi(e.target.value)}
          />

          <Textarea
            id="prod-isi"
            label="Daftar Isi Paket Lengkap (satu baris per item)"
            rows={3}
            value={isiText}
            onChange={(e) => setIsiText(e.target.value)}
            placeholder={'Nasi putih hangat\nAyam goreng lengkuas\nSambal bajak'}
          />

          <UploadArea
            id="prod-foto"
            label="Foto Paket (JPG/JPEG/PNG maksimal 2 MB)"
            maxSizeMb={2}
            valueUrl={fotoUrl}
            fileName={fotoName}
            error={fotoError}
            onFileSelected={(url, name) => {
              setFotoUrl(url);
              setFotoName(name);
              setFotoError('');
            }}
            onClear={() => {
              setFotoUrl('');
              setFotoName('');
            }}
            onError={(msg) => setFotoError(msg)}
          />

          {/* Composition table */}
          <div className="rounded-xl border border-[#DCE5DA] bg-[#F5F7F4] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-[#243128]">
                  Komposisi Bahan &amp; Kemasan per Porsi
                </p>
                <p className="text-xs text-[#55645A]">
                  Produk aktif wajib memiliki minimal satu komposisi.
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={addCompRow}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Tambah Item
              </Button>
            </div>

            {komposisi.length === 0 ? (
              <p className="text-xs font-medium text-[#B42318]">
                Belum ada baris komposisi.
              </p>
            ) : (
              <div className="space-y-2">
                {komposisi.map((row, idx) => {
                  const invItem = inventory.find((i) => i.id === row.itemId);
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-1 gap-2 rounded-lg border border-[#DCE5DA] bg-white p-2.5 sm:grid-cols-12 sm:items-center"
                    >
                      <div className="sm:col-span-6">
                        <select
                          aria-label={`Item komposisi ${idx + 1}`}
                          value={row.itemId}
                          onChange={(e) => {
                            const nextId = Number(e.target.value);
                            setKomposisi((prev) =>
                              prev.map((k, i) =>
                                i === idx ? { ...k, itemId: nextId } : k
                              )
                            );
                          }}
                          className="h-10 w-full rounded-lg border border-[#CBD6C8] px-2.5 text-xs"
                        >
                          {inventory
                            .filter((inv) => inv.tipe !== 'Alat')
                            .map((inv) => (
                              <option key={inv.id} value={inv.id}>
                                {inv.nama} ({inv.tipe})
                              </option>
                            ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-2 sm:col-span-6">
                        <input
                          type="number"
                          step="0.001"
                          min="0.001"
                          aria-label={`Jumlah per porsi ${idx + 1}`}
                          value={row.jumlahPerPorsi}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setKomposisi((prev) =>
                              prev.map((k, i) =>
                                i === idx ? { ...k, jumlahPerPorsi: val } : k
                              )
                            );
                          }}
                          className="h-10 flex-1 rounded-lg border border-[#CBD6C8] px-2.5 text-right text-xs"
                        />
                        <span className="w-12 text-xs font-medium text-[#55645A]">
                          {invItem?.satuan ?? '-'}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeCompRow(idx)}
                          aria-label="Hapus baris komposisi"
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#B42318] hover:bg-[#FEF3F2] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/*Pemetaan Grup Add-On Produk (POST pasang & PATCH nonaktifkan)*/}
          {addonGroups.length > 0 && (
            <div className="rounded-xl border border-[#DFDBD0] bg-[#FBF9F5] p-4 space-y-3">
              <div>
                <p className="text-sm font-bold text-[#1D2820]">
                  Pemetaan Grup Add-On Paket
                </p>
                <p className="text-xs text-[#525E54]">
                  {editingId
                    ? 'Pasang atau nonaktifkan pemetaan grup add-on pada paket ini secara langsung (soft-delete tanpa menghapus riwayat).'
                    : 'Pilih grup add-on yang ingin langsung dipasang saat paket baru dibuat.'}
                </p>
              </div>

              <div className="space-y-2">
                {addonGroups
                  .filter((g) => g.aktif)
                  .map((group, idx) => {
                    const existingMap = editingProduct?.produkGrupAddOn?.find(
                      (m) => m.id_grup_addon === group.id_grup_addon
                    );
                    const isMappedActive = editingId
                      ? existingMap
                        ? existingMap.aktif
                        : Boolean(
                            editingProduct?.grupAddOn?.some(
                              (g) => g.id_grup_addon === group.id_grup_addon
                            )
                          )
                      : draftAddonGroupIds.includes(group.id_grup_addon);

                    return (
                      <div
                        key={group.id_grup_addon}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DFDBD0] bg-white px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[#1D2820]">
                            {group.nama_grup}
                          </p>
                          <p className="text-[11px] text-[#525E54] tabular-nums">
                            {group.maks_pilih !== null
                              ? `Pilih ${group.min_pilih}–${group.maks_pilih}`
                              : `Min. ${group.min_pilih} (tanpa batas maks.)`}{' '}
                            • {group.opsi.filter((o) => o.aktif).length} opsi aktif
                          </p>
                        </div>

                        <Button
                          variant={isMappedActive ? 'outline' : 'secondary'}
                          size="sm"
                          loading={addonBusyId === group.id_grup_addon}
                          disabled={addonBusyId !== null}
                          onClick={() =>
                            void handleToggleExistingAddonMapping(
                              group.id_grup_addon,
                              isMappedActive,
                              existingMap?.urutan ?? idx + 1
                            )
                          }
                        >
                          {isMappedActive ? 'Nonaktifkan' : 'Pasang Grup'}
                        </Button>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary">
              Simpan Produk
            </Button>
          </div>
        </form>
      </Modal>
    </AdminLayout>
  );
};
