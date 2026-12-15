import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Edit3,
  Info,
  Lock,
  Plus,
  Power,
  RotateCcw,
  Search,
} from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import { EmptyState } from '../../components/ui/Feedback';
import { Button, Input, Select, Textarea } from '../../components/ui/FormControls';
import { type SearchedInventoryItem, useApp } from '../../context/AppContext';
import type {
  InventoryItem,
  InventoryMutationType,
  InventoryType,
  InventoryUnit,
} from '../../types/domain';
import { formatStockNumber } from '../../utils/format';

export const AdminStockPage: React.FC = () => {
  const {
    currentUser,
    branches,
    inventory,
    searchInventoryItems,
    createInventoryItem,
    updateInventoryItem,
    setInventoryItemActive,
    mutateInventory,
  } = useApp();

  const isOwner = currentUser?.role === 'Owner';
  const [selectedBranchId, setSelectedBranchId] = useState<number>(() =>
    currentUser?.role === 'Admin' && currentUser.idCabang
      ? currentUser.idCabang
      : (branches[0]?.id ?? 1)
  );
  const activeBranchId = currentUser?.role === 'Admin' && currentUser.idCabang
    ? currentUser.idCabang
    : selectedBranchId;

  const [activeTypeTab, setActiveTypeTab] =
    useState<InventoryType>('Bahan Baku');
  const [statusFilter, setStatusFilter] = useState<'aktif' | 'nonaktif'>('aktif');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [searchedItems, setSearchedItems] = useState<SearchedInventoryItem[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const [formMode, setFormMode] = useState<'mutasi' | 'sunting' | 'baru'>('mutasi');

  // Selected item ID shared by mutasi & sunting
  const [selectedItemId, setSelectedItemId] = useState<number>(
    () => inventory[0]?.id ?? 1
  );

  // Mutasi form
  const [jenisMutasi, setJenisMutasi] =
    useState<InventoryMutationType>('Tambah');
  const [jumlahStr, setJumlahStr] = useState('');
  const [batasMinStr, setBatasMinStr] = useState('');
  const [updateBatasMin, setUpdateBatasMin] = useState(false);
  const [keterangan, setKeterangan] = useState('');

  // Edit item form (PUT /api/admin/item/:id_item)
  const [editNama, setEditNama] = useState('');
  const [editTipe, setEditTipe] = useState<InventoryType>('Bahan Baku');
  const [editSatuan, setEditSatuan] = useState<InventoryUnit>('kg');
  const [editBatasMin, setEditBatasMin] = useState('');
  const [editAktif, setEditAktif] = useState(true);
  const [lockedUnitIds, setLockedUnitIds] = useState<Record<number, boolean>>({});

  // New item form
  const [newNama, setNewNama] = useState('');
  const [newTipe, setNewTipe] = useState<InventoryType>('Bahan Baku');
  const [newSatuan, setNewSatuan] = useState<InventoryUnit>('kg');
  const [newStokAwal, setNewStokAwal] = useState('0');
  const [newBatasMin, setNewBatasMin] = useState('');

  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Fetch filtered items from POST /api/admin/stok/cari (aktif: true | false)
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setIsSearching(true);
      void searchInventoryItems({
        idCabang: activeBranchId,
        kataKunci: searchKeyword.trim(),
        aktif: statusFilter === 'aktif',
        page: 1,
        pageSize: 100,
      })
        .then((res) => {
          if (!cancelled) {
            setSearchedItems(res.items);
          }
        })
        .catch(() => {
          if (!cancelled && statusFilter === 'aktif') {
            setSearchedItems(null);
          }
        })
        .finally(() => {
          if (!cancelled) setIsSearching(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeBranchId, inventory, searchInventoryItems, searchKeyword, statusFilter]);

  const sourceItems: SearchedInventoryItem[] = useMemo(() => {
    if (searchedItems !== null) return searchedItems;
    if (statusFilter === 'nonaktif') return [];
    const q = searchKeyword.trim().toLowerCase();
    return inventory
      .filter((i) => !q || i.nama.toLowerCase().includes(q))
      .map((i) => {
        const branchStock = i.stokCabang?.find((s) => s.idCabang === activeBranchId);
        return {
          ...i,
          stok: branchStock ? branchStock.stok : i.stok,
          batasMinimum: branchStock ? branchStock.batasMinimum : i.batasMinimum,
          aktif: i.aktif ?? true,
        };
      });
  }, [activeBranchId, inventory, searchKeyword, searchedItems, statusFilter]);

  const filteredItems = useMemo(
    () => sourceItems.filter((i) => i.tipe === activeTypeTab),
    [sourceItems, activeTypeTab]
  );

  const allKnownItems = useMemo(() => {
    const map = new Map<number, SearchedInventoryItem>();
    for (const inv of inventory) {
      map.set(inv.id, { ...inv, aktif: inv.aktif ?? true });
    }
    for (const row of sourceItems) {
      const prev = map.get(row.id);
      map.set(row.id, {
        ...row,
        sudahDigunakan:
          row.sudahDigunakan || prev?.sudahDigunakan || Boolean(lockedUnitIds[row.id]),
      });
    }
    return Array.from(map.values());
  }, [inventory, lockedUnitIds, sourceItems]);

  const selectedItem = allKnownItems.find((i) => i.id === Number(selectedItemId));
  const isSelectedUnitLocked = Boolean(
    selectedItem && (selectedItem.sudahDigunakan || lockedUnitIds[selectedItem.id])
  );

  const populateEditForm = (item: SearchedInventoryItem) => {
    setSelectedItemId(item.id);
    setEditNama(item.nama);
    setEditTipe(item.tipe);
    setEditSatuan(item.satuan);
    setEditBatasMin(item.batasMinimum !== null ? String(item.batasMinimum) : '');
    setEditAktif(item.aktif);
    setFormError('');
  };

  const validateMax3Decimals = (valStr: string) => {
    if (!/^\d+(\.\d{1,3})?$/.test(valStr.trim())) {
      return false;
    }
    return true;
  };

  const handleMutasiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!selectedItem) {
      setFormError('Pilih item stok terlebih dahulu.');
      return;
    }
    if (!selectedItem.aktif) {
      setFormError('Item berstatus nonaktif. Pulihkan item terlebih dahulu sebelum mencatat mutasi stok.');
      return;
    }
    if (!jumlahStr.trim() || !validateMax3Decimals(jumlahStr)) {
      setFormError('Jumlah harus angka non-negatif dengan maksimal 3 angka desimal.');
      return;
    }

    let nextBatas: number | null | undefined = undefined;
    if (updateBatasMin) {
      if (!batasMinStr.trim()) {
        nextBatas = null;
      } else if (!validateMax3Decimals(batasMinStr)) {
        setFormError('Batas minimum maksimal 3 angka desimal.');
        return;
      } else {
        nextBatas = Number(batasMinStr);
      }
    }

    setIsSaving(true);
    try {
      const res = await mutateInventory({
        idCabang: activeBranchId,
        itemId: selectedItem.id,
        jenisMutasi,
        jumlah: Number(jumlahStr),
        batasMinimum: nextBatas,
        keterangan,
      });

      if (!res.ok) {
        setFormError(res.error || 'Gagal memperbarui stok.');
        return;
      }

      setJumlahStr('');
      setKeterangan('');
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!selectedItem) {
      setFormError('Pilih item inventaris yang ingin disunting.');
      return;
    }
    if (!editNama.trim()) {
      setFormError('Nama item wajib diisi.');
      return;
    }
    if (editBatasMin.trim() && !validateMax3Decimals(editBatasMin)) {
      setFormError('Batas minimum maksimal 3 angka desimal.');
      return;
    }

    setIsSaving(true);
    try {
      const res = await updateInventoryItem({
        id: selectedItem.id,
        nama: editNama.trim(),
        tipe: editTipe,
        satuan: isSelectedUnitLocked ? selectedItem.satuan : editSatuan,
        batasMinimum: editBatasMin.trim() ? Number(editBatasMin) : null,
        aktif: editAktif,
      });

      if (!res.ok) {
        if ((res.error ?? '').toLowerCase().includes('satuan')) {
          setLockedUnitIds((prev) => ({ ...prev, [selectedItem.id]: true }));
          setEditSatuan(selectedItem.satuan);
        }
        setFormError(res.error || 'Gagal memperbarui detail item.');
        return;
      }

      setActiveTypeTab(editTipe);
      setStatusFilter(editAktif ? 'aktif' : 'nonaktif');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleItemActive = async (item: SearchedInventoryItem) => {
    setFormError('');
    const nextActive = !item.aktif;
    const res = await setInventoryItemActive(item.id, nextActive);
    if (!res.ok) {
      setFormError(res.error || 'Status aktif item gagal diperbarui.');
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!newNama.trim()) {
      setFormError('Nama item wajib diisi.');
      return;
    }
    if (!validateMax3Decimals(newStokAwal)) {
      setFormError('Stok awal harus angka >= 0 dengan maksimal 3 angka desimal.');
      return;
    }
    if (newBatasMin.trim() && !validateMax3Decimals(newBatasMin)) {
      setFormError('Batas minimum maksimal 3 angka desimal.');
      return;
    }

    const res = await createInventoryItem({
      idCabang: activeBranchId,
      nama: newNama,
      tipe: newTipe,
      satuan: newSatuan,
      stokAwal: Number(newStokAwal),
      batasMinimum: newBatasMin.trim() ? Number(newBatasMin) : null,
    });

    if (!res.ok || !res.item) {
      setFormError(res.error || 'Gagal menambahkan item.');
      return;
    }

    setActiveTypeTab(res.item.tipe);
    setSelectedItemId(res.item.id);
    setNewNama('');
    setNewStokAwal('0');
    setNewBatasMin('');
    setFormMode('mutasi');
  };

  const renderCondition = (item: InventoryItem) => {
    if (item.batasMinimum === null) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#CBD6C8] bg-[#F5F7F4] px-2.5 py-1 text-xs font-medium text-[#55645A]">
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
          Belum diatur
        </span>
      );
    }
    if (item.stok <= 0) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#FECDCA] bg-[#FEF3F2] px-2.5 py-1 text-xs font-semibold text-[#B42318]">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          Habis
        </span>
      );
    }
    if (item.stok <= item.batasMinimum) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#F3D88C] bg-[#FEF7E0] px-2.5 py-1 text-xs font-semibold text-[#855800]">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          Stok Menipis
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#A8DAB5] bg-[#E6F4EA] px-2.5 py-1 text-xs font-semibold text-[#137333]">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        Aman
      </span>
    );
  };

  return (
    <AdminLayout
      title="Kelola Stok Bahan, Kemasan &amp; Alat"
      subtitle="Kelola bahan baku, kemasan, dan inventaris alat dapur, catat mutasi stok, atau nonaktifkan item tanpa menghapus riwayat."
      actions={
        isOwner && branches.length > 0 ? (
          <select
            aria-label="Pilih cabang stok"
            value={activeBranchId}
            onChange={(e) => setSelectedBranchId(Number(e.target.value))}
            className="min-h-[38px] rounded-[10px] border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white focus:outline-none cursor-pointer"
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id} className="text-[#1D2820]">
                {b.nama}
              </option>
            ))}
          </select>
        ) : undefined
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Inventory Table & Search/Active Filter */}
        <div className="lg:col-span-7 space-y-4">
          <div className="card-editorial rounded-2xl p-4 space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#525E54]"
                  aria-hidden="true"
                />
                <label htmlFor="stok-search" className="sr-only">
                  Cari nama item inventaris
                </label>
                <input
                  id="stok-search"
                  type="search"
                  maxLength={100}
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                  placeholder="Cari nama bahan baku, kemasan, atau alat..."
                  className="min-h-[40px] w-full rounded-[10px] border border-[#CFC9BC] bg-[#FBF9F5] pl-10 pr-3.5 text-sm text-[#1D2820] placeholder:text-[#788279] focus:border-[#205236] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#205236]/15"
                />
              </div>

              <div
                role="group"
                aria-label="Filter status aktif item"
                className="inline-flex items-center self-start rounded-xl border border-[#DFDBD0] bg-[#F4F2EC] p-0.5 sm:self-auto"
              >
                <button
                  type="button"
                  aria-pressed={statusFilter === 'aktif'}
                  onClick={() => setStatusFilter('aktif')}
                  className={`rounded-[9px] px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    statusFilter === 'aktif'
                      ? 'bg-[#205236] text-white shadow-2xs'
                      : 'text-[#525E54] hover:text-[#1D2820]'
                  }`}
                >
                  Item Aktif
                </button>
                <button
                  type="button"
                  aria-pressed={statusFilter === 'nonaktif'}
                  onClick={() => setStatusFilter('nonaktif')}
                  className={`rounded-[9px] px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    statusFilter === 'nonaktif'
                      ? 'bg-[#1D2820] text-white shadow-2xs'
                      : 'text-[#525E54] hover:text-[#1D2820]'
                  }`}
                >
                  Nonaktif
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE4] pt-3">
              <div className="flex flex-wrap gap-2">
                {(['Bahan Baku', 'Kemasan', 'Alat'] as InventoryType[]).map((t) => {
                  const count = sourceItems.filter((i) => i.tipe === t).length;
                  return (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={activeTypeTab === t}
                      onClick={() => setActiveTypeTab(t)}
                      className={`min-h-[38px] rounded-full px-4 text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                        activeTypeTab === t
                          ? 'bg-[#205236] text-white shadow-2xs'
                          : 'border border-[#DFDBD0] bg-[#FBF9F5] text-[#1D2820] hover:bg-[#EBF3EA]'
                      }`}
                    >
                      {t} ({count})
                    </button>
                  );
                })}
              </div>
              {isSearching && (
                <span className="text-xs text-[#525E54]">Memuat data...</span>
              )}
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <EmptyState
              title={
                statusFilter === 'nonaktif'
                  ? `Tidak ada ${activeTypeTab.toLowerCase()} nonaktif`
                  : `Item ${activeTypeTab.toLowerCase()} tidak ditemukan`
              }
              description={
                searchKeyword.trim()
                  ? 'Coba ubah kata kunci pencarian atau pilih tab tipe lainnya.'
                  : statusFilter === 'nonaktif'
                    ? 'Seluruh item pada kategori ini sedang aktif.'
                    : 'Tambahkan item inventaris baru melalui formulir di samping.'
              }
              action={
                searchKeyword.trim() ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setSearchKeyword('')}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Bersihkan Pencarian
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <section className="card-editorial overflow-hidden rounded-2xl">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="bg-[#EBF3EA] text-xs font-semibold text-[#1D2820]">
                    <tr>
                      <th className="px-4 py-3 text-left">Item</th>
                      <th className="px-4 py-3 text-right">Stok</th>
                      <th className="px-4 py-3 text-left">Satuan</th>
                      <th className="px-4 py-3 text-right">Batas Minimum</th>
                      <th className="px-4 py-3 text-left">Kondisi</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE4]">
                    {filteredItems.map((item) => {
                      const unitLocked =
                        item.sudahDigunakan || Boolean(lockedUnitIds[item.id]);
                      const isRowSelected = selectedItemId === item.id;
                      return (
                        <tr
                          key={item.id}
                          onClick={() => {
                            setSelectedItemId(item.id);
                            if (item.aktif) {
                              setFormMode('mutasi');
                              setBatasMinStr(
                                item.batasMinimum !== null
                                  ? String(item.batasMinimum)
                                  : ''
                              );
                              setFormError('');
                            } else {
                              populateEditForm(item);
                              setFormMode('sunting');
                            }
                          }}
                          className={`cursor-pointer transition-colors ${
                            isRowSelected && formMode !== 'baru'
                              ? 'bg-[#EBF3EA]/65'
                              : 'hover:bg-[#FBF9F5]'
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-semibold text-[#1D2820]">
                                {item.nama}
                              </p>
                              {!item.aktif && (
                                <span className="rounded-full border border-neutral-300 bg-neutral-100 px-2 py-0.5 text-[10.5px] font-semibold text-neutral-700">
                                  Nonaktif
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-[#525E54]">
                              {unitLocked
                                ? 'Satuan terkunci (sudah dipakai di resep/transaksi)'
                                : 'Satuan dapat disesuaikan'}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-[#1D2820] tabular-nums">
                            {formatStockNumber(item.stok)}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-[#525E54]">
                            {item.satuan}
                          </td>
                          <td className="px-4 py-3 text-right text-xs text-[#525E54] tabular-nums">
                            {item.batasMinimum !== null
                              ? `${formatStockNumber(item.batasMinimum)} ${item.satuan}`
                              : 'Belum diatur'}
                          </td>
                          <td className="px-4 py-3">{renderCondition(item)}</td>
                          <td
                            className="px-4 py-3 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  populateEditForm(item);
                                  setFormMode('sunting');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#CFC9BC] bg-white px-2.5 py-1 text-xs font-semibold text-[#1D2820] hover:bg-[#F4F2EC] cursor-pointer"
                              >
                                <Edit3 className="h-3 w-3" aria-hidden="true" />
                                Sunting
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleItemActive(item)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                                  item.aktif
                                    ? 'border-[#DFDBD0] bg-[#FBF9F5] text-[#525E54] hover:border-[#B42318]/40 hover:bg-[#FEF3F2] hover:text-[#B42318]'
                                    : 'border-[#C6D9C3] bg-[#EBF3EA] text-[#205236] hover:bg-[#DFECE0]'
                                }`}
                              >
                                <Power className="h-3 w-3" aria-hidden="true" />
                                {item.aktif ? 'Nonaktifkan' : 'Pulihkan'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        {/* Right: Mutasi / Sunting Detail / Tambah Item Baru */}
        <div className="lg:col-span-5">
          <section className="card-editorial rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#F4F2EC] p-1">
              <button
                type="button"
                onClick={() => {
                  setFormMode('mutasi');
                  setFormError('');
                }}
                className={`min-h-[38px] rounded-lg px-2 text-xs font-bold transition-colors cursor-pointer ${
                  formMode === 'mutasi'
                    ? 'bg-white text-[#205236] shadow-2xs'
                    : 'text-[#525E54] hover:text-[#1D2820]'
                }`}
              >
                <Boxes className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                Mutasi Stok
              </button>
              <button
                type="button"
                onClick={() => {
                  if (selectedItem) populateEditForm(selectedItem);
                  setFormMode('sunting');
                  setFormError('');
                }}
                className={`min-h-[38px] rounded-lg px-2 text-xs font-bold transition-colors cursor-pointer ${
                  formMode === 'sunting'
                    ? 'bg-white text-[#205236] shadow-2xs'
                    : 'text-[#525E54] hover:text-[#1D2820]'
                }`}
              >
                <Edit3 className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                Sunting Detail
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormMode('baru');
                  setFormError('');
                }}
                className={`min-h-[38px] rounded-lg px-2 text-xs font-bold transition-colors cursor-pointer ${
                  formMode === 'baru'
                    ? 'bg-white text-[#205236] shadow-2xs'
                    : 'text-[#525E54] hover:text-[#1D2820]'
                }`}
              >
                <Plus className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                Item Baru
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-3 text-xs font-semibold text-[#B42318]"
              >
                {formError}
              </div>
            )}

            {formMode === 'mutasi' ? (
              <form onSubmit={handleMutasiSubmit} className="space-y-4">
                <Select
                  id="stok-item"
                  label="Pilih Item Aktif"
                  value={selectedItemId}
                  onChange={(e) => setSelectedItemId(Number(e.target.value))}
                >
                  {inventory.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.nama} ({i.tipe}) — {formatStockNumber(i.stok)}{' '}
                      {i.satuan}
                    </option>
                  ))}
                </Select>

                {selectedItem && (
                  <div className="rounded-xl bg-[#F4F2EC] p-3 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-[#525E54]">Stok Saat Ini</span>
                      <span className="font-bold text-[#1D2820] tabular-nums">
                        {formatStockNumber(selectedItem.stok)}{' '}
                        {selectedItem.satuan}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#525E54]">Satuan</span>
                      <span className="font-semibold text-[#1D2820]">
                        {selectedItem.satuan}{' '}
                        {isSelectedUnitLocked ? '(Terkunci)' : ''}
                      </span>
                    </div>
                  </div>
                )}

                <Select
                  id="stok-mutasi"
                  label="Jenis Perubahan"
                  value={jenisMutasi}
                  onChange={(e) =>
                    setJenisMutasi(e.target.value as InventoryMutationType)
                  }
                >
                  <option value="Tambah">Tambah</option>
                  <option value="Kurang">Kurang</option>
                  <option value="Koreksi Absolut">Koreksi Absolut</option>
                </Select>

                <Input
                  id="stok-jumlah"
                  label={`Jumlah (${selectedItem?.satuan ?? ''})`}
                  type="text"
                  inputMode="decimal"
                  required
                  value={jumlahStr}
                  onChange={(e) => setJumlahStr(e.target.value)}
                  className="tabular-nums"
                  placeholder="Contoh: 15 atau 2.500"
                  helper="Maksimal 3 angka desimal. Stok tidak boleh menjadi negatif."
                />

                <div className="space-y-2 rounded-xl border border-[#EFECE4] p-3">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1D2820] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={updateBatasMin}
                      onChange={(e) => setUpdateBatasMin(e.target.checked)}
                      className="h-4 w-4 accent-[#205236]"
                    />
                    <span>Ubah batas minimum item ini (opsional)</span>
                  </label>
                  {updateBatasMin && (
                    <Input
                      id="stok-min-edit"
                      label="Batas Minimum Baru (kosongkan untuk Belum diatur)"
                      type="text"
                      inputMode="decimal"
                      value={batasMinStr}
                      onChange={(e) => setBatasMinStr(e.target.value)}
                      className="tabular-nums"
                      placeholder="Kosong = Belum diatur"
                    />
                  )}
                </div>

                <Textarea
                  id="stok-ket"
                  label={
                    jenisMutasi === 'Koreksi Absolut'
                      ? 'Keterangan (Wajib untuk Koreksi Absolut)'
                      : 'Keterangan (Opsional)'
                  }
                  required={jenisMutasi === 'Koreksi Absolut'}
                  rows={2}
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder="Contoh: Belanja pasar pagi atau hasil stok opname fisik."
                />

                <Button
                  type="submit"
                  variant="primary"
                  loading={isSaving}
                  disabled={isSaving || !selectedItem?.aktif}
                  className="w-full"
                >
                  Simpan Perubahan Stok
                </Button>
              </form>
            ) : formMode === 'sunting' ? (
              <form onSubmit={handleEditSubmit} className="space-y-4">
                <Select
                  id="edit-item-select"
                  label="Pilih Item yang Disunting"
                  value={selectedItemId}
                  onChange={(e) => {
                    const nextId = Number(e.target.value);
                    const found = allKnownItems.find((i) => i.id === nextId);
                    if (found) populateEditForm(found);
                  }}
                >
                  {allKnownItems.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.nama} ({i.tipe}) {i.aktif ? '' : '— Nonaktif'}
                    </option>
                  ))}
                </Select>

                <Input
                  id="edit-item-nama"
                  label="Nama Item"
                  required
                  value={editNama}
                  onChange={(e) => setEditNama(e.target.value)}
                />

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Select
                    id="edit-item-tipe"
                    label="Tipe Item"
                    value={editTipe}
                    onChange={(e) => setEditTipe(e.target.value as InventoryType)}
                  >
                    <option value="Bahan Baku">Bahan Baku</option>
                    <option value="Kemasan">Kemasan</option>
                    <option value="Alat">Alat</option>
                  </Select>

                  <Select
                    id="edit-item-satuan"
                    label="Satuan Takar"
                    value={isSelectedUnitLocked && selectedItem ? selectedItem.satuan : editSatuan}
                    disabled={isSelectedUnitLocked}
                    onChange={(e) =>
                      setEditSatuan(e.target.value as InventoryUnit)
                    }
                    helper={
                      isSelectedUnitLocked
                        ? 'Satuan terkunci karena item sudah digunakan di resep atau mutasi stok.'
                        : 'Dapat diubah selama item belum dipakai pada resep/mutasi.'
                    }
                  >
                    <option value="kg">kg</option>
                    <option value="g">g</option>
                    <option value="liter">liter</option>
                    <option value="ml">ml</option>
                    <option value="pcs">pcs</option>
                    <option value="pack">pack</option>
                  </Select>
                </div>

                {isSelectedUnitLocked && (
                  <div className="flex items-start gap-2 rounded-xl border border-[#F3D88C] bg-[#FEF7E0]/75 p-3 text-xs text-[#724E00]">
                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Satuan <strong>{selectedItem?.satuan}</strong> dikunci otomatis oleh aturan integritas database karena item ini sudah memiliki referensi komposisi paket, add-on, atau riwayat mutasi stok.
                    </span>
                  </div>
                )}

                <Input
                  id="edit-item-min"
                  label="Batas Minimum Peringatan (Opsional)"
                  type="text"
                  inputMode="decimal"
                  value={editBatasMin}
                  onChange={(e) => setEditBatasMin(e.target.value)}
                  className="tabular-nums"
                  placeholder="Kosongkan jika tidak dibatasi"
                />

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1D2820] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editAktif}
                    onChange={(e) => setEditAktif(e.target.checked)}
                    className="h-4 w-4 accent-[#205236]"
                  />
                  <span>Item berstatus Aktif (dapat dipakai pada komposisi &amp; mutasi)</span>
                </label>

                <Button
                  type="submit"
                  variant="primary"
                  loading={isSaving}
                  disabled={isSaving || !selectedItem}
                  className="w-full"
                >
                  Simpan Detail Item
                </Button>
              </form>
            ) : (
              <form onSubmit={handleCreateSubmit} className="space-y-4">
                <Input
                  id="new-item-nama"
                  label="Nama Item Baru"
                  required
                  value={newNama}
                  onChange={(e) => setNewNama(e.target.value)}
                  placeholder="Contoh: Daun Pisang"
                />
                <div className="grid grid-cols-2 gap-3">
                  <Select
                    id="new-item-tipe"
                    label="Tipe"
                    value={newTipe}
                    onChange={(e) => setNewTipe(e.target.value as InventoryType)}
                  >
                    <option value="Bahan Baku">Bahan Baku</option>
                    <option value="Kemasan">Kemasan</option>
                    <option value="Alat">Alat</option>
                  </Select>
                  <Select
                    id="new-item-satuan"
                    label="Satuan"
                    value={newSatuan}
                    onChange={(e) =>
                      setNewSatuan(e.target.value as InventoryUnit)
                    }
                  >
                    <option value="kg">kg</option>
                    <option value="g">g</option>
                    <option value="liter">liter</option>
                    <option value="ml">ml</option>
                    <option value="pcs">pcs</option>
                    <option value="pack">pack</option>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    id="new-item-stok"
                    label="Stok Awal"
                    type="text"
                    inputMode="decimal"
                    required
                    value={newStokAwal}
                    onChange={(e) => setNewStokAwal(e.target.value)}
                  />
                  <Input
                    id="new-item-min"
                    label="Batas Minimum (Opsional)"
                    type="text"
                    inputMode="decimal"
                    value={newBatasMin}
                    onChange={(e) => setNewBatasMin(e.target.value)}
                    placeholder="Kosong = Belum diatur"
                  />
                </div>
                <Button type="submit" variant="primary" className="w-full">
                  Tambah Item Inventaris
                </Button>
              </form>
            )}
          </section>
        </div>
      </div>
    </AdminLayout>
  );
};
