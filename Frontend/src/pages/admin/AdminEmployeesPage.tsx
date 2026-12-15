import React, { useMemo, useState } from 'react';
import { Banknote, CheckCircle2, Edit3, Plus, UserCheck, Users } from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import { EmptyState, Modal } from '../../components/ui/Feedback';
import { Button, DatePicker, Input, Select } from '../../components/ui/FormControls';
import { useApp } from '../../context/AppContext';
import {
  JABATAN_GAJI_STANDAR,
  type Employee,
  type JabatanPegawai,
} from '../../types/domain';
import { formatRupiah, formatTanggalIndonesia, getTodayWibDate } from '../../utils/format';

const JABATAN_LIST: Array<Exclude<JabatanPegawai, 'Owner'>> = [
  'Admin',
  'Koki',
  'Quality Control',
  'Kurir',
];

export const AdminEmployeesPage: React.FC = () => {
  const {
    currentUser,
    branches,
    employees,
    payrolls,
    saveEmployee,
    createPayroll,
    markPayrollPaid,
  } = useApp();

  const isOwner = currentUser?.role === 'Owner';
  const [tab, setTab] = useState<'pegawai' | 'penggajian'>('pegawai');
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [periodeFilter, setPeriodeFilter] = useState<string>(() => getTodayWibDate().slice(0, 7));

  // Employee modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [kodePegawai, setKodePegawai] = useState('');
  const [namaLengkap, setNamaLengkap] = useState('');
  const [email, setEmail] = useState('');
  const [noKontak, setNoKontak] = useState('');
  const [jabatan, setJabatan] = useState<JabatanPegawai>('Koki');
  const [idCabang, setIdCabang] = useState<number>(() => branches[0]?.id ?? 1);
  const [gajiPokokStr, setGajiPokokStr] = useState(String(JABATAN_GAJI_STANDAR.Koki));
  const [tanggalMasuk, setTanggalMasuk] = useState(() => getTodayWibDate());
  const [noRekening, setNoRekening] = useState('');
  const [aktif, setAktif] = useState(true);
  const [empError, setEmpError] = useState('');
  const [isSavingEmp, setIsSavingEmp] = useState(false);

  // Payroll modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payEmpId, setPayEmpId] = useState<number>(0);
  const [payPeriode, setPayPeriode] = useState(() => getTodayWibDate().slice(0, 7));
  const [payPokokStr, setPayPokokStr] = useState('0');
  const [payTunjanganStr, setPayTunjanganStr] = useState('0');
  const [payPotonganStr, setPayPotonganStr] = useState('0');
  const [payMetode, setPayMetode] = useState<'TRANSFER' | 'TUNAI'>('TRANSFER');
  const [payCatatan, setPayCatatan] = useState('');
  const [payError, setPayError] = useState('');
  const [isSavingPay, setIsSavingPay] = useState(false);

  const filteredEmployees = useMemo(() => {
    if (!isOwner || branchFilter === 'ALL') return employees;
    return employees.filter((e) => e.id_cabang === Number(branchFilter));
  }, [branchFilter, employees, isOwner]);

  const filteredPayrolls = useMemo(() => {
    return payrolls.filter((p) => {
      if (isOwner && branchFilter !== 'ALL' && p.id_cabang !== Number(branchFilter)) {
        return false;
      }
      if (periodeFilter && p.periode !== periodeFilter) {
        return false;
      }
      return true;
    });
  }, [branchFilter, isOwner, payrolls, periodeFilter]);

  const activeNonOwnerEmployees = useMemo(
    () => employees.filter((e) => e.aktif && e.role !== 'Owner'),
    [employees]
  );

  const openAddEmployee = () => {
    setEditingEmp(null);
    setKodePegawai(`PEG-${String(employees.length + 1).padStart(3, '0')}`);
    setNamaLengkap('');
    setEmail('');
    setNoKontak('');
    setJabatan('Koki');
    setIdCabang(branches[0]?.id ?? 1);
    setGajiPokokStr(String(JABATAN_GAJI_STANDAR.Koki));
    setTanggalMasuk(getTodayWibDate());
    setNoRekening('');
    setAktif(true);
    setEmpError('');
    setEmpModalOpen(true);
  };

  const openEditEmployee = (emp: Employee) => {
    setEditingEmp(emp);
    setKodePegawai(emp.kode_pegawai);
    setNamaLengkap(emp.nama_lengkap);
    setEmail(emp.email);
    setNoKontak(emp.no_kontak ?? '');
    setJabatan(emp.jabatan);
    setIdCabang(emp.id_cabang ?? (branches[0]?.id ?? 1));
    setGajiPokokStr(String(emp.gaji_pokok));
    setTanggalMasuk(emp.tanggal_masuk);
    setNoRekening(emp.no_rekening ?? '');
    setAktif(emp.aktif);
    setEmpError('');
    setEmpModalOpen(true);
  };

  const handleJabatanChange = (nextJabatan: JabatanPegawai) => {
    setJabatan(nextJabatan);
    if (!editingEmp) {
      setGajiPokokStr(String(JABATAN_GAJI_STANDAR[nextJabatan] ?? 0));
    }
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmpError('');
    const gaji = Number(gajiPokokStr);
    if (!Number.isFinite(gaji) || gaji < 0) {
      setEmpError('Gaji pokok tidak valid.');
      return;
    }
    setIsSavingEmp(true);
    try {
      const res = await saveEmployee({
        id: editingEmp?.id_pengguna,
        kodePegawai,
        namaLengkap,
        email,
        noKontak,
        jabatan,
        idCabang: editingEmp?.role === 'Owner' ? null : idCabang,
        gajiPokok: gaji,
        tanggalMasuk,
        noRekening,
        aktif,
      });
      if (!res.ok) {
        setEmpError(res.error || 'Gagal menyimpan pegawai.');
        return;
      }
      setEmpModalOpen(false);
    } finally {
      setIsSavingEmp(false);
    }
  };

  const openCreatePayroll = () => {
    const firstEmp = activeNonOwnerEmployees[0];
    setPayEmpId(firstEmp?.id_pengguna ?? 0);
    setPayPeriode(periodeFilter || getTodayWibDate().slice(0, 7));
    setPayPokokStr(String(firstEmp?.gaji_pokok ?? 0));
    setPayTunjanganStr('0');
    setPayPotonganStr('0');
    setPayMetode('TRANSFER');
    setPayCatatan('');
    setPayError('');
    setPayModalOpen(true);
  };

  const handleSelectPayEmployee = (empId: number) => {
    setPayEmpId(empId);
    const emp = employees.find((e) => e.id_pengguna === empId);
    if (emp) setPayPokokStr(String(emp.gaji_pokok));
  };

  const handleCreatePayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayError('');
    if (!payEmpId) {
      setPayError('Pilih pegawai terlebih dahulu.');
      return;
    }
    const pokok = Number(payPokokStr);
    const tunj = Number(payTunjanganStr);
    const pot = Number(payPotonganStr);
    if ([pokok, tunj, pot].some((n) => !Number.isFinite(n) || n < 0)) {
      setPayError('Nominal gaji, tunjangan, dan potongan harus >= 0.');
      return;
    }
    setIsSavingPay(true);
    try {
      const res = await createPayroll({
        idPegawai: payEmpId,
        periode: payPeriode,
        gajiPokok: pokok,
        tunjangan: tunj,
        potongan: pot,
        metodeBayar: payMetode,
        catatan: payCatatan,
      });
      if (!res.ok) {
        setPayError(res.error || 'Gagal membuat slip gaji.');
        return;
      }
      setPayModalOpen(false);
    } finally {
      setIsSavingPay(false);
    }
  };

  const estimatedSlipTotal = Math.max(
    0,
    (Number(payPokokStr) || 0) + (Number(payTunjanganStr) || 0) - (Number(payPotonganStr) || 0)
  );

  return (
    <AdminLayout
      title="Data Pegawai &amp; Penggajian"
      subtitle={
        isOwner
          ? 'Kelola pegawai per cabang (Admin, Koki, Quality Control, Kurir) dan penggajian bulanan.'
          : 'Daftar pegawai dan status gaji untuk cabang Anda.'
      }
      actions={
        isOwner ? (
          <div className="flex flex-wrap gap-2">
            {tab === 'pegawai' ? (
              <Button variant="primary" size="sm" onClick={openAddEmployee}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Tambah Pegawai
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={openCreatePayroll}>
                <Banknote className="h-4 w-4" aria-hidden="true" />
                Buat Slip Gaji
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {/* Tabs & Filters */}
        <section className="card-editorial rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTab('pegawai')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] rounded-full px-4 text-xs font-semibold cursor-pointer ${
                tab === 'pegawai'
                  ? 'bg-[#205236] text-white'
                  : 'border border-[#DCE5DA] bg-white text-[#1D2820]'
              }`}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Data Pegawai ({filteredEmployees.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('penggajian')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] rounded-full px-4 text-xs font-semibold cursor-pointer ${
                tab === 'penggajian'
                  ? 'bg-[#205236] text-white'
                  : 'border border-[#DCE5DA] bg-white text-[#1D2820]'
              }`}
            >
              <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
              Status Penggajian ({filteredPayrolls.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tab === 'penggajian' && (
              <input
                type="month"
                aria-label="Filter periode gaji"
                value={periodeFilter}
                onChange={(e) => setPeriodeFilter(e.target.value)}
                className="min-h-[38px] rounded-[10px] border border-[#CFC9BC] bg-[#FBF9F5] px-3 text-xs font-semibold text-[#1D2820] focus:border-[#205236] focus:bg-white focus:outline-none"
              />
            )}
            {isOwner && branches.length > 0 && (
              <select
                aria-label="Filter cabang pegawai"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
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
        </section>

        {/* Tab 1: Data Pegawai */}
        {tab === 'pegawai' && (
          filteredEmployees.length === 0 ? (
            <EmptyState
              title="Belum ada data pegawai"
              description="Tambahkan pegawai untuk mencatat jabatan, cabang penempatan, dan standar gaji pokok."
            />
          ) : (
            <section className="overflow-hidden rounded-2xl border border-[#DCE5DA] bg-white">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-sm">
                  <thead className="bg-[#EEF5EC] text-xs font-semibold text-[#243128]">
                    <tr>
                      <th className="px-4 py-3 text-left">Kode</th>
                      <th className="px-4 py-3 text-left">Nama &amp; Email</th>
                      <th className="px-4 py-3 text-left">Jabatan</th>
                      <th className="px-4 py-3 text-left">Cabang</th>
                      <th className="px-4 py-3 text-right">Gaji Pokok</th>
                      <th className="px-4 py-3 text-left">Status</th>
                      {isOwner && <th className="px-4 py-3 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2EC]">
                    {filteredEmployees.map((emp) => (
                      <tr key={emp.id_pengguna} className="hover:bg-[#F8FAF7]">
                        <td className="px-4 py-3 font-semibold text-[#205236] code-reference">
                          {emp.kode_pegawai}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#1D2820]">{emp.nama_lengkap}</p>
                          <p className="text-xs text-[#525E54]">{emp.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#EBF3EA] px-2.5 py-0.5 text-xs font-semibold text-[#205236]">
                            <UserCheck className="h-3 w-3" aria-hidden="true" />
                            {emp.jabatan}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-[#525E54]">
                          {emp.nama_cabang ?? 'Semua Cabang (Owner)'}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-[#1D2820] tabular-price">
                          {formatRupiah(emp.gaji_pokok)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              emp.aktif
                                ? 'bg-[#E6F4EA] text-[#137333]'
                                : 'bg-[#F4F2EC] text-[#525E54]'
                            }`}
                          >
                            {emp.aktif ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        {isOwner && (
                          <td className="px-4 py-3 text-right">
                            <Button variant="outline" size="sm" onClick={() => openEditEmployee(emp)}>
                              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                              Ubah
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )
        )}

        {/* Tab 2: Status Penggajian */}
        {tab === 'penggajian' && (
          filteredPayrolls.length === 0 ? (
            <EmptyState
              title="Belum ada data slip gaji pada periode ini"
              description={
                isOwner
                  ? 'Klik "Buat Slip Gaji" untuk menerbitkan slip gaji bulanan pegawai.'
                  : 'Slip gaji untuk cabang Anda belum diterbitkan oleh Owner pada periode ini.'
              }
            />
          ) : (
            <section className="overflow-hidden rounded-2xl border border-[#DCE5DA] bg-white">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-sm">
                  <thead className="bg-[#EEF5EC] text-xs font-semibold text-[#243128]">
                    <tr>
                      <th className="px-4 py-3 text-left">Nomor Slip</th>
                      <th className="px-4 py-3 text-left">Pegawai</th>
                      <th className="px-4 py-3 text-left">Cabang</th>
                      <th className="px-4 py-3 text-left">Periode</th>
                      <th className="px-4 py-3 text-right">Total Gaji</th>
                      <th className="px-4 py-3 text-left">Status</th>
                      {isOwner && <th className="px-4 py-3 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2EC]">
                    {filteredPayrolls.map((p) => (
                      <tr key={p.id_penggajian} className="hover:bg-[#F8FAF7]">
                        <td className="px-4 py-3 font-semibold text-[#205236] code-reference">
                          {p.nomor_slip}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#1D2820]">{p.nama_pegawai}</p>
                          <p className="text-xs text-[#525E54]">
                            {p.kode_pegawai} • {p.jabatan}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#525E54]">{p.nama_cabang}</td>
                        <td className="px-4 py-3 text-xs font-medium text-[#1D2820] tabular-nums">
                          {p.periode}
                        </td>
                        <td className="px-4 py-3 text-right tabular-price">
                          <p className="font-bold text-[#1D2820]">{formatRupiah(p.total_gaji)}</p>
                          <p className="text-[11px] text-[#525E54]">{p.metode_bayar}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              p.status === 'DIBAYAR'
                                ? 'bg-[#E6F4EA] text-[#137333]'
                                : 'bg-[#FEF7E0] text-[#855800]'
                            }`}
                          >
                            {p.status === 'DIBAYAR' && (
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            )}
                            {p.status === 'DIBAYAR' ? 'Dibayar' : 'Belum Dibayar'}
                          </span>
                          {p.dibayar_pada && (
                            <p className="mt-0.5 text-[10px] text-[#525E54]">
                              {formatTanggalIndonesia(p.dibayar_pada.slice(0, 10))}
                            </p>
                          )}
                        </td>
                        {isOwner && (
                          <td className="px-4 py-3 text-right">
                            {p.status === 'BELUM_DIBAYAR' && (
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() => void markPayrollPaid(p.id_penggajian, p.metode_bayar)}
                              >
                                Tandai Dibayar
                              </Button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )
        )}
      </div>

      {/* Modal Tambah / Edit Pegawai */}
      <Modal
        open={empModalOpen}
        onClose={() => setEmpModalOpen(false)}
        title={editingEmp ? 'Ubah Data Pegawai' : 'Tambah Pegawai Baru'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveEmployee} className="space-y-4">
          {empError && (
            <div
              role="alert"
              className="rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-3 text-xs font-medium text-[#B42318]"
            >
              {empError}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              id="emp-kode"
              label="Kode Pegawai"
              value={kodePegawai}
              disabled={Boolean(editingEmp)}
              onChange={(e) => setKodePegawai(e.target.value)}
              required
            />
            <div className="sm:col-span-2">
              <Input
                id="emp-nama"
                label="Nama Lengkap"
                value={namaLengkap}
                onChange={(e) => setNamaLengkap(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              id="emp-email"
              label="Email Akun"
              type="email"
              value={email}
              disabled={Boolean(editingEmp)}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Input
              id="emp-kontak"
              label="No. HP (Opsional)"
              placeholder="08... atau +62..."
              value={noKontak}
              onChange={(e) => setNoKontak(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              id="emp-jabatan"
              label="Jabatan"
              value={jabatan}
              disabled={editingEmp?.role === 'Owner'}
              onChange={(e) => handleJabatanChange(e.target.value as JabatanPegawai)}
            >
              {editingEmp?.role === 'Owner' ? (
                <option value="Owner">Owner</option>
              ) : (
                JABATAN_LIST.map((j) => (
                  <option key={j} value={j}>
                    {j}
                  </option>
                ))
              )}
            </Select>
            {editingEmp?.role !== 'Owner' && (
              <Select
                id="emp-cabang"
                label="Cabang Penempatan"
                value={String(idCabang)}
                onChange={(e) => setIdCabang(Number(e.target.value))}
              >
                {branches.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.nama}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              id="emp-gaji"
              label="Gaji Pokok (Rp)"
              type="number"
              min="0"
              step="50000"
              value={gajiPokokStr}
              onChange={(e) => setGajiPokokStr(e.target.value)}
              required
            />
            <DatePicker
              id="emp-tgl-masuk"
              label="Tanggal Masuk"
              value={tanggalMasuk}
              onChange={(e) => setTanggalMasuk(e.target.value)}
              required
            />
          </div>
          <Input
            id="emp-rek"
            label="No. Rekening (Opsional)"
            value={noRekening}
            onChange={(e) => setNoRekening(e.target.value)}
          />
          {editingEmp && (
            <label className="inline-flex items-center gap-2 text-sm font-medium text-[#1D2820] cursor-pointer">
              <input
                type="checkbox"
                checked={aktif}
                onChange={(e) => setAktif(e.target.checked)}
                className="h-4 w-4 accent-[#205236]"
              />
              <span>Pegawai aktif</span>
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setEmpModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={isSavingEmp}>
              Simpan Pegawai
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Buat Slip Gaji */}
      <Modal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title="Buat Slip Gaji Bulanan"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleCreatePayroll} className="space-y-4">
          {payError && (
            <div
              role="alert"
              className="rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-3 text-xs font-medium text-[#B42318]"
            >
              {payError}
            </div>
          )}
          <Select
            id="pay-pegawai"
            label="Pilih Pegawai"
            value={String(payEmpId)}
            onChange={(e) => handleSelectPayEmployee(Number(e.target.value))}
          >
            {activeNonOwnerEmployees.map((emp) => (
              <option key={emp.id_pengguna} value={String(emp.id_pengguna)}>
                {emp.kode_pegawai} — {emp.nama_lengkap} ({emp.jabatan} • {emp.nama_cabang})
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pay-periode" className="mb-1.5 block text-sm font-semibold text-[#1D2820]">
                Periode Gaji
              </label>
              <input
                id="pay-periode"
                type="month"
                value={payPeriode}
                onChange={(e) => setPayPeriode(e.target.value)}
                required
                className="min-h-[44px] w-full rounded-[10px] border border-[#CFC9BC] bg-[#FBF9F5] px-3 text-sm text-[#1D2820] focus:border-[#205236] focus:bg-white focus:outline-none"
              />
            </div>
            <Select
              id="pay-metode"
              label="Metode Pembayaran"
              value={payMetode}
              onChange={(e) => setPayMetode(e.target.value as 'TRANSFER' | 'TUNAI')}
            >
              <option value="TRANSFER">Transfer Bank</option>
              <option value="TUNAI">Tunai</option>
            </Select>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              id="pay-pokok"
              label="Gaji Pokok (Rp)"
              type="number"
              min="0"
              value={payPokokStr}
              onChange={(e) => setPayPokokStr(e.target.value)}
              required
            />
            <Input
              id="pay-tunjangan"
              label="Tunjangan (Rp)"
              type="number"
              min="0"
              value={payTunjanganStr}
              onChange={(e) => setPayTunjanganStr(e.target.value)}
            />
            <Input
              id="pay-potongan"
              label="Potongan (Rp)"
              type="number"
              min="0"
              value={payPotonganStr}
              onChange={(e) => setPayPotonganStr(e.target.value)}
            />
          </div>
          <Input
            id="pay-catatan"
            label="Catatan (Opsional)"
            value={payCatatan}
            onChange={(e) => setPayCatatan(e.target.value)}
          />
          <div className="flex items-center justify-between rounded-xl bg-[#EEF5EC] px-4 py-3 text-sm">
            <span className="font-medium text-[#243128]">Total Gaji Diterima</span>
            <span className="font-bold text-[#205236] tabular-price">
              {formatRupiah(estimatedSlipTotal)}
            </span>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setPayModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={isSavingPay}>
              Terbitkan Slip Gaji
            </Button>
          </div>
        </form>
      </Modal>
    </AdminLayout>
  );
};
