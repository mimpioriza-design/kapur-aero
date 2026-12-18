import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { Classroom, School, StudentRecord, UserProfile } from '../types';
import { normalizeWhatsAppPhone } from '../utils/academicLogic';
import {
  buildSchoolMasterStudentRoster,
  downloadStudentDatabaseExcel,
  downloadStudentTemplateExcel,
  parseStudentExcelFile,
  parseStudentImportRows,
  syncStudentsFromSchoolMaster,
} from '../utils/studentExcelAndLeger';

interface StudentDatabaseManagerProps {
  school: School;
  classroom: Classroom;
  user?: UserProfile;
  schoolClassrooms?: Classroom[];
  onUpdateClassroom: (updated: Classroom) => void;
  onNotify: (msg: string) => void;
}

interface StudentFormState {
  id?: string;
  name: string;
  nisn: string;
  indukNumber: string;
  gender: 'L' | 'P';
  birthPlace: string;
  birthDate: string;
  address: string;
  fatherName: string;
  motherName: string;
  parentPhone: string;
  rombel: string;
}

const createEmptyForm = (defaultRombel: string): StudentFormState => ({
  name: '',
  nisn: '',
  indukNumber: '',
  gender: 'L',
  birthPlace: '',
  birthDate: '',
  address: '',
  fatherName: '',
  motherName: '',
  parentPhone: '',
  rombel: defaultRombel,
});

export const StudentDatabaseManager: React.FC<StudentDatabaseManagerProps> = ({
  school,
  classroom,
  user,
  schoolClassrooms = [],
  onUpdateClassroom,
  onNotify,
}) => {
  const isGuruMapel =
    user?.teacherType === 'guru_mapel' || classroom.teacherType === 'guru_mapel';
  const [searchQuery, setSearchQuery] = useState('');
  const [rombelFilter, setRombelFilter] = useState<string>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [syncRombelChoice, setSyncRombelChoice] = useState<string>('ALL');
  const [showManualFallback, setShowManualFallback] = useState<boolean>(false);
  const [formState, setFormState] = useState<StudentFormState>(() =>
    createEmptyForm(classroom.activeRombel)
  );
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const masterRoster = useMemo(
    () => buildSchoolMasterStudentRoster(schoolClassrooms, classroom.id),
    [schoolClassrooms, classroom.id]
  );

  const handleSyncFromMaster = () => {
    if (masterRoster.students.length === 0) {
      const msg =
        'Belum ada data siswa dari Wali Kelas di sekolah ini. Minta Wali Kelas mengisi atau mengimpor Excel Database Siswa terlebih dahulu.';
      setImportFeedback({ type: 'error', text: msg });
      onNotify(msg);
      return;
    }

    const selected = syncRombelChoice === 'ALL' ? ['ALL'] : [syncRombelChoice];
    const result = syncStudentsFromSchoolMaster(classroom, schoolClassrooms, selected);
    onUpdateClassroom(result.updatedClassroom);

    const rombelText =
      syncRombelChoice === 'ALL'
        ? `seluruh rombel (${result.syncedRombels.join(', ') || 'sekolah'})`
        : `rombel ${syncRombelChoice}`;
    const summaryMsg = `Sinkronisasi Master Wali Kelas selesai (${rombelText}): ${result.addedCount} siswa baru ditarik, ${result.updatedCount} biodata siswa diperbarui tanpa mengubah nilai mapel Anda.`;
    setImportFeedback({ type: 'success', text: summaryMsg });
    onNotify(summaryMsg);
  };

  const rombelOptions = useMemo(() => {
    const set = new Set<string>(classroom.rombelList);
    classroom.students.forEach((s) => {
      if (s.rombel) set.add(s.rombel);
    });
    return Array.from(set);
  }, [classroom.rombelList, classroom.students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classroom.students.filter((stu) => {
      if (rombelFilter !== 'ALL' && stu.rombel !== rombelFilter) return false;
      if (!q) return true;
      return (
        stu.name.toLowerCase().includes(q) ||
        stu.nisn.toLowerCase().includes(q) ||
        (stu.birthPlace || '').toLowerCase().includes(q) ||
        (stu.address || '').toLowerCase().includes(q) ||
        (stu.fatherName || '').toLowerCase().includes(q) ||
        (stu.motherName || '').toLowerCase().includes(q) ||
        (stu.parentPhone || '').toLowerCase().includes(q)
      );
    });
  }, [classroom.students, rombelFilter, searchQuery]);

  const allVisibleSelected =
    filteredStudents.length > 0 && filteredStudents.every((s) => selectedIds.includes(s.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(filteredStudents.map((s) => s.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredStudents.map((s) => s.id)])));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const openAddModal = () => {
    setFormState(createEmptyForm(classroom.activeRombel));
    setModalOpen(true);
  };

  const openEditModal = (stu: StudentRecord) => {
    setFormState({
      id: stu.id,
      name: stu.name,
      nisn: stu.nisn,
      indukNumber: stu.indukNumber || '',
      gender: stu.gender || 'L',
      birthPlace: stu.birthPlace || '',
      birthDate: stu.birthDate || '',
      address: stu.address || '',
      fatherName: stu.fatherName || '',
      motherName: stu.motherName || '',
      parentPhone: stu.parentPhone || '',
      rombel: stu.rombel || classroom.activeRombel,
    });
    setModalOpen(true);
  };

  const handleSaveStudent = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formState.name.trim();
    if (cleanName.length < 2) return;

    const cleanNisn =
      formState.nisn.trim() || String(Math.floor(1000000000 + Math.random() * 899999999));
    const cleanPhone = formState.parentPhone.trim()
      ? normalizeWhatsAppPhone(formState.parentPhone.trim())
      : '';
    const parentName = formState.fatherName.trim()
      ? `Bapak ${formState.fatherName.trim()}`
      : formState.motherName.trim()
        ? `Ibu ${formState.motherName.trim()}`
        : `Wali Murid ${cleanName}`;

    if (formState.id) {
      onUpdateClassroom({
        ...classroom,
        students: classroom.students.map((s) =>
          s.id === formState.id
            ? {
                ...s,
                name: cleanName,
                nisn: cleanNisn,
                indukNumber: formState.indukNumber.trim() || s.indukNumber,
                gender: formState.gender,
                birthPlace: formState.birthPlace.trim(),
                birthDate: formState.birthDate.trim(),
                address: formState.address.trim(),
                fatherName: formState.fatherName.trim(),
                motherName: formState.motherName.trim(),
                parentName,
                parentPhone: cleanPhone,
                rombel: formState.rombel || classroom.activeRombel,
              }
            : s
        ),
      });
      onNotify(`Data siswa "${cleanName}" berhasil diperbarui.`);
    } else {
      const created: StudentRecord = {
        id: `stu-${Date.now()}`,
        name: cleanName,
        nisn: cleanNisn,
        indukNumber: formState.indukNumber.trim() || String(classroom.students.length + 2601),
        gender: formState.gender,
        birthPlace: formState.birthPlace.trim(),
        birthDate: formState.birthDate.trim(),
        address: formState.address.trim(),
        fatherName: formState.fatherName.trim(),
        motherName: formState.motherName.trim(),
        rombel: formState.rombel || classroom.activeRombel,
        scores: Object.fromEntries(classroom.tpList.map((t) => [t.id, 0])),
        sumatif: 0,
        attendance: 'BELUM',
        attendanceMethod: 'belum',
        attitude: 'Baik',
        parentName,
        parentPhone: cleanPhone,
      };
      onUpdateClassroom({
        ...classroom,
        students: [...classroom.students, created],
      });
      onNotify(`Siswa "${cleanName}" berhasil ditambahkan ke Database Siswa.`);
    }
    setModalOpen(false);
  };

  const handleDeleteOne = (stu: StudentRecord) => {
    onUpdateClassroom({
      ...classroom,
      students: classroom.students.filter((s) => s.id !== stu.id),
    });
    setSelectedIds((prev) => prev.filter((id) => id !== stu.id));
    onNotify(`Siswa "${stu.name}" dihapus dari database kelas.`);
  };

  const handleBulkDelete = () => {
    if (selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const count = selectedIds.length;
    onUpdateClassroom({
      ...classroom,
      students: classroom.students.filter((s) => !idSet.has(s.id)),
    });
    setSelectedIds([]);
    onNotify(`${count} data siswa terpilih berhasil dihapus.`);
  };

  const handleExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportFeedback(null);

    if (file.size > 5 * 1024 * 1024) {
      setImportFeedback({
        type: 'error',
        text: 'Ukuran file Excel maksimal 5 MB.',
      });
      return;
    }

    try {
      const rawRows = await parseStudentExcelFile(file);
      if (rawRows.length === 0) {
        setImportFeedback({
          type: 'error',
          text: 'File Excel kosong atau tidak memiliki baris data siswa. Unduh Template Excel sistem terlebih dahulu.',
        });
        return;
      }

      const result = parseStudentImportRows(
        rawRows,
        classroom.students,
        classroom.activeRombel,
        classroom.tpList.map((t) => t.id)
      );

      if (result.addedCount === 0 && result.updatedCount === 0) {
        setImportFeedback({
          type: 'error',
          text: 'Tidak ada baris valid yang terbaca. Pastikan kolom "Nama Siswa" dan "NISN" sesuai template Excel.',
        });
        return;
      }

      onUpdateClassroom({
        ...classroom,
        students: result.mergedStudents,
      });

      const summaryMsg = `Import Excel berhasil: ${result.addedCount} siswa baru ditambahkan, ${result.updatedCount} siswa diperbarui${
        result.skippedCount > 0 ? `, ${result.skippedCount} baris dilewati` : ''
      }.`;
      setImportFeedback({ type: 'success', text: summaryMsg });
      onNotify(summaryMsg);
    } catch {
      setImportFeedback({
        type: 'error',
        text: 'Gagal membaca file Excel. Pastikan format berkas adalah .xlsx, .xls, atau .csv yang valid.',
      });
    }
  };

  return (
    <div className="vista-panel rounded-2xl p-5 space-y-4">
      {/* Master Data Siswa Architecture Banner */}
      {isGuruMapel ? (
        <div
          data-testid="guru-mapel-master-sync-banner"
          className="rounded-2xl border border-lime-300 bg-[#f6fbe9] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-bold text-[#365314]">
                <Database className="w-4 h-4 text-[#4d7c0f] shrink-0" />
                <span>Data Siswa Tersinkron dari Master Wali Kelas — Tidak Perlu Input Ulang</span>
              </div>
              <p className="text-xs text-[#4b5c43] leading-relaxed">
                Biodata siswa (Nama, NISN, No. Induk, L/P, TTL, Alamat, Orang Tua, No. WA) cukup diinput{' '}
                <strong>1 kali oleh Wali Kelas</strong>. Pilih kelas/rombel yang Anda ajar lalu tarik otomatis
                — <strong>nilai TP, Sumatif, dan absensi mapel Anda tetap terpisah &amp; aman</strong>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Pilih rombel Master Wali Kelas untuk disinkronkan"
                value={syncRombelChoice}
                onChange={(e) => setSyncRombelChoice(e.target.value)}
                className="vista-input px-2.5 py-2 rounded-lg text-xs font-semibold bg-white"
              >
                <option value="ALL">
                  Semua Rombel Sekolah ({masterRoster.students.length} siswa)
                </option>
                {masterRoster.rombelList.map((r) => (
                  <option key={r} value={r}>
                    Rombel {r} ({masterRoster.studentsByRombel[r]?.length || 0} siswa)
                  </option>
                ))}
              </select>
              <button
                type="button"
                data-testid="sync-master-students-btn"
                onClick={handleSyncFromMaster}
                className="vista-btn-lime px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Tarik / Sinkronkan Siswa dari Wali Kelas</span>
              </button>
            </div>
          </div>
          {masterRoster.rombelList.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#3f6212] pt-2 border-t border-lime-200/80">
              <span className="font-semibold">Rombel Master Wali Kelas tersedia di {school.name}:</span>
              {masterRoster.rombelList.map((r) => (
                <span
                  key={r}
                  className="px-2 py-0.5 rounded-md bg-white border border-lime-200 font-semibold text-[#18201b]"
                >
                  {r} ({masterRoster.studentsByRombel[r]?.length || 0})
                </span>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div
          data-testid="wali-kelas-master-source-badge"
          className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 flex items-center gap-2 text-xs text-emerald-900"
        >
          <Database className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>
            <strong>Sumber Utama (Master Data Siswa Sekolah):</strong> Data siswa yang Anda input atau
            impor Excel di sini <strong>otomatis tersinkron</strong> ke seluruh Guru Mapel &amp; Guru Eskul
            di {school.name} tanpa perlu mereka input ulang.
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-lg text-[#18201b] flex items-center gap-2">
            <Users className="w-5 h-5 text-[#4d7c0f]" />
            <span>
              {isGuruMapel
                ? `Daftar Siswa Kelas Ajar (${classroom.students.length} Siswa Tersinkron)`
                : `Database Siswa Lengkap (${classroom.students.length} Siswa)`}
            </span>
          </h2>
          <p className="text-xs text-[#5e6c63] mt-0.5">
            {isGuruMapel
              ? 'Biodata siswa otomatis mengikuti Master Wali Kelas. Gunakan tombol sinkronisasi di atas bila Wali Kelas baru menambahkan siswa atau memperbarui biodata.'
              : 'Kelola biodata lengkap siswa (Nama, L/P, Tempat & Tanggal Lahir, Alamat, Nama Ayah, Nama Ibu, No WA, NISN) secara manual atau import massal dari Template Excel resmi sistem.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(!isGuruMapel || showManualFallback) && (
            <>
              <button
                type="button"
                onClick={openAddModal}
                className="vista-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Siswa Manual</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  downloadStudentTemplateExcel(classroom);
                  onNotify('Template Import Excel Siswa (.xlsx) berhasil diunduh.');
                }}
                className="vista-btn-lime px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh Template Excel (.xlsx)</span>
              </button>

              <label className="vista-btn-emerald px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                <span>Import Excel Siswa</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  aria-label="Import file Excel database siswa"
                  className="sr-only"
                  onChange={handleExcelFileChange}
                />
              </label>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              downloadStudentDatabaseExcel(school, classroom);
              onNotify('Database Siswa (.xlsx) berhasil diekspor.');
            }}
            className="vista-btn-secondary px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#4d7c0f]" />
            <span>Ekspor Excel</span>
          </button>

          {isGuruMapel && (
            <button
              type="button"
              data-testid="toggle-manual-fallback-btn"
              onClick={() => setShowManualFallback((prev) => !prev)}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              {showManualFallback ? 'Sembunyikan Input Manual' : 'Opsi Input Manual Cadangan'}
            </button>
          )}
        </div>
      </div>

      {importFeedback && (
        <div
          role={importFeedback.type === 'error' ? 'alert' : 'status'}
          className={`p-3 rounded-xl text-xs flex items-center justify-between gap-2 ${
            importFeedback.type === 'success'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
              : 'bg-red-50 border border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{importFeedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportFeedback(null)}
            aria-label="Tutup notifikasi import"
            className="p-0.5 rounded hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search, Rombel Filter, and Bulk Delete Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Cari siswa berdasarkan nama, NISN, alamat, atau nama orang tua"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama siswa, NISN, alamat, ayah/ibu, WA..."
              className="vista-input w-full pl-8 pr-3 py-1.5 rounded-lg text-xs"
            />
          </div>
          <select
            aria-label="Filter rombel database siswa"
            value={rombelFilter}
            onChange={(e) => setRombelFilter(e.target.value)}
            className="vista-input px-2.5 py-1.5 rounded-lg text-xs font-medium"
          >
            <option value="ALL">Semua Rombel ({classroom.students.length})</option>
            {rombelOptions.map((r) => (
              <option key={r} value={r}>
                Rombel {r}
              </option>
            ))}
          </select>
        </div>

        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={handleBulkDelete}
            className="vista-btn-danger px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus Terpilih ({selectedIds.length})</span>
          </button>
        )}
      </div>

      {/* Full Biodata Table */}
      <div className="border border-slate-200 rounded-xl overflow-x-auto bg-white">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="py-2.5 px-2.5 text-center w-8">
                <input
                  type="checkbox"
                  aria-label="Pilih semua siswa"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAll}
                  className="rounded border-slate-300 cursor-pointer"
                />
              </th>
              <th className="py-2.5 px-2.5 text-left font-semibold">NISN &amp; Induk</th>
              <th className="py-2.5 px-2.5 text-left font-semibold min-w-[155px]">Nama Siswa &amp; L/P</th>
              <th className="py-2.5 px-2.5 text-left font-semibold min-w-[135px]">Tempat, Tgl Lahir</th>
              <th className="py-2.5 px-2.5 text-left font-semibold min-w-[175px]">Alamat</th>
              <th className="py-2.5 px-2.5 text-left font-semibold min-w-[155px]">Nama Ayah &amp; Ibu</th>
              <th className="py-2.5 px-2.5 text-left font-semibold">No. WA</th>
              <th className="py-2.5 px-2.5 text-right font-semibold">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredStudents.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 px-4 text-center text-slate-500">
                  Belum ada data siswa. Klik <strong>Tambah Siswa Manual</strong> atau{' '}
                  <strong>Import Excel Siswa</strong> menggunakan template sistem di atas.
                </td>
              </tr>
            ) : (
              filteredStudents.map((stu) => {
                const checked = selectedIds.includes(stu.id);
                return (
                  <tr key={stu.id} className={checked ? 'bg-lime-50/60' : 'hover:bg-slate-50/70'}>
                    <td className="py-2.5 px-2.5 text-center">
                      <input
                        type="checkbox"
                        aria-label={`Pilih siswa ${stu.name}`}
                        checked={checked}
                        onChange={() => toggleSelectOne(stu.id)}
                        className="rounded border-slate-300 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 font-mono">
                      <p className="font-semibold text-slate-900">{stu.nisn}</p>
                      <p className="text-[10px] text-slate-500">
                        Induk: {stu.indukNumber || '-'} · {stu.rombel}
                      </p>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <p className="font-semibold text-slate-900">{stu.name}</p>
                      <span
                        className={`inline-block mt-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold ${
                          stu.gender === 'P'
                            ? 'bg-pink-50 text-pink-700 border border-pink-200'
                            : 'bg-sky-50 text-sky-700 border border-sky-200'
                        }`}
                      >
                        {stu.gender === 'P' ? 'Perempuan (P)' : 'Laki-laki (L)'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 text-slate-700">
                      <p>{stu.birthPlace || '-'}</p>
                      <p className="font-mono text-[11px] text-slate-500">{stu.birthDate || '-'}</p>
                    </td>
                    <td className="py-2.5 px-2.5 text-slate-700 max-w-[210px]">
                      <p className="line-clamp-2">{stu.address || '-'}</p>
                    </td>
                    <td className="py-2.5 px-2.5 text-slate-700">
                      <p>
                        <span className="text-slate-400">Ayah:</span> {stu.fatherName || '-'}
                      </p>
                      <p>
                        <span className="text-slate-400">Ibu:</span> {stu.motherName || '-'}
                      </p>
                    </td>
                    <td className="py-2.5 px-2.5 font-mono text-emerald-800 whitespace-nowrap">
                      {stu.parentPhone || '-'}
                    </td>
                    <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(stu)}
                          aria-label={`Edit data ${stu.name}`}
                          className="vista-btn-secondary px-2 py-1 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteOne(stu)}
                          aria-label={`Hapus data ${stu.name}`}
                          className="px-2 py-1 rounded text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Student Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={formState.id ? 'Edit Biodata Siswa' : 'Tambah Siswa Baru'}
        >
          <div className="vista-window w-full max-w-2xl max-h-[92vh] rounded-[24px] overflow-hidden flex flex-col">
            <div className="vista-titlebar bg-white px-5 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#4d7c0f]" />
                <span className="font-display font-bold text-sm text-[#18201b]">
                  {formState.id ? `Edit Biodata Siswa — ${formState.name}` : 'Tambah Data Siswa Lengkap'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="vista-btn-danger px-2.5 py-1 rounded-lg text-xs text-white font-semibold flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Tutup</span>
              </button>
            </div>

            <form onSubmit={handleSaveStudent} className="p-5 bg-white overflow-y-auto space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="db-stu-name" className="block text-xs font-semibold text-slate-700">
                    Nama Siswa <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="db-stu-name"
                    type="text"
                    required
                    value={formState.name}
                    onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                    placeholder="Nama lengkap siswa"
                    className="vista-input w-full px-3 py-2 rounded-lg text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label htmlFor="db-stu-nisn" className="block text-xs font-semibold text-slate-700">
                      NISN <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="db-stu-nisn"
                      type="text"
                      required
                      value={formState.nisn}
                      onChange={(e) => setFormState({ ...formState, nisn: e.target.value })}
                      placeholder="0118923..."
                      className="vista-input w-full px-3 py-2 rounded-lg text-sm font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="db-stu-induk" className="block text-xs font-semibold text-slate-700">
                      No. Induk
                    </label>
                    <input
                      id="db-stu-induk"
                      type="text"
                      value={formState.indukNumber}
                      onChange={(e) => setFormState({ ...formState, indukNumber: e.target.value })}
                      placeholder="2601"
                      className="vista-input w-full px-3 py-2 rounded-lg text-sm font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label htmlFor="db-stu-gender" className="block text-xs font-semibold text-slate-700">
                    Jenis Kelamin (L/P)
                  </label>
                  <select
                    id="db-stu-gender"
                    value={formState.gender}
                    onChange={(e) =>
                      setFormState({ ...formState, gender: e.target.value as 'L' | 'P' })
                    }
                    className="vista-input w-full px-3 py-2 rounded-lg text-sm"
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="db-stu-bplace" className="block text-xs font-semibold text-slate-700">
                    Tempat Lahir
                  </label>
                  <input
                    id="db-stu-bplace"
                    type="text"
                    value={formState.birthPlace}
                    onChange={(e) => setFormState({ ...formState, birthPlace: e.target.value })}
                    placeholder="Contoh: Bandung"
                    className="vista-input w-full px-3 py-2 rounded-lg text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="db-stu-bdate" className="block text-xs font-semibold text-slate-700">
                    Tanggal Lahir
                  </label>
                  <input
                    id="db-stu-bdate"
                    type="date"
                    value={formState.birthDate}
                    onChange={(e) => setFormState({ ...formState, birthDate: e.target.value })}
                    className="vista-input w-full px-3 py-2 rounded-lg text-sm font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="db-stu-addr" className="block text-xs font-semibold text-slate-700">
                  Alamat Lengkap
                </label>
                <input
                  id="db-stu-addr"
                  type="text"
                  value={formState.address}
                  onChange={(e) => setFormState({ ...formState, address: e.target.value })}
                  placeholder="Jl. Merdeka No. 12, RT/RW, Kecamatan"
                  className="vista-input w-full px-3 py-2 rounded-lg text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="db-stu-father" className="block text-xs font-semibold text-slate-700">
                    Nama Ayah
                  </label>
                  <input
                    id="db-stu-father"
                    type="text"
                    value={formState.fatherName}
                    onChange={(e) => setFormState({ ...formState, fatherName: e.target.value })}
                    placeholder="Nama lengkap ayah"
                    className="vista-input w-full px-3 py-2 rounded-lg text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="db-stu-mother" className="block text-xs font-semibold text-slate-700">
                    Nama Ibu
                  </label>
                  <input
                    id="db-stu-mother"
                    type="text"
                    value={formState.motherName}
                    onChange={(e) => setFormState({ ...formState, motherName: e.target.value })}
                    placeholder="Nama lengkap ibu"
                    className="vista-input w-full px-3 py-2 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="db-stu-wa" className="block text-xs font-semibold text-slate-700">
                    No. WhatsApp Wali Murid
                  </label>
                  <input
                    id="db-stu-wa"
                    type="tel"
                    value={formState.parentPhone}
                    onChange={(e) => setFormState({ ...formState, parentPhone: e.target.value })}
                    placeholder="081234567890"
                    className="vista-input w-full px-3 py-2 rounded-lg text-sm font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="db-stu-rombel" className="block text-xs font-semibold text-slate-700">
                    Kelas / Rombel
                  </label>
                  <select
                    id="db-stu-rombel"
                    value={formState.rombel}
                    onChange={(e) => setFormState({ ...formState, rombel: e.target.value })}
                    className="vista-input w-full px-3 py-2 rounded-lg text-sm"
                  >
                    {rombelOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="vista-btn-secondary px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="vista-btn-primary px-5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  {formState.id ? 'Simpan Perubahan' : 'Simpan Data Siswa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
