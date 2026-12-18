import React, { useMemo, useState } from 'react';
import { CalendarRange, Download, FileSpreadsheet, Printer } from 'lucide-react';
import type { Classroom, School, UserProfile } from '../types';
import { triggerFileDownload } from '../services/aiClient';
import {
  buildAttendanceLegerModel,
  buildAttendanceLegerWordHtml,
  downloadAttendanceLegerExcel,
  type LegerMode,
  type LegerPeriod,
} from '../utils/studentExcelAndLeger';
import { KopSuratBlock, PrincipalSignatureBlock } from './KopSuratBlock';

interface AttendanceLegerPanelProps {
  user: UserProfile;
  school: School;
  classroom: Classroom;
  onNotify: (msg: string) => void;
}

const MONTH_OPTIONS = [
  { value: '2026-07', label: 'Juli 2026' },
  { value: '2026-08', label: 'Agustus 2026' },
  { value: '2026-09', label: 'September 2026' },
  { value: '2026-10', label: 'Oktober 2026' },
  { value: '2026-11', label: 'November 2026' },
  { value: '2026-12', label: 'Desember 2026' },
  { value: '2027-01', label: 'Januari 2027' },
  { value: '2027-02', label: 'Februari 2027' },
  { value: '2027-03', label: 'Maret 2027' },
  { value: '2027-04', label: 'April 2027' },
  { value: '2027-05', label: 'Mei 2027' },
  { value: '2027-06', label: 'Juni 2027' },
];

export const AttendanceLegerPanel: React.FC<AttendanceLegerPanelProps> = ({
  user,
  school,
  classroom,
  onNotify,
}) => {
  const [mode, setMode] = useState<LegerMode>('guru_mapel');
  const [period, setPeriod] = useState<LegerPeriod>('satu_semester');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>('2026-10');
  const [rombelFilter, setRombelFilter] = useState<string>('ALL');

  const filteredStudents = useMemo(() => {
    if (rombelFilter === 'ALL') return classroom.students;
    return classroom.students.filter((s) => s.rombel === rombelFilter);
  }, [classroom.students, rombelFilter]);

  const model = useMemo(
    () =>
      buildAttendanceLegerModel({
        students: filteredStudents,
        attendanceLog: classroom.attendanceLog,
        mode,
        period,
        academicYear: classroom.academicYear,
        semester: classroom.semester,
        selectedMonthKey,
      }),
    [
      filteredStudents,
      classroom.attendanceLog,
      mode,
      period,
      classroom.academicYear,
      classroom.semester,
      selectedMonthKey,
    ]
  );

  const isDailyWali = mode === 'wali_kelas' && period === 'bulanan' && model.months.length === 1;
  const isMonthlySummaryWali = mode === 'wali_kelas' && period !== 'bulanan';

  const rombelTitle = rombelFilter === 'ALL' ? classroom.activeRombel : rombelFilter;
  const legerHeading =
    mode === 'guru_mapel'
      ? `DAFTAR HADIR (ABSENSI) SISWA ${classroom.subject.toUpperCase()}`
      : `LEGER ABSENSI KEHADIRAN SISWA — WALI KELAS ${rombelTitle.toUpperCase()}`;

  const handlePrintLandscape = () => {
    document.body.classList.add('print-landscape-active');
    const cleanup = () => {
      document.body.classList.remove('print-landscape-active');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 2000);
  };

  const handleDownloadWord = () => {
    const html = buildAttendanceLegerWordHtml(
      school,
      { ...classroom, activeRombel: rombelTitle },
      { name: user.displayName, nip: user.nipOrNisn },
      model
    );
    const slug = `Leger_Absensi_${mode}_${period}_${rombelTitle.replace(/\s+/g, '_')}`;
    triggerFileDownload(`${slug}.doc`, html, 'application/msword;charset=utf-8');
    onNotify(`Leger Absensi Word (${slug}.doc) berhasil diunduh.`);
  };

  const handleDownloadExcel = () => {
    downloadAttendanceLegerExcel(school, { ...classroom, activeRombel: rombelTitle }, model);
    onNotify('Leger Absensi Excel (.xlsx) berhasil diunduh.');
  };

  return (
    <div className="space-y-4">
      {/* Control Bar (Hidden when Printing) */}
      <div className="vista-panel rounded-2xl p-4 space-y-3.5 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base text-[#18201b] flex items-center gap-2">
              <CalendarRange className="w-4 h-4 text-[#4d7c0f]" />
              <span>Leger Absensi Siswa Siap Cetak (Format Resmi Sekolah)</span>
            </h2>
            <p className="text-xs text-[#5e6c63] mt-0.5">
              Pilih format <strong>Guru Kelas / Guru Mapel</strong> (grid minggu 1–5 per bulan) atau{' '}
              <strong>Wali Kelas</strong> (tanggal 1–31 / rekap bulanan) untuk periode Bulanan hingga 1 Tahun.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrintLandscape}
              className="vista-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Leger (A4 Landscape)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadWord}
              className="vista-btn-secondary px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Word (.doc)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="vista-btn-lime px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Unduh Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200">
          {/* Format Mode Selector */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setMode('guru_mapel')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                mode === 'guru_mapel' ? 'vista-btn-primary text-white' : 'text-slate-700 hover:bg-white'
              }`}
            >
              Format Guru Mapel / Guru Kelas
            </button>
            <button
              type="button"
              onClick={() => setMode('wali_kelas')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                mode === 'wali_kelas' ? 'vista-btn-primary text-white' : 'text-slate-700 hover:bg-white'
              }`}
            >
              Format Wali Kelas
            </button>
          </div>

          {/* Period Selector */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
            {(
              [
                { id: 'bulanan', label: 'Bulanan' },
                { id: 'tengah_semester', label: 'Tengah Semester' },
                { id: 'satu_semester', label: '1 Semester' },
                { id: 'satu_tahun', label: '1 Tahun' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  period === p.id ? 'bg-[#4d7c0f] text-white' : 'text-slate-700 hover:bg-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Month Selector (Only for Bulanan) */}
          {period === 'bulanan' && (
            <select
              aria-label="Pilih bulan leger absensi"
              value={selectedMonthKey}
              onChange={(e) => setSelectedMonthKey(e.target.value)}
              className="vista-input px-2.5 py-1.5 rounded-lg text-xs font-semibold"
            >
              {MONTH_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          )}

          {/* Rombel Filter */}
          <select
            aria-label="Filter kelas rombel leger"
            value={rombelFilter}
            onChange={(e) => setRombelFilter(e.target.value)}
            className="vista-input px-2.5 py-1.5 rounded-lg text-xs font-semibold"
          >
            <option value="ALL">Semua Siswa ({classroom.activeRombel})</option>
            {classroom.rombelList.map((r) => (
              <option key={r} value={r}>
                Rombel {r}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Printable Official Leger Sheet */}
      <div
        data-testid="attendance-leger-sheet"
        className="print-paper-preview print-only-sheet rounded-2xl border border-slate-300 p-5 sm:p-6 space-y-4 bg-white"
      >
        <KopSuratBlock school={school} compact />

        <div className="text-center space-y-0.5">
          <h3 className="font-display font-extrabold text-sm sm:text-base text-slate-950 uppercase tracking-tight">
            {legerHeading}
          </h3>
          <p className="text-xs font-bold text-slate-800 uppercase">
            KELAS {rombelTitle} &nbsp;·&nbsp; {model.semesterLabel} &nbsp;·&nbsp; TAHUN PELAJARAN{' '}
            {model.academicYear} &nbsp;·&nbsp; {model.periodLabel}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[11px] text-slate-900">
            <thead>
              {isDailyWali ? (
                <>
                  <tr className="bg-slate-100">
                    <th colSpan={2} className="border border-slate-700 px-1.5 py-1 text-center font-bold">
                      NOMOR
                    </th>
                    <th rowSpan={2} className="border border-slate-700 px-2 py-1 text-left font-bold min-w-[140px]">
                      NAMA SISWA
                    </th>
                    <th rowSpan={2} className="border border-slate-700 px-1.5 py-1 text-center font-bold">
                      L/P
                    </th>
                    <th
                      colSpan={model.months[0].daysInMonth}
                      className="border border-slate-700 px-1.5 py-1 text-center font-bold uppercase"
                    >
                      TANGGAL — {model.months[0].fullLabel}
                    </th>
                    <th colSpan={5} className="border border-slate-700 px-1.5 py-1 text-center font-bold">
                      REKAP
                    </th>
                  </tr>
                  <tr className="bg-slate-50">
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-semibold">URT</th>
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-semibold">INDK</th>
                    {Array.from({ length: model.months[0].daysInMonth }, (_, i) => i + 1).map((d) => (
                      <th key={d} className="border border-slate-700 px-1 py-0.5 text-center font-mono text-[10px]">
                        {d}
                      </th>
                    ))}
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-bold text-emerald-800">H</th>
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-bold text-sky-800">S</th>
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-bold text-indigo-800">I</th>
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-bold text-red-700">A</th>
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-bold">%</th>
                  </tr>
                </>
              ) : isMonthlySummaryWali ? (
                <>
                  <tr className="bg-slate-100">
                    <th colSpan={2} className="border border-slate-700 px-1.5 py-1 text-center font-bold">
                      NOMOR
                    </th>
                    <th rowSpan={3} className="border border-slate-700 px-2 py-1 text-left font-bold min-w-[145px]">
                      NAMA SISWA
                    </th>
                    <th rowSpan={3} className="border border-slate-700 px-1.5 py-1 text-center font-bold">
                      L/P
                    </th>
                    <th
                      colSpan={model.months.length * 4}
                      className="border border-slate-700 px-1.5 py-1 text-center font-bold uppercase"
                    >
                      REKAP KEHADIRAN PER BULAN
                    </th>
                    <th colSpan={5} rowSpan={2} className="border border-slate-700 px-1.5 py-1 text-center font-bold">
                      TOTAL AKUMULASI
                    </th>
                  </tr>
                  <tr className="bg-slate-50">
                    <th rowSpan={2} className="border border-slate-700 px-1 py-0.5 text-center font-semibold">URT</th>
                    <th rowSpan={2} className="border border-slate-700 px-1 py-0.5 text-center font-semibold">INDK</th>
                    {model.months.map((m) => (
                      <th
                        key={`${m.year}-${m.monthIndex}`}
                        colSpan={4}
                        className="border border-slate-700 px-1 py-0.5 text-center font-bold"
                      >
                        {m.shortLabel}
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-slate-50 text-[10px]">
                    {model.months.map((m) => (
                      <React.Fragment key={`sub-${m.year}-${m.monthIndex}`}>
                        <th className="border border-slate-700 px-1 py-0.5 text-center">H</th>
                        <th className="border border-slate-700 px-1 py-0.5 text-center">S</th>
                        <th className="border border-slate-700 px-1 py-0.5 text-center">I</th>
                        <th className="border border-slate-700 px-1 py-0.5 text-center">A</th>
                      </React.Fragment>
                    ))}
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-bold text-emerald-800">H</th>
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-bold text-sky-800">S</th>
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-bold text-indigo-800">I</th>
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-bold text-red-700">A</th>
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-bold">%</th>
                  </tr>
                </>
              ) : (
                /* Format Guru Mapel / Guru Kelas — Matches Attached Reference Table Exactly */
                <>
                  <tr className="bg-slate-100">
                    <th colSpan={2} className="border border-slate-700 px-1.5 py-1 text-center font-bold">
                      NOMOR
                    </th>
                    <th rowSpan={4} className="border border-slate-700 px-2 py-1 text-center font-bold min-w-[145px]">
                      NAMA
                    </th>
                    <th rowSpan={4} className="border border-slate-700 px-1.5 py-1 text-center font-bold">
                      L/P
                    </th>
                    <th
                      colSpan={model.months.length * 5}
                      className="border border-slate-700 px-1.5 py-1 text-center font-bold"
                    >
                      BULAN
                    </th>
                    <th colSpan={5} rowSpan={3} className="border border-slate-700 px-1.5 py-1 text-center font-bold">
                      REKAP
                    </th>
                  </tr>
                  <tr className="bg-slate-50">
                    <th rowSpan={3} className="border border-slate-700 px-1 py-0.5 text-center font-semibold">URT</th>
                    <th rowSpan={3} className="border border-slate-700 px-1 py-0.5 text-center font-semibold">INDK</th>
                    {model.months.map((m) => (
                      <th
                        key={`${m.year}-${m.monthIndex}`}
                        colSpan={5}
                        className="border border-slate-700 px-1 py-0.5 text-center font-bold"
                      >
                        {m.shortLabel}
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-slate-50 text-[9px]">
                    {model.months.map((m) => (
                      <th
                        key={`wk-${m.year}-${m.monthIndex}`}
                        colSpan={5}
                        className="border border-slate-700 px-0.5 py-0.5 text-center font-bold tracking-tight"
                      >
                        MINGGU KE
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-slate-50 text-[10px]">
                    {model.months.map((m) =>
                      [1, 2, 3, 4, 5].map((w) => (
                        <th
                          key={`w-${m.year}-${m.monthIndex}-${w}`}
                          className="border border-slate-700 px-1 py-0.5 text-center font-mono w-5"
                        >
                          {w}
                        </th>
                      ))
                    )}
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-bold text-emerald-800">H</th>
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-bold text-sky-800">S</th>
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-bold text-indigo-800">I</th>
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-bold text-red-700">A</th>
                    <th className="border border-slate-700 px-1 py-0.5 text-center font-bold">%</th>
                  </tr>
                </>
              )}
            </thead>

            <tbody>
              {model.rows.length === 0 ? (
                <tr>
                  <td colSpan={40} className="border border-slate-700 py-6 text-center text-slate-500">
                    Belum ada data siswa pada rombel ini. Tambahkan siswa di menu Data Kelas terlebih dahulu.
                  </td>
                </tr>
              ) : (
                model.rows.map((r) => (
                  <tr key={r.student.id} className="hover:bg-lime-50/40">
                    <td className="border border-slate-700 px-1 py-1 text-center font-mono">{r.order}</td>
                    <td className="border border-slate-700 px-1 py-1 text-center font-mono text-[10px]">
                      {r.student.indukNumber || r.student.nisn.slice(-4)}
                    </td>
                    <td className="border border-slate-700 px-2 py-1 font-medium whitespace-nowrap">
                      {r.student.name}
                    </td>
                    <td className="border border-slate-700 px-1 py-1 text-center font-semibold">
                      {r.student.gender || 'L'}
                    </td>

                    {isDailyWali ? (
                      Array.from({ length: model.months[0].daysInMonth }, (_, i) => i + 1).map((d) => {
                        const code = r.dailyCells[d] || '';
                        return (
                          <td
                            key={d}
                            className={`border border-slate-700 px-0.5 py-1 text-center font-mono text-[10px] ${
                              code === 'A'
                                ? 'bg-red-50 text-red-700 font-bold'
                                : code === 'S'
                                  ? 'bg-sky-50 text-sky-800 font-bold'
                                  : code === 'I'
                                    ? 'bg-indigo-50 text-indigo-800 font-bold'
                                    : code
                                      ? 'text-emerald-700 font-bold'
                                      : ''
                            }`}
                          >
                            {code}
                          </td>
                        );
                      })
                    ) : isMonthlySummaryWali ? (
                      model.months.map((m) => {
                        const s = r.monthlySummary[`${m.year}-${m.monthIndex}`] || {
                          H: 0,
                          S: 0,
                          I: 0,
                          A: 0,
                        };
                        return (
                          <React.Fragment key={`mval-${r.student.id}-${m.year}-${m.monthIndex}`}>
                            <td className="border border-slate-700 px-1 py-1 text-center font-mono text-emerald-800">
                              {s.H || ''}
                            </td>
                            <td className="border border-slate-700 px-1 py-1 text-center font-mono text-sky-800">
                              {s.S || ''}
                            </td>
                            <td className="border border-slate-700 px-1 py-1 text-center font-mono text-indigo-800">
                              {s.I || ''}
                            </td>
                            <td className="border border-slate-700 px-1 py-1 text-center font-mono text-red-700">
                              {s.A || ''}
                            </td>
                          </React.Fragment>
                        );
                      })
                    ) : (
                      model.months.map((m) =>
                        [1, 2, 3, 4, 5].map((w) => {
                          const code = r.weeklyCells[`${m.year}-${m.monthIndex}-w${w}`] || '';
                          return (
                            <td
                              key={`cell-${r.student.id}-${m.year}-${m.monthIndex}-${w}`}
                              className={`border border-slate-700 px-0.5 py-1 text-center font-mono text-[10px] ${
                                code === 'A'
                                  ? 'bg-red-50 text-red-700 font-bold'
                                  : code === 'S'
                                    ? 'bg-sky-50 text-sky-800 font-bold'
                                    : code === 'I'
                                      ? 'bg-indigo-50 text-indigo-800 font-bold'
                                      : code === '✓'
                                        ? 'text-emerald-700 font-bold'
                                        : ''
                              }`}
                            >
                              {code}
                            </td>
                          );
                        })
                      )
                    )}

                    <td className="border border-slate-700 px-1 py-1 text-center font-mono font-bold text-emerald-800 bg-emerald-50/40">
                      {r.totals.H}
                    </td>
                    <td className="border border-slate-700 px-1 py-1 text-center font-mono font-semibold text-sky-800">
                      {r.totals.S}
                    </td>
                    <td className="border border-slate-700 px-1 py-1 text-center font-mono font-semibold text-indigo-800">
                      {r.totals.I}
                    </td>
                    <td className="border border-slate-700 px-1 py-1 text-center font-mono font-semibold text-red-700">
                      {r.totals.A}
                    </td>
                    <td className="border border-slate-700 px-1 py-1 text-center font-mono font-bold">
                      {r.totals.attendancePct}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Summary & Legend Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700 pt-1 border-t border-slate-200">
          <p>
            <strong>Keterangan:</strong> ✓ / • = Hadir (H) · S = Sakit · I = Izin · A = Alpa / Tanpa Keterangan
          </p>
          <p className="font-mono">
            Jumlah Siswa: <strong>{model.classSummary.totalStudents}</strong> (L:{model.classSummary.maleCount} / P:
            {model.classSummary.femaleCount}) · Kehadiran Kelas:{' '}
            <strong>{model.classSummary.avgAttendancePct}%</strong>
          </p>
        </div>

        <PrincipalSignatureBlock
          school={school}
          teacherName={user.displayName}
          teacherNip={user.nipOrNisn}
          teacherRoleLabel={mode === 'wali_kelas' ? 'Wali Kelas' : 'Guru Mata Pelajaran'}
          compact
        />
      </div>
    </div>
  );
};
