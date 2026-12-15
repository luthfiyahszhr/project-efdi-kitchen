import React, { useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Layers,
  Plus,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import { StoreStatusBanner } from '../../components/ui/Badges';
import { ProductPhoto } from '../../components/ui/DataDisplay';
import {
  BackButton,
  Button,
  DatePicker,
  Input,
  Select,
  Textarea,
  TimePicker,
} from '../../components/ui/FormControls';
import { useApp } from '../../context/AppContext';
import type { DeliveryMethod, MenuAddonGroup, OrderChannel, Product } from '../../types/domain';
import {
  addDaysIso,
  formatRupiah,
  getTodayWibDate,
  getWibParts,
  isAtLeastHoursFromNowWib,
  isValidIndonesianPhone,
} from '../../utils/format';

interface LineDraft {
  rowKey: string;
  produkId: number;
  jumlahPorsi: string;
  opsiAddonIds: number[];
}

function getDefaultAddonIdsForProduct(product?: Product): number[] {
  if (!product?.grupAddOn || product.grupAddOn.length === 0) return [];
  const defaults: number[] = [];
  for (const group of product.grupAddOn) {
    const flagged = group.opsi.filter((o) => o.is_default);
    const maxSlice = group.maks_pilih ?? undefined;
    if (flagged.length > 0) {
      defaults.push(...flagged.slice(0, maxSlice).map((o) => o.id_opsi));
    } else if (group.min_pilih > 0 && group.opsi.length > 0) {
      defaults.push(...group.opsi.slice(0, group.min_pilih).map((o) => o.id_opsi));
    }
  }
  return defaults;
}

export const OrderFormPage: React.FC = () => {
  const {
    currentUser,
    branches,
    products,
    persenDp,
    effectiveStoreStatus,
    orderDraft,
    setOrderDraft,
    createOrder,
  } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rowSeqRef = useRef(1);

  const isStaff =
    currentUser?.role === 'Admin' || currentUser?.role === 'Owner';
  const activeProducts = useMemo(
    () => products.filter((p) => p.aktif),
    [products]
  );

  const initialChannel: OrderChannel =
    isStaff && searchParams.get('kanal') === 'datang-langsung'
      ? 'Datang Langsung'
      : 'Online';

  const todayWib = getTodayWibDate();
  const tomorrowWib = addDaysIso(todayWib, 1);
  const defaultOnlineDate = isAtLeastHoursFromNowWib(tomorrowWib, '12:00', 24)
    ? tomorrowWib
    : addDaysIso(todayWib, 2);

  const [kanalState, setKanalState] = useState<OrderChannel>(initialChannel);
  const kanal: OrderChannel = isStaff ? kanalState : 'Online';
  const setKanal = setKanalState;
  const isAdmin = currentUser?.role === 'Admin';
  const [selectedBranchId, setSelectedBranchId] = useState<number>(() =>
    isAdmin && currentUser?.idCabang ? currentUser.idCabang : (branches[0]?.id ?? 1)
  );
  const activeBranchId = isAdmin && currentUser?.idCabang ? currentUser.idCabang : selectedBranchId;
  const selectedBranch = useMemo(
    () => branches.find((b) => b.id === activeBranchId) ?? branches[0],
    [activeBranchId, branches]
  );
  const isSelectedBranchOpen = selectedBranch
    ? selectedBranch.statusOperasional !== 'TUTUP'
    : effectiveStoreStatus.isOpen;
  const effectiveDpPercent = selectedBranch?.persenDp ?? persenDp;
  const isCustomerOnline =
    currentUser?.role === 'Customer' && kanal === 'Online';
  const isPhoneLocked = isCustomerOnline && Boolean(currentUser?.noKontak);

  const [namaPelanggan, setNamaPelanggan] = useState(() =>
    initialChannel === 'Online' && currentUser?.role === 'Customer'
      ? currentUser.namaLengkap
      : ''
  );
  const [noKontak, setNoKontak] = useState(() =>
    initialChannel === 'Online' && currentUser?.role === 'Customer'
      ? currentUser.noKontak ?? ''
      : ''
  );
  const [tanggalAcara, setTanggalAcara] = useState(() =>
    initialChannel === 'Datang Langsung' ? todayWib : defaultOnlineDate
  );
  const [waktuAcara, setWaktuAcara] = useState('12:00');
  const [metodePengambilan, setMetodePengambilan] = useState<DeliveryMethod>('Ambil Sendiri');
  const [alamatPengiriman, setAlamatPengiriman] = useState('');
  const [catatan, setCatatan] = useState('');

  const [rows, setRows] = useState<LineDraft[]>(() => {
    if (orderDraft?.items && orderDraft.items.length > 0) {
      return orderDraft.items.map((it, idx) => {
        const prod = activeProducts.find((p) => p.id === it.produkId);
        const initialAddons =
          it.opsiAddonIds && it.opsiAddonIds.length > 0
            ? it.opsiAddonIds
            : getDefaultAddonIdsForProduct(prod);
        return {
          rowKey: `row-init-${idx}`,
          produkId: it.produkId,
          jumlahPorsi: String(it.jumlahPorsi),
          opsiAddonIds: initialAddons,
        };
      });
    }
    const firstProd = activeProducts[0];
    return [
      {
        rowKey: 'row-init-0',
        produkId: firstProd?.id ?? 1,
        jumlahPorsi: '20',
        opsiAddonIds: getDefaultAddonIdsForProduct(firstProd),
      },
    ];
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const parsedLines = useMemo(() => {
    return rows.map((r) => {
      const prod =
        activeProducts.find((p) => p.id === Number(r.produkId)) ?? activeProducts[0];
      const effectiveProdukId = prod?.id ?? Number(r.produkId);
      const effectiveAddonIds =
        r.opsiAddonIds.length > 0
          ? r.opsiAddonIds
          : getDefaultAddonIdsForProduct(prod);
      const selectedSet = new Set(effectiveAddonIds);
      const selectedAddons: Array<{ id_opsi: number; nama_opsi: string; harga_tambahan: number }> = [];
      let addonPerPorsi = 0;
      if (prod?.grupAddOn) {
        for (const g of prod.grupAddOn) {
          for (const o of g.opsi) {
            if (selectedSet.has(o.id_opsi)) {
              selectedAddons.push({
                id_opsi: o.id_opsi,
                nama_opsi: o.nama_opsi,
                harga_tambahan: o.harga_tambahan,
              });
              addonPerPorsi += o.harga_tambahan;
            }
          }
        }
      }
      const qty = Number(r.jumlahPorsi);
      const validQty = Number.isInteger(qty) && qty >= 1 ? qty : 0;
      const unitPrice = prod ? prod.hargaPerPorsi + addonPerPorsi : 0;
      const subtotal = unitPrice * validQty;
      return {
        ...r,
        produkId: effectiveProdukId,
        effectiveAddonIds,
        selectedAddons,
        addonPerPorsi,
        unitPrice,
        prod,
        qty: validQty,
        subtotal,
      };
    });
  }, [rows, activeProducts]);

  const totalHarga = useMemo(
    () => parsedLines.reduce((sum, l) => sum + l.subtotal, 0),
    [parsedLines]
  );
  const dpMinimum = Math.ceil(totalHarga * (effectiveDpPercent / 100));

  const addRow = () => {
    const unused =
      activeProducts.find((p) => !rows.some((r) => r.produkId === p.id)) ??
      activeProducts[0];
    rowSeqRef.current += 1;
    setRows((prev) => [
      ...prev,
      {
        rowKey: `row-added-${rowSeqRef.current}`,
        produkId: unused?.id ?? 1,
        jumlahPorsi: '10',
        opsiAddonIds: getDefaultAddonIdsForProduct(unused),
      },
    ]);
  };

  const toggleLineAddon = (
    rowKey: string,
    currentEffectiveIds: number[],
    group: MenuAddonGroup,
    optionId: number
  ) => {
    const groupOptIds = new Set(group.opsi.map((o) => o.id_opsi));
    const currentInGroup = currentEffectiveIds.filter((oid) => groupOptIds.has(oid));
    const otherGroupIds = currentEffectiveIds.filter((oid) => !groupOptIds.has(oid));
    const isSelected = currentInGroup.includes(optionId);

    let nextInGroup = currentInGroup;
    if (group.maks_pilih === 1) {
      if (isSelected) {
        if (group.min_pilih === 0) nextInGroup = [];
      } else {
        nextInGroup = [optionId];
      }
    } else {
      if (isSelected) {
        if (currentInGroup.length > group.min_pilih) {
          nextInGroup = currentInGroup.filter((oid) => oid !== optionId);
        }
      } else if (group.maks_pilih === null || currentInGroup.length < group.maks_pilih) {
        nextInGroup = [...currentInGroup, optionId];
      }
    }

    setRows((prev) =>
      prev.map((r) =>
        r.rowKey === rowKey
          ? { ...r, opsiAddonIds: [...otherGroupIds, ...nextInGroup] }
          : r
      )
    );
  };

  const removeRow = (rowKey: string) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((r) => r.rowKey !== rowKey));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (!isSelectedBranchOpen) {
      setSubmitError(
        `Pemesanan di ${selectedBranch?.nama ?? 'cabang ini'} sedang tutup. Isian formulir Anda tetap dipertahankan hingga pemesanan dibuka kembali.`
      );
      return;
    }

    const nextErrors: Record<string, string> = {};
    const nameTrim = namaPelanggan.trim();
    if (nameTrim.length < 2 || nameTrim.length > 100) {
      nextErrors.namaPelanggan = 'Nama pemesan harus antara 2–100 karakter.';
    }

    if (!isValidIndonesianPhone(noKontak)) {
      nextErrors.noKontak =
        'Nomor kontak harus 10–15 digit dengan awalan 08 atau +62.';
    }

    if (!tanggalAcara) {
      nextErrors.tanggalAcara = 'Tanggal acara wajib dipilih.';
    } else if (kanal === 'Online' && !isAtLeastHoursFromNowWib(tanggalAcara, waktuAcara || '00:00', 24)) {
      nextErrors.tanggalAcara =
        'Jadwal acara pesanan online minimal 24 jam dari sekarang (WIB).';
    } else if (kanal === 'Datang Langsung') {
      if (tanggalAcara < todayWib) {
        nextErrors.tanggalAcara = 'Tanggal acara tidak boleh di masa lalu.';
      } else if (tanggalAcara === todayWib) {
        const wibNow = getWibParts(new Date());
        if (!waktuAcara || waktuAcara <= wibNow.timeShort) {
          nextErrors.waktuAcara = `Untuk acara hari ini, waktu acara harus setelah pukul ${wibNow.timeShort} WIB.`;
        }
      }
    }

    if (!waktuAcara) {
      nextErrors.waktuAcara = 'Waktu acara wajib dipilih.';
    }

    if (metodePengambilan === 'Delivery' && alamatPengiriman.trim().length < 5) {
      nextErrors.alamatPengiriman = 'Alamat pengiriman wajib diisi minimal 5 karakter.';
    }

    if (catatan.length > 500) {
      nextErrors.catatan = 'Catatan maksimal 500 karakter.';
    }

    const itemErrors: string[] = [];
    parsedLines.forEach((line, idx) => {
      const n = Number(line.jumlahPorsi);
      if (!Number.isInteger(n) || n < 1) {
        nextErrors[`row-${line.rowKey}`] =
          'Jumlah porsi harus bilangan bulat minimal 1.';
        itemErrors.push(`Baris ${idx + 1}`);
      }
      if (line.prod?.grupAddOn) {
        const selectedSet = new Set(line.effectiveAddonIds);
        for (const g of line.prod.grupAddOn) {
          const count = g.opsi.filter((o) => selectedSet.has(o.id_opsi)).length;
          if (count < g.min_pilih || (g.maks_pilih !== null && count > g.maks_pilih)) {
            nextErrors[`addon-${line.rowKey}`] =
              g.maks_pilih !== null
                ? `Pilih ${g.min_pilih}–${g.maks_pilih} opsi pada "${g.nama_grup}".`
                : `Pilih minimal ${g.min_pilih} opsi pada "${g.nama_grup}".`;
            itemErrors.push(`Add-on Baris ${idx + 1}`);
          }
        }
      }
    });
    if (parsedLines.length === 0) {
      nextErrors.items = 'Tambahkan minimal satu paket.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      const res = await createOrder({
        idCabang: activeBranchId,
        namaPelanggan,
        noKontak,
        kanal,
        metodePengambilan,
        alamatPengiriman: metodePengambilan === 'Delivery' ? alamatPengiriman : undefined,
        tanggalAcara,
        waktuAcara,
        catatan,
        items: parsedLines.map((l) => ({
          produkId: Number(l.produkId),
          jumlahPorsi: Number(l.jumlahPorsi),
          opsiAddonIds: l.effectiveAddonIds,
        })),
      });

      if (!res.ok || !res.order) {
        setSubmitError(res.error || 'Gagal membuat pesanan.');
        return;
      }

      setOrderDraft(null);
      navigate(`/pesanan/${res.order.kodePesanan}/ringkasan`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <CustomerLayout>
      <div className="animate-fade-up mx-auto max-w-6xl px-4 py-8 pb-28 sm:px-6 lg:pb-8">
        <div className="mb-4">
          <BackButton fallbackTo="/paket" />
        </div>
        <div className="mb-6">
          <h1 className="font-brand text-2xl font-bold tracking-tight text-[#1D2820] sm:text-3xl">
            Formulir Pemesanan Katering
          </h1>
          <p className="mt-1 text-sm text-[#525E54]">
            Lengkapi rincian pemesan, pilihan paket beserta add-on, dan jadwal acara Anda
            (waktu WIB).
          </p>
        </div>

        {!isSelectedBranchOpen && (
          <div className="mb-6">
            <StoreStatusBanner status={effectiveStoreStatus} showMode={isStaff} />
          </div>
        )}

        {!isSelectedBranchOpen && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-4 text-sm text-[#B42318]"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-bold">
                Pembuatan pesanan di {selectedBranch?.nama ?? 'cabang ini'} dinonaktifkan sementara
              </p>
              <p className="mt-0.5 text-xs">
                Cabang sedang tutup. Seluruh isian yang sudah Anda ketik tetap
                dipertahankan di halaman ini dan tidak akan hilang.
              </p>
            </div>
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-4 text-sm text-[#B42318]"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          noValidate
          className="grid grid-cols-1 gap-8 lg:grid-cols-12"
        >
          {/* Left Form Columns */}
          <div className="space-y-6 lg:col-span-8">
            {/* Channel selector only for Admin/Owner */}
            {isStaff && (
              <section className="rounded-2xl border border-[#C6D9C3] bg-[#EBF3EA]/70 p-5">
                <h2 className="font-brand text-lg font-semibold text-[#1D2820]">
                  Kanal Pemesanan (Pengelola)
                </h2>
                <p className="mt-0.5 text-xs text-[#525E54]">
                  Pilih Datang Langsung untuk mencatat pesanan pelanggan yang
                  datang langsung ke dapur.
                </p>
                <div className="mt-3 flex flex-wrap gap-3">
                  {(['Datang Langsung', 'Online'] as OrderChannel[]).map(
                    (ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => {
                          setKanal(ch);
                          if (ch === 'Online' && tanggalAcara < tomorrowWib) {
                            setTanggalAcara(tomorrowWib);
                          }
                        }}
                        className={`min-h-[42px] rounded-[10px] border px-4 text-sm font-semibold cursor-pointer ${
                          kanal === ch
                            ? 'border-[#205236] bg-[#205236] text-white'
                            : 'border-[#CFC9BC] bg-white text-[#1D2820]'
                        }`}
                      >
                        {ch}
                      </button>
                    )
                  )}
                </div>
              </section>
            )}

            {/* Section 0: Pilih Cabang / Toko */}
            {branches.length > 0 && (
              <section className="card-editorial rounded-2xl p-5 sm:p-6">
                <h2 className="font-brand text-lg font-semibold text-[#1D2820]">
                  Pilih Cabang Efdi Kitchen
                </h2>
                <p className="mt-0.5 text-xs text-[#525E54]">
                  {isAdmin
                    ? 'Pesanan otomatis tercatat pada cabang tempat Anda bertugas.'
                    : 'Pilih lokasi dapur/toko yang paling dekat atau sesuai untuk pesanan Anda.'}
                </p>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {branches.map((branch) => {
                    const selected = activeBranchId === branch.id;
                    const isOpen = branch.statusOperasional !== 'TUTUP';
                    return (
                      <button
                        key={branch.id}
                        type="button"
                        disabled={isAdmin && branch.id !== activeBranchId}
                        onClick={() => setSelectedBranchId(branch.id)}
                        className={`rounded-xl border p-4 text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                          selected
                            ? 'border-[#205236] bg-[#EBF3EA]/70 ring-1 ring-[#205236]'
                            : 'border-[#CFC9BC] bg-white hover:border-[#205236]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-[#1D2820]">
                            {branch.nama}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              isOpen
                                ? 'bg-[#E6F4EA] text-[#137333]'
                                : 'bg-[#FEF3F2] text-[#B42318]'
                            }`}
                          >
                            {isOpen ? 'Buka' : 'Tutup'}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#525E54]">{branch.alamat}</p>
                        {branch.noKontak && (
                          <p className="mt-0.5 text-[11px] text-[#525E54] tabular-nums">
                            Kontak: {branch.noKontak}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Section 1: Data Pemesan */}
            <section className="card-editorial rounded-2xl p-5 sm:p-6">
              <h2 className="font-brand text-lg font-semibold text-[#1D2820]">
                1. Data Pemesan
              </h2>
              <p className="mt-0.5 text-xs text-[#525E54]">
                {kanal === 'Datang Langsung'
                  ? 'Isi nama dan nomor kontak pelanggan sebenarnya.'
                  : isCustomerOnline
                    ? 'Nama pemesan dan nomor kontak diisi otomatis dari data akun terdaftar Anda.'
                    : 'Digunakan untuk pencatatan nota dan konfirmasi pesanan.'}
              </p>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  id="order-nama"
                  label="Nama Pemesan"
                  required
                  readOnly={isCustomerOnline}
                  value={namaPelanggan}
                  onChange={(e) => {
                    if (!isCustomerOnline) setNamaPelanggan(e.target.value);
                  }}
                  placeholder="Nama lengkap pemesan"
                  helper={isCustomerOnline ? 'Otomatis dari akun terdaftar' : undefined}
                  className={isCustomerOnline ? 'bg-[#F4F2EC] text-[#525E54] cursor-default' : ''}
                  error={errors.namaPelanggan}
                />
                <Input
                  id="order-kontak"
                  label="Nomor Kontak (WhatsApp/HP)"
                  required
                  readOnly={isPhoneLocked}
                  value={noKontak}
                  onChange={(e) => {
                    if (!isPhoneLocked) setNoKontak(e.target.value);
                  }}
                  placeholder="Nomor kontak pemesan"
                  helper={
                    isPhoneLocked
                      ? 'Otomatis dari akun terdaftar'
                      : '10–15 digit, diawali 08 atau +62'
                  }
                  className={isPhoneLocked ? 'bg-[#F4F2EC] text-[#525E54] cursor-default' : ''}
                  error={errors.noKontak}
                />
              </div>

              {/* Metode Pengambilan: Ambil Sendiri vs Delivery */}
              <div className="mt-5 border-t border-[#EFECE4] pt-4 space-y-3">
                <div>
                  <p className="text-sm font-semibold text-[#1D2820]">
                    Metode Pengambilan / Pengiriman
                  </p>
                  <p className="text-xs text-[#525E54]">
                    Delivery gratis ongkir khusus wilayah Kota {selectedBranch?.kota ?? 'Solo'}.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(['Ambil Sendiri', 'Delivery'] as DeliveryMethod[]).map((method) => {
                    const active = metodePengambilan === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        onClick={() => setMetodePengambilan(method)}
                        className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                          active
                            ? 'border-[#205236] bg-[#EBF3EA]/70 ring-1 ring-[#205236]'
                            : 'border-[#CFC9BC] bg-white hover:border-[#205236]/60'
                        }`}
                      >
                        <p className="text-sm font-semibold text-[#1D2820]">
                          {method === 'Ambil Sendiri'
                            ? 'Ambil Sendiri di Cabang'
                            : 'Delivery (Gratis Ongkir)'}
                        </p>
                        <p className="mt-0.5 text-xs text-[#525E54]">
                          {method === 'Ambil Sendiri'
                            ? `Diambil langsung di ${selectedBranch?.nama ?? 'cabang terpilih'}`
                            : `Khusus pengantaran area Kota ${selectedBranch?.kota ?? 'Solo'}`}
                        </p>
                      </button>
                    );
                  })}
                </div>
                {metodePengambilan === 'Delivery' && (
                  <Textarea
                    id="order-alamat-kirim"
                    label={`Alamat Pengiriman (Wilayah Kota ${selectedBranch?.kota ?? 'Solo'})`}
                    required
                    rows={2}
                    value={alamatPengiriman}
                    onChange={(e) => setAlamatPengiriman(e.target.value)}
                    placeholder="Contoh: Jl. Slamet Riyadi No. 123, Laweyan, Solo (Patokan depan ...)"
                    error={errors.alamatPengiriman}
                  />
                )}
              </div>
            </section>

            {/* Section 2: Rincian Paket */}
            <section className="card-editorial rounded-2xl p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-brand text-lg font-semibold text-[#1D2820]">
                    2. Rincian Paket &amp; Pilihan Add-On
                  </h2>
                  <p className="mt-0.5 text-xs text-[#525E54]">
                    Pilih satu atau lebih paket katering beserta porsi dan preferensi kemasan/add-on.
                  </p>
                </div>
                <Button variant="secondary" size="sm" onClick={addRow}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Tambah Paket
                </Button>
              </div>

              <div className="mt-4 space-y-4">
                {parsedLines.map((line, index) => {
                  const selectedSet = new Set(line.effectiveAddonIds);
                  return (
                    <div
                      key={line.rowKey}
                      className="rounded-xl border border-[#DFDBD0] bg-[#FBF9F5] p-4"
                    >
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <span className="eyebrow-label text-[#205236] tabular-nums">
                          Paket #{index + 1}
                        </span>
                        {rows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeRow(line.rowKey)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#B42318] hover:bg-[#FEF3F2] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Hapus
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                        <div className="sm:col-span-7">
                          <Select
                            id={`paket-${line.rowKey}`}
                            label="Pilih Paket Aktif"
                            required
                            value={line.produkId}
                            onChange={(e) => {
                              const nextId = Number(e.target.value);
                              const nextProd = activeProducts.find(
                                (p) => p.id === nextId
                              );
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.rowKey === line.rowKey
                                    ? {
                                        ...r,
                                        produkId: nextId,
                                        opsiAddonIds:
                                          getDefaultAddonIdsForProduct(nextProd),
                                      }
                                    : r
                                )
                              );
                            }}
                          >
                            {activeProducts.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.nama} — {formatRupiah(p.hargaPerPorsi)}/porsi
                              </option>
                            ))}
                          </Select>
                        </div>

                        <div className="sm:col-span-5">
                          <Input
                            id={`porsi-${line.rowKey}`}
                            label="Jumlah Porsi"
                            type="number"
                            min={1}
                            step={1}
                            required
                            value={line.jumlahPorsi}
                            onChange={(e) => {
                              const val = e.target.value;
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.rowKey === line.rowKey
                                    ? { ...r, jumlahPorsi: val }
                                    : r
                                )
                              );
                            }}
                            className="tabular-nums"
                            error={errors[`row-${line.rowKey}`]}
                          />
                        </div>
                      </div>

                      {line.prod?.grupAddOn && line.prod.grupAddOn.length > 0 && (
                        <div className="mt-3.5 rounded-xl border border-[#E6E2D8] bg-white p-3.5 space-y-3">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#205236]">
                            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Pilihan Kemasan / Add-On</span>
                          </div>
                          {line.prod.grupAddOn.map((group) => (
                            <div key={group.id_grup_addon} className="space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-[#1D2820]">
                                  {group.nama_grup}
                                </span>
                                <span className="text-[11px] text-[#525E54] tabular-nums">
                                  {group.min_pilih >= 1 && group.maks_pilih === 1
                                    ? 'Wajib pilih 1'
                                    : group.min_pilih >= 1 && group.maks_pilih !== null
                                      ? `Pilih ${group.min_pilih}–${group.maks_pilih}`
                                      : group.min_pilih >= 1
                                        ? `Wajib min. ${group.min_pilih}`
                                        : group.maks_pilih !== null
                                          ? `Opsional maks. ${group.maks_pilih}`
                                          : 'Opsional'}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {group.opsi.map((opt) => {
                                  const checked = selectedSet.has(opt.id_opsi);
                                  return (
                                    <button
                                      key={opt.id_opsi}
                                      type="button"
                                      aria-pressed={checked}
                                      onClick={() =>
                                        toggleLineAddon(
                                          line.rowKey,
                                          line.effectiveAddonIds,
                                          group,
                                          opt.id_opsi
                                        )
                                      }
                                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                                        checked
                                          ? 'border-[#205236] bg-[#EBF3EA] font-semibold text-[#205236]'
                                          : 'border-[#DFDBD0] bg-[#FBF9F5] text-[#1D2820] hover:border-[#205236]/50'
                                      }`}
                                    >
                                      <span>{opt.nama_opsi}</span>
                                      {opt.harga_tambahan > 0 && (
                                        <span className="text-[11px] font-semibold text-[#205236] tabular-price">
                                          +{formatRupiah(opt.harga_tambahan)}
                                        </span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                          {errors[`addon-${line.rowKey}`] && (
                            <p role="alert" className="text-xs font-medium text-[#B42318]">
                              {errors[`addon-${line.rowKey}`]}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E2D8] pt-3 text-xs">
                        {line.prod && (
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <ProductPhoto
                              src={line.prod.fotoUrl}
                              alt={line.prod.nama}
                              className="h-10 w-14 shrink-0 rounded-lg border border-[#DFDBD0]"
                            />
                            <div className="min-w-0">
                              <span className="inline-block rounded-full bg-[#EBF3EA] px-2 py-0.5 text-[11px] font-semibold text-[#205236]">
                                {line.prod.jenis}
                              </span>
                              <p className="mt-0.5 truncate text-xs text-[#525E54]">
                                {line.prod.ringkasanIsi}
                              </p>
                            </div>
                          </div>
                        )}
                        <div className="ml-auto text-right">
                          <span className="block text-[#525E54] tabular-price">
                            {formatRupiah(line.unitPrice)} × {line.qty} porsi
                          </span>
                          <span className="text-sm font-bold text-[#1D2820] tabular-price">
                            {formatRupiah(line.subtotal)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Section 3: Jadwal & Catatan */}
            <section className="card-editorial rounded-2xl p-5 sm:p-6">
              <h2 className="font-brand text-lg font-semibold text-[#1D2820]">
                3. Tanggal, Waktu Acara (WIB) &amp; Catatan
              </h2>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <DatePicker
                  id="order-tanggal"
                  label="Tanggal Acara"
                  required
                  min={kanal === 'Datang Langsung' ? todayWib : tomorrowWib}
                  value={tanggalAcara}
                  onChange={(e) => setTanggalAcara(e.target.value)}
                  helper={
                    kanal === 'Datang Langsung'
                      ? 'Boleh hari ini selama waktu acara belum lewat'
                      : 'Pesanan online minimal H+1 (mulai besok)'
                  }
                  error={errors.tanggalAcara}
                />

                <TimePicker
                  id="order-waktu"
                  label="Waktu Pengambilan / Acara (WIB)"
                  required
                  value={waktuAcara}
                  onChange={(e) => setWaktuAcara(e.target.value)}
                  helper="Seluruh waktu dalam zona WIB"
                  error={errors.waktuAcara}
                />
              </div>

              <div className="mt-4">
                <Textarea
                  id="order-catatan"
                  label="Catatan atau Preferensi (Opsional)"
                  rows={3}
                  maxLength={500}
                  value={catatan}
                  onChange={(e) => setCatatan(e.target.value)}
                  placeholder="Contoh: sambal dipisah, tidak memakai kacang, atau catatan pengambilan."
                  helper={`${catatan.length}/500 karakter`}
                  error={errors.catatan}
                />
              </div>
            </section>
          </div>

          {/* Right Summary Column (desktop) / Bottom (mobile) */}
          <div className="lg:col-span-4">
            <aside className="card-editorial sticky top-24 rounded-2xl p-5 sm:p-6">
              <h2 className="font-brand text-lg font-semibold text-[#1D2820]">
                Ringkasan Estimasi Harga
              </h2>
              <p className="mt-0.5 text-xs text-[#525E54]">
                Kanal: <strong className="font-semibold text-[#1D2820]">{kanal}</strong>
              </p>

              <div className="mt-4 divide-y divide-[#EFECE4] border-t border-b border-[#EFECE4]">
                {parsedLines.map((l) => (
                  <div
                    key={l.rowKey}
                    className="flex items-start justify-between gap-2 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1D2820]">
                        {l.prod?.nama ?? '-'}
                      </p>
                      {l.selectedAddons.length > 0 && (
                        <p className="mt-0.5 text-[11.5px] leading-snug text-[#525E54]">
                          {l.selectedAddons
                            .map((a) =>
                              a.harga_tambahan > 0
                                ? `${a.nama_opsi} (+${formatRupiah(a.harga_tambahan)})`
                                : a.nama_opsi
                            )
                            .join(', ')}
                        </p>
                      )}
                      <p className="mt-0.5 text-xs text-[#525E54] tabular-price">
                        {l.qty} porsi × {formatRupiah(l.unitPrice)}
                      </p>
                    </div>
                    <span className="font-semibold text-[#1D2820] whitespace-nowrap tabular-price">
                      {formatRupiah(l.subtotal)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-4 space-y-2.5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#1D2820]">
                    Total Estimasi
                  </span>
                  <span className="text-xl font-bold text-[#205236] tabular-price">
                    {formatRupiah(totalHarga)}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-[#EBF3EA] px-3.5 py-2.5">
                  <span className="text-xs font-semibold text-[#205236] tabular-nums">
                    DP Minimum ({effectiveDpPercent}%)
                  </span>
                  <span className="text-sm font-bold text-[#205236] tabular-price">
                    {formatRupiah(dpMinimum)}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#525E54]">
                  Setelah pesanan dibuat, Anda akan mendapatkan kode pesanan,
                  nota digital, dan instruksi pembayaran DP.
                </p>
              </div>

              <Button
                type="submit"
                variant="primary"
                loading={isSubmitting}
                disabled={!isSelectedBranchOpen || isSubmitting}
                className="mt-5 w-full"
              >
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                Buat Pesanan
              </Button>
            </aside>
          </div>

          {/* Mobile Sticky Summary & Submit Bar */}
          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#DFDBD0] bg-[#FBF9F5]/95 px-4 py-3 backdrop-blur-md lg:hidden">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-[#525E54] tabular-nums">
                  Total Estimasi ({parsedLines.reduce((s, l) => s + l.qty, 0)} porsi)
                </p>
                <p className="truncate text-base font-bold text-[#205236] tabular-price">
                  {formatRupiah(totalHarga)}{' '}
                  <span className="text-xs font-semibold text-[#525E54] tabular-price">
                    • DP {formatRupiah(dpMinimum)}
                  </span>
                </p>
              </div>
              <Button
                type="submit"
                variant="primary"
                loading={isSubmitting}
                disabled={!isSelectedBranchOpen || isSubmitting}
                className="shrink-0"
              >
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                Buat Pesanan
              </Button>
            </div>
          </div>
        </form>
      </div>
    </CustomerLayout>
  );
};
