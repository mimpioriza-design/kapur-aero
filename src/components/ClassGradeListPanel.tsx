import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Award,
  Bell,
  BookOpen,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  Layers,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  Classroom,
  ExtracurricularProgram,
  GradingPeriodKey,
  School,
  UserProfile,
} from '../types';
import { calculateStudentAverage } from '../utils/academicLogic';
import { triggerFileDownload } from '../services/aiClient';
import {
  buildClassGradeListWordHtml,
  buildStudentAllSubjectsReport,
  buildStudentReportCardWordHtml,
  buildWaliKelasLegerModel,
  buildWaliKelasLegerWordHtml,
  computeClassGradeSummary,
  downloadClassGradeListExcel,
  downloadEskulGradeImportTemplate,
  downloadStudentReportCardExcel,
  downloadSubjectGradeImportTemplate,
  downloadWaliKelasLegerExcel,
  getGradePredicate,
  parseEskulGradeImportRows,
  parseSubjectGradeImportRows,
  pullExternalGradesIntoClassroom,
  type StudentAllSubjectsReport,
} from '../utils/studentExcelAndLeger';
import {
  buildWaliKelasSubmissionTracker,
  getDefaultGradingPeriod,
  GRADING_PERIOD_OPTIONS,
} from '../utils/gradeSubmission';
import { KopSuratBlock, PrincipalSignatureBlock } from './KopSuratBlock';

interface ClassGradeListPanelProps {
  user: UserProfile;
  school: School;
  classroom: Classroom;
  schoolClassrooms?: Classroom[];
  schoolExtracurriculars?: ExtracurricularProgram[];
  onUpdateClassroom?: (updated: Classroom) => void;
  onNotify: (msg: string) => void;
}

type GradeReportMode = 'guru_mapel' | 'wali_kelas' | 'leger_wali';

const COMMON_SUBJECT_PRESETS = [
  'Pendidikan Agama & Budi Pekerti',
  'Pendidikan Pancasila',
  'Bahasa Indonesia',
  'Matematika',
  'Bahasa Inggris',
  'Ilmu Pengetahuan Alam (IPA)',
  'Ilmu Pengetahuan Sosial (IPS)',
  'Informatika',
  'PJOK',
  'Seni Budaya',
  'Prakarya',
  'Muatan Lokal / Bahasa Daerah',
];

export const ClassGradeListPanel: React.FC<ClassGradeListPanelProps> = ({
  user,
  school,
  classroom,
  schoolClassrooms = [],
  schoolExtracurriculars = [],
  onUpdateClassroom,
  onNotify,
}) => {
  const defaultMode: GradeReportMode =
    user.teacherType === 'guru_kelas' ? 'leger_wali' : 'guru_mapel';
  const [reportMode, setReportMode] = useState<GradeReportMode>(defaultMode);
  const [rombelFilter, setRombelFilter] = useState<string>(classroom.activeRombel || 'ALL');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    classroom.students[0]?.id || ''
  );
  const [printAllStudents, setPrintAllStudents] = useState<boolean>(false);

  useEffect(() => {
    if (classroom.activeRombel) {
      setRombelFilter(classroom.activeRombel);
    }
  }, [classroom.activeRombel]);

  // Wali Kelas quick subject editor state
  const [showSubjectEditor, setShowSubjectEditor] = useState<boolean>(false);
  const [newSubjectName, setNewSubjectName] = useState<string>('');
  const [newSubjectScore, setNewSubjectScore] = useState<number>(85);
  const [newSubjectKktp, setNewSubjectKktp] = useState<number>(classroom.kktp || 75);

  // Target subject for Excel Import (Image 1 format) inside Leger Wali Kelas
  const [importTargetSubject, setImportTargetSubject] = useState<string>('Seni Budaya');
  const [lastPullInfo, setLastPullInfo] = useState<string>('');
  const [trackerPeriod, setTrackerPeriod] = useState<GradingPeriodKey>(
    () => school.activeGradingPeriod || getDefaultGradingPeriod(classroom.semester)
  );
  const [copiedReminderId, setCopiedReminderId] = useState<string>('');

  const mapelExcelInputRef = useRef<HTMLInputElement | null>(null);
  const legerMapelInputRef = useRef<HTMLInputElement | null>(null);
  const legerEskulInputRef = useRef<HTMLInputElement | null>(null);

  const submissionTracker = useMemo(
    () =>
      buildWaliKelasSubmissionTracker(
        classroom,
        schoolClassrooms,
        schoolExtracurriculars,
        trackerPeriod,
        rombelFilter
      ),
    [classroom, schoolClassrooms, schoolExtracurriculars, trackerPeriod, rombelFilter]
  );

  const handleCopyReminder = async (itemId: string, message: string, label: string) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(message);
      }
    } catch {
      // Fallback gracefully when clipboard permissions are restricted
    }
    setCopiedReminderId(itemId);
    setTimeout(() => setCopiedReminderId((prev) => (prev === itemId ? '' : prev)), 2500);
    onNotify(`Pesan pengingat setor nilai untuk ${label} disalin — siap ditempel ke WhatsApp guru.`);
  };

  const filteredStudents = useMemo(() => {
    if (rombelFilter === 'ALL') return classroom.students;
    const matched = classroom.students.filter((s) => s.rombel === rombelFilter);
    return matched.length > 0 || classroom.teacherType === 'guru_mapel'
      ? matched
      : classroom.students;
  }, [classroom.students, classroom.teacherType, rombelFilter]);

  useEffect(() => {
    if (filteredStudents.length === 0) {
      setSelectedStudentId('');
      return;
    }
    if (!filteredStudents.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(filteredStudents[0].id);
    }
  }, [filteredStudents, selectedStudentId]);

  const rombelLabel = rombelFilter === 'ALL' ? classroom.activeRombel : rombelFilter;

  const summary = useMemo(
    () => computeClassGradeSummary(filteredStudents, classroom.tpList, classroom.kktp),
    [filteredStudents, classroom.tpList, classroom.kktp]
  );

  const selectedStudent = useMemo(
    () => filteredStudents.find((s) => s.id === selectedStudentId) || filteredStudents[0] || null,
    [filteredStudents, selectedStudentId]
  );

  const studentReports = useMemo<StudentAllSubjectsReport[]>(() => {
    const targets = printAllStudents
      ? filteredStudents
      : selectedStudent
        ? [selectedStudent]
        : [];
    return targets.map((stu) =>
      buildStudentAllSubjectsReport(stu, classroom, schoolClassrooms, schoolExtracurriculars)
    );
  }, [
    printAllStudents,
    filteredStudents,
    selectedStudent,
    classroom,
    schoolClassrooms,
    schoolExtracurriculars,
  ]);

  const legerModel = useMemo(
    () =>
      buildWaliKelasLegerModel(
        classroom,
        schoolClassrooms,
        schoolExtracurriculars,
        filteredStudents
      ),
    [classroom, schoolClassrooms, schoolExtracurriculars, filteredStudents]
  );

  const formattedDate = useMemo(
    () =>
      new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date()),
    []
  );

  // Pull live grades from same-school Guru Mapel classrooms & Guru Eskul programs
  const handlePullExternalGrades = () => {
    if (!onUpdateClassroom) return;
    const res = pullExternalGradesIntoClassroom(
      classroom,
      schoolClassrooms,
      schoolExtracurriculars
    );
    onUpdateClassroom(res.updatedClassroom);
    const subjTxt =
      res.pulledSubjectsList.length > 0 ? res.pulledSubjectsList.join(', ') : 'tidak ada mapel tambahan baru';
    const msg = `Tarik Nilai selesai: ${res.pulledSubjectsCount} mapel Guru Mapel (${subjTxt}) & ${res.pulledEskulCount} nilai Eskul disinkronkan ke ${res.affectedStudentsCount} siswa di Leger Wali Kelas.`;
    setLastPullInfo(msg);
    onNotify(msg);
  };

  // Download Image 1 Format Excel Template (Nilai Rapor + Tingkat Ketercapaian TP + Validasi)
  const handleDownloadMapelImportTemplate = (customSubject?: string) => {
    downloadSubjectGradeImportTemplate(
      school,
      classroom,
      filteredStudents,
      rombelLabel,
      customSubject
    );
    onNotify(
      `Format Import Nilai Rapor ${customSubject || classroom.subject} (${rombelLabel}) berhasil diunduh.`
    );
  };

  // Import Image 1 Excel into active Guru Mapel classroom OR into Wali Kelas Leger extraSubjectScores
  const handleImportSubjectExcel = async (
    e: React.ChangeEvent<HTMLInputElement>,
    intoLegerSubject?: string
  ) => {
    const file = e.target.files?.[0];
    if (!file || !onUpdateClassroom) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
      const parsed = parseSubjectGradeImportRows(rawRows, classroom.tpList);

      if (parsed.rows.length === 0) {
        onNotify('Data nilai pada file Excel tidak ditemukan. Gunakan Format Import Nilai Rapor.');
        return;
      }

      const targetSubj = (parsed.detectedSubject || intoLegerSubject || classroom.subject).trim();
      const isDirectActiveSubject =
        !intoLegerSubject &&
        targetSubj.toLowerCase() === classroom.subject.trim().toLowerCase();

      let matchedCount = 0;
      const updatedStudents = classroom.students.map((stu) => {
        const hit = parsed.rows.find(
          (r) =>
            (r.nisn && r.nisn === stu.nisn.trim()) ||
            (r.name && r.name.toLowerCase() === stu.name.trim().toLowerCase())
        );
        if (!hit || hit.nilaiRapor === null) return stu;
        matchedCount += 1;

        if (isDirectActiveSubject) {
          const nextScores = { ...stu.scores };
          for (const [tpKey, val] of Object.entries(hit.tpScores)) {
            if (classroom.tpList.some((t) => t.id === tpKey)) {
              nextScores[tpKey] = val;
            }
          }
          return {
            ...stu,
            scores: nextScores,
            sumatif: hit.nilaiRapor,
          };
        }

        return {
          ...stu,
          extraSubjectScores: {
            ...(stu.extraSubjectScores || {}),
            [targetSubj]: {
              score: hit.nilaiRapor,
              kktp: classroom.kktp || 75,
            },
          },
        };
      });

      onUpdateClassroom({
        ...classroom,
        students: updatedStudents,
      });
      onNotify(
        `Import Excel Nilai Rapor "${targetSubj}" berhasil: ${matchedCount} nilai siswa masuk ke ${isDirectActiveSubject ? 'Daftar Nilai Mapel' : 'Leger Wali Kelas'}.`
      );
    } catch {
      onNotify('Gagal membaca file Excel nilai rapor. Pastikan berformat .xlsx.');
    } finally {
      if (mapelExcelInputRef.current) mapelExcelInputRef.current.value = '';
      if (legerMapelInputRef.current) legerMapelInputRef.current.value = '';
    }
  };

  // Import Image 2 Excel Nilai Ekstrakurikuler straight into Wali Kelas Leger
  const handleImportEskulExcelToLeger = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUpdateClassroom) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
      const parsed = parseEskulGradeImportRows(rawRows);
      if (parsed.length === 0) {
        onNotify('Format Excel Nilai Ekstrakurikuler tidak dikenali.');
        return;
      }

      let matchedCount = 0;
      const updatedStudents = classroom.students.map((stu) => {
        const hits = parsed.filter(
          (r) =>
            (r.nisn && r.nisn === stu.nisn.trim()) ||
            (r.name && r.name.toLowerCase() === stu.name.trim().toLowerCase())
        );
        if (hits.length === 0) return stu;
        matchedCount += hits.length;
        const nextEskuls = [...(stu.importedExtracurriculars || [])];
        for (const h of hits) {
          const idx = nextEskuls.findIndex(
            (item) => item.name.trim().toLowerCase() === h.eskulName.trim().toLowerCase()
          );
          const entry = {
            name: h.eskulName,
            grade: h.grade,
            note: h.deskripsi || `Mengikuti kegiatan ${h.eskulName} dengan predikat ${h.grade}.`,
          };
          if (idx >= 0) nextEskuls[idx] = entry;
          else nextEskuls.push(entry);
        }
        return {
          ...stu,
          importedExtracurriculars: nextEskuls,
        };
      });

      onUpdateClassroom({
        ...classroom,
        students: updatedStudents,
      });
      onNotify(
        `Import Nilai Ekstrakurikuler berhasil: ${matchedCount} data eskul masuk ke Leger Nilai Wali Kelas.`
      );
    } catch {
      onNotify('Gagal membaca file Excel Ekstrakurikuler.');
    } finally {
      if (legerEskulInputRef.current) legerEskulInputRef.current.value = '';
    }
  };

  const handleDownloadClassWord = () => {
    const html = buildClassGradeListWordHtml(
      school,
      classroom,
      { name: user.displayName, nip: user.nipOrNisn },
      filteredStudents,
      rombelLabel
    );
    const slug = `Daftar_Nilai_${classroom.subject}_${rombelLabel}`.replace(/[^a-zA-Z0-9]+/g, '_');
    triggerFileDownload(`${slug}.doc`, html, 'application/msword;charset=utf-8');
    onNotify(`Daftar Nilai Siswa (${slug}.doc) berhasil diunduh.`);
  };

  const handleDownloadClassExcel = () => {
    downloadClassGradeListExcel(school, classroom, filteredStudents, rombelLabel);
    onNotify('Daftar Nilai Siswa per Kelas (.xlsx) berhasil diunduh.');
  };

  const handleDownloadWaliWord = () => {
    if (studentReports.length === 0) return;
    const html = buildStudentReportCardWordHtml(
      school,
      classroom,
      { name: user.displayName, nip: user.nipOrNisn },
      studentReports,
      rombelLabel
    );
    const slug = printAllStudents
      ? `Nilai_Semua_Siswa_${rombelLabel}`
      : `Nilai_Siswa_${studentReports[0].student.name}_${studentReports[0].student.nisn}`;
    const safeSlug = slug.replace(/[^a-zA-Z0-9]+/g, '_');
    triggerFileDownload(`${safeSlug}.doc`, html, 'application/msword;charset=utf-8');
    onNotify(
      printAllStudents
        ? `Laporan Nilai Semua Siswa (${studentReports.length} halaman) berhasil diunduh.`
        : `Laporan Nilai ${studentReports[0].student.name} (.doc) berhasil diunduh.`
    );
  };

  const handleDownloadWaliExcel = () => {
    if (studentReports.length === 0) return;
    downloadStudentReportCardExcel(school, classroom, studentReports[0]);
    onNotify(`Nilai Semua Mapel ${studentReports[0].student.name} (.xlsx) berhasil diunduh.`);
  };

  const handleDownloadLegerWord = () => {
    const html = buildWaliKelasLegerWordHtml(
      school,
      classroom,
      { name: user.displayName, nip: user.nipOrNisn },
      legerModel,
      rombelLabel
    );
    const slug = `Leger_Nilai_Wali_Kelas_${rombelLabel}`.replace(/[^a-zA-Z0-9]+/g, '_');
    triggerFileDownload(`${slug}.doc`, html, 'application/msword;charset=utf-8');
    onNotify(`Leger Nilai Wali Kelas (${slug}.doc) berhasil diunduh.`);
  };

  const handleDownloadLegerExcel = () => {
    downloadWaliKelasLegerExcel(school, classroom, legerModel, rombelLabel);
    onNotify(`Leger Nilai Wali Kelas ${rombelLabel} (.xlsx) berhasil diunduh.`);
  };

  const handleUpdateExtraScore = (subjectName: string, score: number, kktp?: number) => {
    if (!selectedStudent || !onUpdateClassroom) return;
    const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
    const clampedKktp = Math.max(50, Math.min(95, Math.round(kktp ?? classroom.kktp ?? 75)));
    onUpdateClassroom({
      ...classroom,
      students: classroom.students.map((s) =>
        s.id === selectedStudent.id
          ? {
              ...s,
              extraSubjectScores: {
                ...(s.extraSubjectScores || {}),
                [subjectName]: {
                  ...(s.extraSubjectScores?.[subjectName] || {}),
                  score: clampedScore,
                  kktp: clampedKktp,
                },
              },
            }
          : s
      ),
    });
  };

  const handleRemoveExtraSubject = (subjectName: string) => {
    if (!selectedStudent || !onUpdateClassroom) return;
    onUpdateClassroom({
      ...classroom,
      students: classroom.students.map((s) => {
        if (s.id !== selectedStudent.id) return s;
        const next = { ...(s.extraSubjectScores || {}) };
        delete next[subjectName];
        return { ...s, extraSubjectScores: next };
      }),
    });
    onNotify(`Mata pelajaran "${subjectName}" dihapus dari transkrip ${selectedStudent.name}.`);
  };

  const handleAddSubjectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newSubjectName.trim();
    if (!clean || !selectedStudent) return;
    handleUpdateExtraScore(clean, newSubjectScore, newSubjectKktp);
    setNewSubjectName('');
    setNewSubjectScore(85);
    onNotify(`Nilai mapel "${clean}" ditambahkan untuk ${selectedStudent.name}.`);
  };

  return (
    <div className="space-y-4">
      {/* Mode Switcher + Toolbar (No Print) */}
      <div className="vista-panel rounded-2xl p-4 space-y-3.5 no-print">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base text-[#18201b] flex items-center gap-2">
              <Award className="w-4 h-4 text-[#4d7c0f]" />
              <span>Format Nilai, Import Excel &amp; Leger Wali Kelas</span>
            </h2>
            <p className="text-xs text-[#5e6c63] mt-0.5">
              Cetak daftar nilai <strong>Guru Mapel</strong>, rapor <strong>Per Siswa</strong>, atau{' '}
              <strong>Leger Nilai Wali Kelas</strong> yang menarik langsung nilai Guru Mapel &amp; Ekstrakurikuler.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
            <button
              type="button"
              data-testid="mode-guru-mapel-btn"
              onClick={() => setReportMode('guru_mapel')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                reportMode === 'guru_mapel'
                  ? 'vista-btn-primary text-white'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Guru Mapel (1 Mapel)</span>
            </button>
            <button
              type="button"
              data-testid="mode-wali-leger-btn"
              onClick={() => setReportMode('leger_wali')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                reportMode === 'leger_wali'
                  ? 'vista-btn-primary text-white'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Leger Nilai Wali Kelas</span>
            </button>
            <button
              type="button"
              data-testid="mode-wali-persiswa-btn"
              onClick={() => setReportMode('wali_kelas')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                reportMode === 'wali_kelas'
                  ? 'vista-btn-primary text-white'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Per Siswa (Semua Mapel)</span>
            </button>
          </div>
        </div>

        {/* Filter & Export Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200/80">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter rombel daftar nilai"
              value={rombelFilter}
              onChange={(e) => setRombelFilter(e.target.value)}
              className="vista-input px-2.5 py-2 rounded-lg text-xs font-semibold"
            >
              <option value="ALL">Semua Siswa ({classroom.activeRombel})</option>
              {classroom.rombelList.map((r) => (
                <option key={r} value={r}>
                  Rombel {r}
                </option>
              ))}
            </select>

            {reportMode === 'guru_mapel' && onUpdateClassroom && (
              <>
                <button
                  type="button"
                  onClick={() => handleDownloadMapelImportTemplate()}
                  className="vista-btn-secondary px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#4d7c0f]" />
                  <span>Format Import Rapor (.xlsx)</span>
                </button>
                <label className="vista-btn-secondary px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5 text-[#4d7c0f]" />
                  <span>Import Nilai Excel</span>
                  <input
                    ref={mapelExcelInputRef}
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={(e) => handleImportSubjectExcel(e)}
                    className="hidden"
                  />
                </label>
              </>
            )}

            {reportMode === 'wali_kelas' && filteredStudents.length > 0 && (
              <>
                <select
                  aria-label="Pilih siswa untuk cetak semua mata pelajaran"
                  value={selectedStudent?.id || ''}
                  disabled={printAllStudents}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="vista-input px-2.5 py-2 rounded-lg text-xs font-semibold disabled:opacity-50"
                >
                  {filteredStudents.map((stu) => (
                    <option key={stu.id} value={stu.id}>
                      {stu.name} (NISN {stu.nisn})
                    </option>
                  ))}
                </select>

                <label className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printAllStudents}
                    onChange={(e) => setPrintAllStudents(e.target.checked)}
                    className="rounded border-slate-400"
                  />
                  <span>Cetak Semua Siswa (1 Halaman/Siswa)</span>
                </label>

                {onUpdateClassroom && !printAllStudents && selectedStudent && (
                  <button
                    type="button"
                    onClick={() => setShowSubjectEditor((prev) => !prev)}
                    className="vista-btn-secondary px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{showSubjectEditor ? 'Tutup Editor Mapel' : 'Edit / Tambah Mapel Siswa'}</span>
                  </button>
                )}
              </>
            )}

            {reportMode === 'leger_wali' && onUpdateClassroom && (
              <button
                type="button"
                data-testid="pull-teacher-eskul-grades-btn"
                onClick={handlePullExternalGrades}
                className="vista-btn-lime px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-sm"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Tarik Nilai Guru Mapel &amp; Eskul</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="vista-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>
                {reportMode === 'leger_wali'
                  ? 'Cetak Leger Wali Kelas'
                  : reportMode === 'wali_kelas'
                    ? printAllStudents
                      ? `Cetak Semua (${studentReports.length} Siswa)`
                      : 'Cetak Nilai Siswa'
                    : 'Cetak Daftar Nilai'}
              </span>
            </button>

            <button
              type="button"
              onClick={
                reportMode === 'leger_wali'
                  ? handleDownloadLegerWord
                  : reportMode === 'wali_kelas'
                    ? handleDownloadWaliWord
                    : handleDownloadClassWord
              }
              className="vista-btn-secondary px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Word (.doc)</span>
            </button>

            <button
              type="button"
              onClick={
                reportMode === 'leger_wali'
                  ? handleDownloadLegerExcel
                  : reportMode === 'wali_kelas'
                    ? handleDownloadWaliExcel
                    : handleDownloadClassExcel
              }
              className="vista-btn-lime px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Unduh Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Wali Kelas Submission Tracker & Pending Reminder Panel (Point 3) */}
        {reportMode === 'leger_wali' && (
          <div
            data-testid="wali-submission-tracker"
            className="rounded-2xl border border-[#cde6ad] bg-[#f7fbf2] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display font-bold text-sm text-[#18201b] flex items-center gap-1.5">
                    <Bell className="w-4 h-4 text-[#4d7c0f]" />
                    <span>
                      Pantauan Setoran &amp; Finalisasi Nilai — Kelas {submissionTracker.rombel}
                    </span>
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#1e2420] text-[#bef264] font-mono text-[11px] font-bold">
                    {submissionTracker.submittedCount}/{submissionTracker.totalExpected} Terfinalisasi ({submissionTracker.completionPercent}%)
                  </span>
                  {submissionTracker.pendingCount > 0 ? (
                    <span
                      data-testid="wali-pending-badge"
                      className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold"
                    >
                      {submissionTracker.pendingCount} Belum Setor
                    </span>
                  ) : (
                    submissionTracker.totalExpected > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] font-bold">
                        Semua Lengkap Siap Rapor
                      </span>
                    )
                  )}
                </div>
                <p className="text-[11px] text-[#4b5d51]">
                  Cek langsung Guru Mapel &amp; Pembina Eskul mana yang sudah klik <strong>Finalisasi Nilai</strong> dan mana yang belum setor menjelang cetak rapor.
                </p>
              </div>
              <select
                aria-label="Periode pantauan setoran nilai Wali Kelas"
                data-testid="wali-tracker-period-select"
                value={trackerPeriod}
                onChange={(e) => setTrackerPeriod(e.target.value as GradingPeriodKey)}
                className="vista-input px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white"
              >
                {GRADING_PERIOD_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Completion Progress Bar */}
            <div className="h-2 w-full rounded-full bg-white border border-[#d6e9be] overflow-hidden">
              <div
                className="h-full bg-[#65a30d] transition-all duration-300"
                style={{ width: `${submissionTracker.completionPercent}%` }}
              />
            </div>

            {submissionTracker.items.length === 0 ? (
              <p className="text-xs text-[#526558] bg-white rounded-xl border border-[#d9ebc2] px-3.5 py-2.5">
                Belum ada Guru Mapel lain atau Eskul yang terdaftar pada Kelas {submissionTracker.rombel} di sekolah ini. Jika ada nilai di luar mapel Wali Kelas, Guru Mapel/Eskul cukup memilih Kelas {submissionTracker.rombel} lalu klik <strong>Finalisasi Nilai</strong>.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {submissionTracker.items.map((item) => {
                  const isSubmitted = item.status === 'submitted';
                  const isDraft = item.status === 'draft';
                  return (
                    <div
                      key={item.id}
                      data-testid={`tracker-item-${item.sourceType}`}
                      className={`rounded-xl border p-3 flex items-center justify-between gap-2.5 bg-white ${
                        isSubmitted
                          ? 'border-emerald-200'
                          : isDraft
                            ? 'border-amber-300'
                            : 'border-rose-200'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-[#18201b] truncate">
                            {item.label}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              isSubmitted
                                ? 'bg-emerald-100 text-emerald-800'
                                : isDraft
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {isSubmitted
                              ? 'Sudah Finalisasi'
                              : isDraft
                                ? 'Masih Draft'
                                : 'Belum Mulai'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#526558] truncate">
                          {item.teacherName} · {item.gradedCount}/{item.studentCount} siswa
                          {item.averageScore ? ` · Rata ${item.averageScore}` : ''}
                          {isSubmitted && item.submittedAt
                            ? ` · ${new Date(item.submittedAt).toLocaleDateString('id-ID', {
                                day: '2-digit',
                                month: 'short',
                              })}`
                            : ''}
                        </p>
                      </div>

                      {isSubmitted ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 shrink-0">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Siap Tarik</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          data-testid="copy-reminder-btn"
                          onClick={() =>
                            handleCopyReminder(item.id, item.reminderMessage, item.label)
                          }
                          className="vista-btn-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {copiedReminderId === item.id ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                              <span>Tersalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-amber-700" />
                              <span>Salin Pengingat</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Wali Kelas Leger: External Excel Import Bar (Image 1 Mapel Format & Image 2 Eskul Format) */}
        {reportMode === 'leger_wali' && onUpdateClassroom && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">
                Import Nilai dari Excel Guru Mapel (Format Rapor TP) &amp; Guru Eskul ke Leger:
              </p>
              <span className="text-[11px] text-slate-500">
                Mendukung format standar Rapor Mapel (TP) &amp; Format Nilai Ekstrakurikuler.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                list="leger-subject-presets"
                aria-label="Mata pelajaran target import Excel"
                value={importTargetSubject}
                onChange={(e) => setImportTargetSubject(e.target.value)}
                placeholder="Nama Mapel (misal: Seni Budaya)"
                className="vista-input px-2.5 py-1.5 rounded-lg text-xs w-44"
              />
              <datalist id="leger-subject-presets">
                {COMMON_SUBJECT_PRESETS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
              <button
                type="button"
                onClick={() => handleDownloadMapelImportTemplate(importTargetSubject)}
                className="vista-btn-secondary px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#4d7c0f]" />
                <span>Template Mapel</span>
              </button>
              <label className="vista-btn-secondary px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#4d7c0f]" />
                <span>Import Nilai Mapel (.xlsx)</span>
                <input
                  ref={legerMapelInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={(e) => handleImportSubjectExcel(e, importTargetSubject)}
                  className="hidden"
                />
              </label>

              <span className="text-slate-300 hidden sm:inline">|</span>

              <button
                type="button"
                onClick={() => {
                  downloadEskulGradeImportTemplate(
                    school,
                    'Pramuka',
                    filteredStudents.map((s) => ({
                      name: s.name,
                      nisn: s.nisn,
                      nis: s.indukNumber || '',
                    })),
                    rombelLabel
                  );
                  onNotify('Template Import Nilai Ekstrakurikuler (.xlsx) berhasil diunduh.');
                }}
                className="vista-btn-secondary px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#4d7c0f]" />
                <span>Template Eskul</span>
              </button>
              <label className="vista-btn-secondary px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#4d7c0f]" />
                <span>Import Nilai Eskul (.xlsx)</span>
                <input
                  ref={legerEskulInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleImportEskulExcelToLeger}
                  className="hidden"
                />
              </label>
            </div>
            {lastPullInfo && (
              <div
                data-testid="leger-pull-status"
                className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2"
              >
                {lastPullInfo}
              </div>
            )}
          </div>
        )}

        {/* Inline Wali Kelas Subject Score Editor */}
        {reportMode === 'wali_kelas' && showSubjectEditor && selectedStudent && onUpdateClassroom && (
          <div className="mt-2 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-[#4d7c0f]" />
                <span>Kelola Nilai Mata Pelajaran Lain untuk {selectedStudent.name}</span>
              </p>
              <span className="text-[11px] text-slate-500">
                Nilai {classroom.subject} diambil otomatis dari daftar nilai kelas aktif.
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {Object.entries(selectedStudent.extraSubjectScores || {}).map(([subj, info]) => (
                <div
                  key={subj}
                  className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white border border-slate-200 text-xs"
                >
                  <span className="font-medium text-slate-800 truncate flex-1" title={subj}>
                    {subj}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    aria-label={`Nilai ${subj} ${selectedStudent.name}`}
                    value={info.score}
                    onChange={(e) =>
                      handleUpdateExtraScore(subj, Number(e.target.value) || 0, info.kktp)
                    }
                    className="vista-input w-16 px-2 py-1 rounded text-center font-mono text-xs"
                  />
                  <button
                    type="button"
                    aria-label={`Hapus mapel ${subj}`}
                    onClick={() => handleRemoveExtraSubject(subj)}
                    className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleAddSubjectSubmit}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end pt-2 border-t border-slate-200"
            >
              <div className="sm:col-span-6 space-y-1">
                <label htmlFor="wali-add-subj" className="block text-[11px] font-semibold text-slate-700">
                  Tambah Mata Pelajaran
                </label>
                <input
                  id="wali-add-subj"
                  list="common-subjects-list"
                  type="text"
                  required
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  placeholder="Pilih atau ketik nama mata pelajaran..."
                  className="vista-input w-full px-3 py-1.5 rounded-lg text-xs"
                />
                <datalist id="common-subjects-list">
                  {COMMON_SUBJECT_PRESETS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="wali-add-score" className="block text-[11px] font-semibold text-slate-700">
                  Nilai (0-100)
                </label>
                <input
                  id="wali-add-score"
                  type="number"
                  min={0}
                  max={100}
                  value={newSubjectScore}
                  onChange={(e) => setNewSubjectScore(Number(e.target.value))}
                  className="vista-input w-full px-2.5 py-1.5 rounded-lg text-xs font-mono text-center"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="wali-add-kktp" className="block text-[11px] font-semibold text-slate-700">
                  KKTP
                </label>
                <input
                  id="wali-add-kktp"
                  type="number"
                  min={50}
                  max={95}
                  value={newSubjectKktp}
                  onChange={(e) => setNewSubjectKktp(Number(e.target.value))}
                  className="vista-input w-full px-2.5 py-1.5 rounded-lg text-xs font-mono text-center"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="w-full vista-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Simpan</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* MODE 1: GURU MAPEL — DAFTAR NILAI SELURUH SISWA (1 MATA PELAJARAN) */}
      {reportMode === 'guru_mapel' && (
        <div
          data-testid="class-grade-list-sheet"
          className="print-paper-preview print-only-sheet rounded-2xl border border-slate-300 p-6 sm:p-8 space-y-5 bg-white"
        >
          <KopSuratBlock school={school} />

          <div className="text-center space-y-1">
            <h3 className="font-display font-extrabold text-base text-slate-950 uppercase">
              DAFTAR NILAI SISWA PER KELAS (GURU MATA PELAJARAN)
            </h3>
            <p className="text-xs font-semibold text-slate-700 uppercase">
              TAHUN PELAJARAN {classroom.academicYear} · SEMESTER {classroom.semester}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 text-xs text-slate-800 border-y border-slate-200 py-2.5">
            <div className="flex gap-2">
              <span className="font-semibold w-32 shrink-0">Mata Pelajaran</span>
              <span>: {classroom.subject}</span>
            </div>
            <div className="flex gap-2">
              <span className="font-semibold w-32 shrink-0">Kelas / Rombel</span>
              <span>
                : {rombelLabel} ({classroom.fase})
              </span>
            </div>
            <div className="flex gap-2">
              <span className="font-semibold w-32 shrink-0">Guru Pengampu</span>
              <span>: {user.displayName}</span>
            </div>
            <div className="flex gap-2">
              <span className="font-semibold w-32 shrink-0">KKTP Minimal</span>
              <span className="font-mono font-bold">: {classroom.kktp}</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs text-slate-900">
              <thead>
                <tr className="bg-slate-100">
                  <th rowSpan={2} className="border border-slate-700 px-2 py-2 text-center font-bold w-9">
                    NO
                  </th>
                  <th rowSpan={2} className="border border-slate-700 px-2 py-2 text-center font-bold w-24">
                    NISN
                  </th>
                  <th rowSpan={2} className="border border-slate-700 px-2.5 py-2 text-left font-bold min-w-[160px]">
                    NAMA SISWA
                  </th>
                  <th rowSpan={2} className="border border-slate-700 px-2 py-2 text-center font-bold bg-lime-50">
                    NILAI RAPOR
                  </th>
                  <th
                    colSpan={Math.max(1, classroom.tpList.length)}
                    className="border border-slate-700 px-2 py-1.5 text-center font-bold"
                  >
                    TINGKAT KETERCAPAIAN TP
                  </th>
                  <th className="border border-slate-700 px-2 py-1.5 text-center font-bold">
                    VALIDASI
                  </th>
                </tr>
                <tr className="bg-slate-50">
                  {classroom.tpList.length > 0 ? (
                    classroom.tpList.map((tp) => (
                      <th
                        key={tp.id}
                        className="border border-slate-700 px-2 py-1 text-center font-mono font-bold text-[11px]"
                        title={tp.title}
                      >
                        TP.{tp.code}
                      </th>
                    ))
                  ) : (
                    <th className="border border-slate-700 px-2 py-1 text-center font-mono text-[11px]">
                      TP
                    </th>
                  )}
                  <th className="border border-slate-700 px-2 py-1 text-center font-bold text-[11px]">
                    NILAI
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={classroom.tpList.length + 5}
                      className="border border-slate-700 py-6 text-center text-slate-500"
                    >
                      Belum ada data siswa di kelas ini.
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((stu, idx) => {
                    const avg = calculateStudentAverage(stu, classroom.tpList);
                    const pred = getGradePredicate(avg, classroom.kktp);
                    const passed = avg >= classroom.kktp;
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50/70">
                        <td className="border border-slate-700 px-2 py-1.5 text-center font-mono">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-700 px-2 py-1.5 text-center font-mono text-[11px]">
                          {stu.nisn}
                        </td>
                        <td className="border border-slate-700 px-2.5 py-1.5 font-medium">
                          {stu.name}
                        </td>
                        <td className="border border-slate-700 px-2 py-1.5 text-center font-mono font-bold bg-lime-50/50">
                          {avg}
                        </td>
                        {classroom.tpList.length > 0 ? (
                          classroom.tpList.map((tp) => (
                            <td
                              key={tp.id}
                              className="border border-slate-700 px-2 py-1.5 text-center font-mono"
                            >
                              {typeof stu.scores[tp.id] === 'number' ? stu.scores[tp.id] : '-'}
                            </td>
                          ))
                        ) : (
                          <td className="border border-slate-700 px-2 py-1.5 text-center font-mono">
                            {stu.sumatif ?? '-'}
                          </td>
                        )}
                        <td
                          className={`border border-slate-700 px-2 py-1.5 text-center font-semibold text-[11px] ${
                            passed ? 'text-emerald-800' : 'text-amber-700'
                          }`}
                        >
                          {pred.code} · {passed ? 'Tuntas' : 'Belum'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
            <div>
              <p className="text-slate-500">Rata-rata Kelas</p>
              <p className="font-mono text-base font-bold text-slate-900">{summary.classAverage}</p>
            </div>
            <div>
              <p className="text-slate-500">Nilai Tertinggi</p>
              <p className="font-mono text-base font-bold text-emerald-700">{summary.highestScore}</p>
            </div>
            <div>
              <p className="text-slate-500">Nilai Terendah</p>
              <p className="font-mono text-base font-bold text-amber-700">{summary.lowestScore}</p>
            </div>
            <div>
              <p className="text-slate-500">Ketuntasan KKTP ({classroom.kktp})</p>
              <p className="font-mono text-base font-bold text-slate-900">
                {summary.passedCount}/{summary.totalStudents} ({summary.passRate}%)
              </p>
            </div>
          </div>

          <PrincipalSignatureBlock
            school={school}
            teacherName={user.displayName}
            teacherNip={user.nipOrNisn}
            teacherRoleLabel="Guru Mata Pelajaran"
          />
        </div>
      )}

      {/* MODE 2: LEGER NILAI WALI KELAS (SEMUA MAPEL + TARIK GURU MAPEL & ESKUL) */}
      {reportMode === 'leger_wali' && (
        <div
          data-testid="wali-kelas-leger-sheet"
          className="print-paper-preview print-only-sheet rounded-2xl border border-slate-300 p-6 sm:p-8 space-y-5 bg-white"
        >
          <KopSuratBlock school={school} />

          <div className="text-center space-y-1">
            <h3 className="font-display font-extrabold text-base text-slate-950 uppercase">
              LEGER NILAI WALI KELAS — SEMUA MATA PELAJARAN &amp; EKSTRAKURIKULER
            </h3>
            <p className="text-xs font-semibold text-slate-700 uppercase">
              KELAS {rombelLabel} ({classroom.fase}) · SEMESTER {classroom.semester} · TAHUN PELAJARAN{' '}
              {classroom.academicYear}
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[11px] text-slate-900">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-700 px-1.5 py-2 text-center font-bold w-8">No</th>
                  <th className="border border-slate-700 px-2 py-2 text-center font-bold w-24">NISN</th>
                  <th className="border border-slate-700 px-2 py-2 text-left font-bold min-w-[140px]">
                    Nama Siswa
                  </th>
                  <th className="border border-slate-700 px-1 py-2 text-center font-bold w-8">L/P</th>
                  {legerModel.subjectColumns.map((subj) => (
                    <th
                      key={subj}
                      className="border border-slate-700 px-1.5 py-2 text-center font-bold min-w-[64px]"
                      title={subj}
                    >
                      <span className="line-clamp-2 leading-tight">{subj}</span>
                    </th>
                  ))}
                  <th className="border border-slate-700 px-1.5 py-2 text-center font-bold bg-slate-200/70">
                    Jml
                  </th>
                  <th className="border border-slate-700 px-1.5 py-2 text-center font-bold bg-lime-100">
                    Rata
                  </th>
                  <th className="border border-slate-700 px-1.5 py-2 text-center font-bold bg-amber-50">
                    Rank
                  </th>
                  <th className="border border-slate-700 px-2 py-2 text-left font-bold min-w-[160px]">
                    Ekstrakurikuler
                  </th>
                </tr>
              </thead>
              <tbody>
                {legerModel.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={legerModel.subjectColumns.length + 8}
                      className="border border-slate-700 py-6 text-center text-slate-500"
                    >
                      Belum ada siswa pada kelas ini.
                    </td>
                  </tr>
                ) : (
                  <>
                    {legerModel.rows.map((row) => (
                      <tr key={row.student.id} className="hover:bg-slate-50/70">
                        <td className="border border-slate-700 px-1.5 py-1.5 text-center font-mono">
                          {row.order}
                        </td>
                        <td className="border border-slate-700 px-2 py-1.5 text-center font-mono text-[10px]">
                          {row.student.nisn}
                        </td>
                        <td className="border border-slate-700 px-2 py-1.5 font-semibold">
                          {row.student.name}
                        </td>
                        <td className="border border-slate-700 px-1 py-1.5 text-center">
                          {row.student.gender || 'L'}
                        </td>
                        {legerModel.subjectColumns.map((subj) => {
                          const score = row.scoresBySubject[subj];
                          const belowKktp = typeof score === 'number' && score < classroom.kktp;
                          return (
                            <td
                              key={subj}
                              className={`border border-slate-700 px-1.5 py-1.5 text-center font-mono ${
                                belowKktp ? 'text-rose-700 font-bold bg-rose-50/50' : ''
                              }`}
                            >
                              {score ?? '-'}
                            </td>
                          );
                        })}
                        <td className="border border-slate-700 px-1.5 py-1.5 text-center font-mono font-bold bg-slate-50">
                          {row.totalScore}
                        </td>
                        <td className="border border-slate-700 px-1.5 py-1.5 text-center font-mono font-bold bg-lime-50">
                          {row.averageScore}
                        </td>
                        <td className="border border-slate-700 px-1.5 py-1.5 text-center font-mono font-bold bg-amber-50/70">
                          {row.rank}
                        </td>
                        <td className="border border-slate-700 px-2 py-1.5 text-[10px] leading-snug">
                          {row.extracurriculars.length === 0
                            ? '-'
                            : row.extracurriculars
                                .map((e) => `${e.name} (${e.grade})`)
                                .join(', ')}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-100 font-bold">
                      <td
                        colSpan={4}
                        className="border border-slate-700 px-2 py-2 text-right uppercase text-[10px]"
                      >
                        Rata-Rata Kelas ({legerModel.rows.length} Siswa)
                      </td>
                      {legerModel.subjectColumns.map((subj) => (
                        <td
                          key={subj}
                          className="border border-slate-700 px-1.5 py-2 text-center font-mono"
                        >
                          {legerModel.classAveragesBySubject[subj] ?? '-'}
                        </td>
                      ))}
                      <td className="border border-slate-700 px-1.5 py-2 text-center">-</td>
                      <td className="border border-slate-700 px-1.5 py-2 text-center font-mono bg-lime-100">
                        {legerModel.overallAverage}
                      </td>
                      <td colSpan={2} className="border border-slate-700 px-2 py-2 text-[10px]">
                        {legerModel.subjectColumns.length} Mapel Terhimpun
                      </td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>

          <PrincipalSignatureBlock
            school={school}
            teacherName={user.displayName}
            teacherNip={user.nipOrNisn}
            teacherRoleLabel={`Wali Kelas ${rombelLabel}`}
          />
        </div>
      )}

      {/* MODE 3: WALI KELAS — CETAK NILAI PER SISWA (SEMUA MATA PELAJARAN) */}
      {reportMode === 'wali_kelas' && (
        <div data-testid="student-all-subjects-sheet" className="space-y-6 print-only-sheet">
          {studentReports.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Belum ada data siswa di kelas ini. Tambahkan siswa pada menu Database Siswa terlebih dahulu.
            </div>
          ) : (
            studentReports.map((report, pageIdx) => {
              const stu = report.student;
              const ttl = [stu.birthPlace, stu.birthDate].filter(Boolean).join(', ') || '-';
              return (
                <div
                  key={stu.id}
                  className={`print-paper-preview rounded-2xl border border-slate-300 p-6 sm:p-8 space-y-5 bg-white ${
                    pageIdx < studentReports.length - 1 ? 'print:break-after-page' : ''
                  }`}
                >
                  <KopSuratBlock school={school} />

                  <div className="text-center space-y-1">
                    <h3 className="font-display font-extrabold text-base text-slate-950 uppercase">
                      LAPORAN DAFTAR NILAI PER SISWA (SEMUA MATA PELAJARAN)
                    </h3>
                    <p className="text-xs font-semibold text-slate-700 uppercase">
                      SEMESTER {classroom.semester} · TAHUN PELAJARAN {classroom.academicYear}
                    </p>
                  </div>

                  {/* Student Identity Block */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 text-xs text-slate-800 border-y border-slate-200 py-2.5">
                    <div className="flex gap-2">
                      <span className="font-semibold w-36 shrink-0">Nama Peserta Didik</span>
                      <span className="font-bold text-slate-950">: {stu.name}</span>
                    </div>
                    <div className="flex gap-2">
                      <span className="font-semibold w-32 shrink-0">Kelas / Rombel</span>
                      <span>
                        : {stu.rombel || rombelLabel} ({classroom.fase})
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <span className="font-semibold w-36 shrink-0">NISN / No. Induk</span>
                      <span className="font-mono">
                        : {stu.nisn} / {stu.indukNumber || '-'}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <span className="font-semibold w-32 shrink-0">Semester</span>
                      <span>: {classroom.semester}</span>
                    </div>
                    <div className="flex gap-2">
                      <span className="font-semibold w-36 shrink-0">Tempat, Tgl Lahir</span>
                      <span>: {ttl}</span>
                    </div>
                    <div className="flex gap-2">
                      <span className="font-semibold w-32 shrink-0">Wali Kelas</span>
                      <span>: {user.displayName}</span>
                    </div>
                  </div>

                  {/* All-Subjects Grade Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-xs text-slate-900">
                      <thead>
                        <tr className="bg-slate-100">
                          <th className="border border-slate-700 px-2 py-2 text-center font-bold w-9">No</th>
                          <th className="border border-slate-700 px-2.5 py-2 text-left font-bold min-w-[180px]">
                            Mata Pelajaran
                          </th>
                          <th className="border border-slate-700 px-2 py-2 text-center font-bold w-14">KKTP</th>
                          <th className="border border-slate-700 px-2 py-2 text-center font-bold w-20 bg-lime-50">
                            Nilai Akhir
                          </th>
                          <th className="border border-slate-700 px-2 py-2 text-center font-bold w-16">
                            Predikat
                          </th>
                          <th className="border border-slate-700 px-2.5 py-2 text-left font-bold">
                            Capaian Kompetensi / Keterangan
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.subjects.map((row, idx) => (
                          <tr key={row.subject} className="hover:bg-slate-50/70">
                            <td className="border border-slate-700 px-2 py-1.5 text-center font-mono">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-700 px-2.5 py-1.5 font-semibold text-slate-900">
                              {row.subject}
                            </td>
                            <td className="border border-slate-700 px-2 py-1.5 text-center font-mono">
                              {row.kktp}
                            </td>
                            <td className="border border-slate-700 px-2 py-1.5 text-center font-mono font-bold bg-lime-50/50">
                              {row.score}
                            </td>
                            <td
                              className={`border border-slate-700 px-2 py-1.5 text-center font-bold ${
                                row.passed ? 'text-emerald-800' : 'text-amber-700'
                              }`}
                            >
                              {row.predicate}
                            </td>
                            <td className="border border-slate-700 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-700">
                              {row.note}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-slate-50 font-bold">
                          <td
                            colSpan={3}
                            className="border border-slate-700 px-2.5 py-2 text-right uppercase text-[11px]"
                          >
                            Jumlah Nilai ({report.subjects.length} Mata Pelajaran)
                          </td>
                          <td className="border border-slate-700 px-2 py-2 text-center font-mono text-slate-950">
                            {report.totalScore}
                          </td>
                          <td colSpan={2} className="border border-slate-700 px-2.5 py-2 text-slate-900">
                            Rata-rata:{' '}
                            <span className="font-mono text-emerald-800">{report.averageScore}</span> ·
                            Ketuntasan:{' '}
                            <span className="font-mono">
                              {report.passedCount}/{report.subjects.length} Mapel
                            </span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Kegiatan Ekstrakurikuler */}
                  {report.extracurriculars.length > 0 && (
                    <div className="space-y-1.5" data-testid="rapor-eskul-section">
                      <p className="text-[11px] font-bold uppercase text-slate-900">
                        Kegiatan Ekstrakurikuler
                      </p>
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-xs text-slate-900">
                          <thead>
                            <tr className="bg-slate-100">
                              <th className="border border-slate-700 px-2 py-1.5 text-center font-bold w-9">No</th>
                              <th className="border border-slate-700 px-2.5 py-1.5 text-left font-bold min-w-[170px]">
                                Kegiatan Ekstrakurikuler
                              </th>
                              <th className="border border-slate-700 px-2 py-1.5 text-center font-bold w-32">
                                Predikat
                              </th>
                              <th className="border border-slate-700 px-2.5 py-1.5 text-left font-bold">
                                Keterangan / Capaian Pembina
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {report.extracurriculars.map((ex, exIdx) => (
                              <tr key={`${ex.programId}-${exIdx}`}>
                                <td className="border border-slate-700 px-2 py-1.5 text-center font-mono">
                                  {exIdx + 1}
                                </td>
                                <td className="border border-slate-700 px-2.5 py-1.5 font-semibold">
                                  {ex.name}
                                  <span className="block text-[10px] font-normal text-slate-500">
                                    {ex.category}
                                    {ex.attendanceCount > 0 ? ` · ${ex.attendanceCount}x hadir` : ''}
                                  </span>
                                </td>
                                <td className="border border-slate-700 px-2 py-1.5 text-center font-bold text-emerald-800">
                                  {ex.grade}
                                </td>
                                <td className="border border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-700">
                                  {ex.note || '-'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Attendance & Attitude Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="border border-slate-700 rounded-lg p-3 space-y-1.5 bg-slate-50/50">
                      <p className="font-bold text-slate-900 uppercase text-[11px]">
                        Rekapitulasi Kehadiran
                      </p>
                      <div className="grid grid-cols-2 gap-y-1 text-slate-700 font-mono text-[11px]">
                        <span>Hadir (H)</span>
                        <span className="font-bold">: {report.attendanceSummary.H} hari</span>
                        <span>Sakit (S)</span>
                        <span className="font-bold">: {report.attendanceSummary.S} hari</span>
                        <span>Izin (I)</span>
                        <span className="font-bold">: {report.attendanceSummary.I} hari</span>
                        <span>Tanpa Keterangan (A)</span>
                        <span className="font-bold">: {report.attendanceSummary.A} hari</span>
                      </div>
                    </div>
                    <div className="border border-slate-700 rounded-lg p-3 space-y-1.5 bg-slate-50/50">
                      <p className="font-bold text-slate-900 uppercase text-[11px]">
                        Sikap &amp; Catatan Wali Kelas ({stu.attitude || 'Baik'})
                      </p>
                      <p className="text-slate-700 leading-relaxed text-[11px]">
                        {stu.attitudeNote ||
                          'Peserta didik menunjukkan perkembangan belajar dan sikap yang positif selama mengikuti pembelajaran.'}
                      </p>
                    </div>
                  </div>

                  {/* 3-Party Signature Block */}
                  <div className="pt-4 space-y-8 text-xs text-slate-900 break-inside-avoid">
                    <div className="grid grid-cols-2 gap-6 text-center">
                      <div className="space-y-14">
                        <div>
                          <p>Mengetahui,</p>
                          <p className="font-semibold">Orang Tua / Wali Murid</p>
                        </div>
                        <div>
                          <p className="font-bold underline">
                            {stu.parentName || '______________________'}
                          </p>
                        </div>
                      </div>
                      <div className="space-y-14">
                        <div>
                          <p>{formattedDate}</p>
                          <p className="font-semibold">Wali Kelas {stu.rombel || rombelLabel}</p>
                        </div>
                        <div>
                          <p className="font-bold underline">{user.displayName}</p>
                          <p className="font-mono text-[11px] text-slate-700">
                            NIP. {user.nipOrNisn || '-'}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="text-center space-y-14">
                      <div>
                        <p>Mengetahui,</p>
                        <p className="font-semibold">Kepala Sekolah</p>
                      </div>
                      <div>
                        <p className="font-bold underline">
                          {school.principalName || 'Kepala Sekolah'}
                        </p>
                        <p className="font-mono text-[11px] text-slate-700">
                          NIP. {school.principalNip || '-'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
