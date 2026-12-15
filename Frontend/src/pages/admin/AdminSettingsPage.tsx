import React, { useMemo, useState } from 'react';
import { AlertCircle, Percent, Save } from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import { StoreStatusBanner } from '../../components/ui/Badges';
import { Button, Input } from '../../components/ui/FormControls';
import { useApp } from '../../context/AppContext';
import type { DaySchedule, OperationalMode } from '../../types/domain';
import { computeEffectiveStoreStatus } from '../../utils/format';

export const AdminSettingsPage: React.FC = () => {
  const {
    currentUser,
    branches,
    persenDp,
    operationalSettings,
    operationalSettingsByBranch,
    saveOperationalSettings,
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

  const activeSettings = operationalSettingsByBranch[activeBranchId] ?? operationalSettings;

  const [mode, setMode] = useState<OperationalMode>(activeSettings.mode);
  const [persenDpStr, setPersenDpStr] = useState<string>(() =>
    String(activeSettings.persenDp ?? persenDp)
  );
  const [jadwal, setJadwal] = useState<DaySchedule[]>(() =>
    activeSettings.jadwal.map((j) => ({ ...j }))
  );
  const [errorMsg, setErrorMsg] = useState('');

  const handleBranchChange = (nextBranchId: number) => {
    setSelectedBranchId(nextBranchId);
    const nextCfg = operationalSettingsByBranch[nextBranchId] ?? operationalSettings;
    setMode(nextCfg.mode);
    setPersenDpStr(String(nextCfg.persenDp ?? persenDp));
    setJadwal(nextCfg.jadwal.map((j) => ({ ...j })));
    setErrorMsg('');
  };

  const previewStatus = useMemo(
    () => computeEffectiveStoreStatus({ mode, jadwal }),
    [mode, jadwal]
  );

  const handleDayChange = (
    idx: number,
    patch: Partial<DaySchedule>
  ) => {
    setJadwal((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const parsedPersenDp = Number(persenDpStr);
    if (!Number.isInteger(parsedPersenDp) || parsedPersenDp < 1 || parsedPersenDp > 100) {
      setErrorMsg('Persentase DP minimum harus berupa bilangan bulat antara 1% hingga 100%.');
      return;
    }

    const res = await saveOperationalSettings(
      {
        mode,
        persenDp: parsedPersenDp,
        jadwal,
      },
      activeBranchId
    );
    if (!res.ok) {
      setErrorMsg(res.error || 'Gagal menyimpan pengaturan.');
    }
  };

  return (
    <AdminLayout
      title="Pengaturan Operasional"
      subtitle="Atur mode pemesanan, persentase DP minimum pesanan baru, dan jadwal operasional."
      actions={
        isOwner && branches.length > 0 ? (
          <select
            aria-label="Pilih cabang pengaturan operasional"
            value={activeBranchId}
            onChange={(e) => handleBranchChange(Number(e.target.value))}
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
      {/* Live Effective Status Preview */}
      <section className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wide text-[#55645A]">
          Status Toko Saat Ini
        </p>
        <StoreStatusBanner status={previewStatus} />
      </section>

      <form onSubmit={handleSave} className="space-y-6">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-4 text-sm text-[#B42318]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Mode Operational */}
        <section className="rounded-2xl border border-[#DCE5DA] bg-white p-5 sm:p-6">
          <h2 className="text-base font-bold text-[#243128]">
            Mode Pemesanan
          </h2>
          <p className="mt-0.5 text-xs text-[#55645A]">
            Mode manual (Dibuka Manual / Ditutup Manual) mengesampingkan jadwal
            harian.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {(
              [
                {
                  val: 'Otomatis',
                  desc: 'Mengikuti jam buka & tutup Senin–Minggu.',
                },
                {
                  val: 'Dibuka Manual',
                  desc: 'Pemesanan dibuka terus hingga mode diubah.',
                },
                {
                  val: 'Ditutup Manual',
                  desc: 'Pemesanan ditutup sementara (mengesampingkan jadwal).',
                },
              ] as { val: OperationalMode; desc: string }[]
            ).map((opt) => {
              const selected = mode === opt.val;
              return (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setMode(opt.val)}
                  className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#205236] bg-[#EBF3EA]'
                      : 'border-[#DFDBD0] bg-white hover:bg-[#FBF9F5]'
                  }`}
                >
                  <p className="text-sm font-bold text-[#1D2820]">{opt.val}</p>
                  <p className="mt-1 text-xs text-[#525E54]">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Persentase DP Minimum (persen_dp pada dbo.pengaturan_pemesanan) */}
        <section className="card-editorial rounded-2xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="inline-flex items-center gap-1.5 text-base font-bold text-[#1D2820]">
              <Percent className="h-4 w-4 text-[#205236]" aria-hidden="true" />
              Ketentuan DP Minimum Pesanan Baru
            </h2>
            <p className="mt-0.5 text-xs text-[#525E54]">
              Berlaku untuk perhitungan nominal DP pada pesanan baru. Pesanan yang sudah dibuat tetap memakai snapshot nominal DP pada nota masing-masing.
            </p>
          </div>

          <div className="max-w-xs">
            <Input
              id="ops-persen-dp"
              label="Persentase DP Minimum (%)"
              type="number"
              min={1}
              max={100}
              step={1}
              required
              value={persenDpStr}
              onChange={(e) => setPersenDpStr(e.target.value)}
              className="tabular-nums"
              helper="Rentang valid 1% – 100% (standar katering: 50%)."
            />
          </div>
        </section>

        {/* Weekly Schedule Table */}
        <section className="rounded-2xl border border-[#DCE5DA] bg-white p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#243128]">
                Jadwal Mingguan (Waktu WIB)
              </h2>
              <p className="text-xs text-[#55645A]">
                Jam buka harus sebelum jam tutup pada hari yang sama. Jika
                semua hari libur/kosong, pemesanan otomatis tutup.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#DCE5DA]">
            <table className="w-full min-w-[540px] text-sm">
              <thead className="bg-[#EEF5EC] text-xs font-semibold text-[#243128]">
                <tr>
                  <th className="px-4 py-3 text-left">Hari</th>
                  <th className="px-4 py-3 text-left">Status Hari</th>
                  <th className="px-4 py-3 text-left">Jam Buka (WIB)</th>
                  <th className="px-4 py-3 text-left">Jam Tutup (WIB)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2EC]">
                {jadwal.map((day, idx) => (
                  <tr key={day.hari}>
                    <td className="px-4 py-3 font-semibold text-[#243128]">
                      {day.hari}
                    </td>
                    <td className="px-4 py-3">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={day.aktif}
                          onChange={(e) =>
                            handleDayChange(idx, { aktif: e.target.checked })
                          }
                          className="h-4 w-4 accent-[#245C3D]"
                        />
                        <span
                          className={
                            day.aktif ? 'text-[#245C3D]' : 'text-[#55645A]'
                          }
                        >
                          {day.aktif ? 'Hari Aktif' : 'Libur'}
                        </span>
                      </label>
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="time"
                        aria-label={`Jam buka ${day.hari}`}
                        disabled={!day.aktif}
                        value={day.jamBuka}
                        onChange={(e) =>
                          handleDayChange(idx, { jamBuka: e.target.value })
                        }
                        className="h-10 rounded-lg border border-[#CBD6C8] bg-white px-3 text-sm disabled:bg-[#F5F7F4] disabled:text-[#55645A]"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="time"
                        aria-label={`Jam tutup ${day.hari}`}
                        disabled={!day.aktif}
                        value={day.jamTutup}
                        onChange={(e) =>
                          handleDayChange(idx, { jamTutup: e.target.value })
                        }
                        className="h-10 rounded-lg border border-[#CBD6C8] bg-white px-3 text-sm disabled:bg-[#F5F7F4] disabled:text-[#55645A]"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="primary">
              <Save className="h-4 w-4" aria-hidden="true" />
              Simpan Pengaturan
            </Button>
          </div>
        </section>
      </form>
    </AdminLayout>
  );
};
