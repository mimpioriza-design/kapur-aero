import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  KeyRound,
  Printer,
  Search,
  Users,
} from 'lucide-react';
import type {
  AdminDocument,
  CbtAttempt,
  Classroom,
  EducationLevel,
  ExamPackage,
  ExtracurricularProgram,
  GradingPeriodKey,
  School,
  SupervisionNote,
  TeachingJournal,
  UserProfile,
} from '../types';
import {
  buildCanonicalSchoolIdFromNpsn,
  buildWordExportHtml,
  calculateStudentAverage,
  calculateSupervisionReadiness,
  escapeHtml,
  generateReportDescription,
} from '../utils/academicLogic';
import { EDUCATION_LEVEL_OPTIONS, inferEducationLevelFromName } from '../utils/kurikulum2026';
import {
  buildSchoolSubmissionSummary,
  getDefaultGradingPeriod,
  GRADING_PERIOD_OPTIONS,
} from '../utils/gradeSubmission';
import { triggerFileDownload } from '../services/aiClient';
import {
  IsometricCampusIllustration,
  LollipopMetricChart,
  MiniEcosystemIslandSvg,
  StackedBlockBarChart,
} from './EcoExecutiveWidgets';
import {
  KopSuratBlock,
  PrincipalSignatureBlock,
  SchoolLogoUploader,
} from './KopSuratBlock';

export type PrincipalTabId =
  | 'overview'
  | 'supervision'
  | 'students'
  | 'downloads'
  | 'school_format';

interface PrincipalDashboardProps {
  activeTab: PrincipalTabId;
  user: UserProfile;
  school: School;
  teachers: UserProfile[];
  classrooms: Classroom[];
  extracurriculars?: ExtracurricularProgram[];
  documents: AdminDocument[];
  journals: TeachingJournal[];
  exams: ExamPackage[];
  attempts: CbtAttempt[];
  supervisionNotes: SupervisionNote[];
  onNavigateTab?: (tab: PrincipalTabId) => void;
  onUpdateAvatar?: (dataUrl: string) => void;
  onSaveSupervisionNote: (note: SupervisionNote) => void;
  onUpdateSchoolHeader: (patch: Partial<School>) => void;
}

const ATT_LABELS_ORDER = ['Hadir', 'Izin', 'Sakit', 'Alpa', 'Belum Scan'];

export const PrincipalDashboard: React.FC<PrincipalDashboardProps> = ({
  activeTab,
  user,
  school,
  teachers,
  classrooms,
  extracurriculars = [],
  documents,
  journals,
  exams,
  attempts,
  supervisionNotes,
  onNavigateTab,
  onUpdateAvatar,
  onSaveSupervisionNote,
  onUpdateSchoolHeader,
}) => {
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savedNotice, setSavedNotice] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [attFilter, setAttFilter] = useState<string>('all');
  const [monitorPeriod, setMonitorPeriod] = useState<GradingPeriodKey>(
    () => school.activeGradingPeriod || getDefaultGradingPeriod(school.semester)
  );
  const [npsnDraft, setNpsnDraft] = useState<string>(school.npsn || '');
  const [levelDraft, setLevelDraft] = useState<EducationLevel>(
    school.educationLevel || inferEducationLevelFromName(school.name)
  );

  useEffect(() => {
    setNpsnDraft(school.npsn || '');
    setLevelDraft(school.educationLevel || inferEducationLevelFromName(school.name));
  }, [school.id, school.npsn, school.educationLevel, school.name]);

  const flash = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(''), 3800);
  };

  const handleSaveNpsnAndLevel = () => {
    const cleanNpsn = npsnDraft.trim();
    if (cleanNpsn.length < 5) {
      flash('Masukkan NPSN minimal 5 karakter sebagai ID Key sekolah.');
      return;
    }
    const nextKey = buildCanonicalSchoolIdFromNpsn(cleanNpsn);
    onUpdateSchoolHeader({
      npsn: cleanNpsn,
      educationLevel: levelDraft,
      schoolCode: school.schoolCode?.trim() || cleanNpsn,
    });
    flash(
      `Identitas Jenjang ${levelDraft} & ID Key NPSN (${nextKey}) berhasil diselaraskan untuk seluruh data sekolah.`
    );
  };

  // School-scoped slices
  const schoolTeachers = useMemo(
    () => teachers.filter((t) => t.role === 'guru' && t.schoolId === school.id),
    [teachers, school.id]
  );
  const schoolClassrooms = useMemo(
    () => classrooms.filter((c) => c.schoolId === school.id),
    [classrooms, school.id]
  );
  const schoolDocuments = useMemo(
    () => documents.filter((d) => d.schoolId === school.id),
    [documents, school.id]
  );
  const schoolJournals = useMemo(
    () => journals.filter((j) => j.schoolId === school.id),
    [journals, school.id]
  );
  const schoolExams = useMemo(
    () => exams.filter((e) => e.schoolId === school.id),
    [exams, school.id]
  );
  const schoolAttempts = useMemo(
    () => attempts.filter((a) => a.schoolId === school.id),
    [attempts, school.id]
  );

  // Flattened student rows enriched with class & average score
  const schoolStudentRows = useMemo(() => {
    const rows: Array<{
      id: string;
      classroomId: string;
      subject: string;
      kktp: number;
      name: string;
      nisn: string;
      rombel: string;
      attendance: string;
      checkInTime?: string;
      checkOutTime?: string;
      attitude: string;
      parentName: string;
      parentPhone: string;
      avgScore: number;
      passed: boolean;
      reportDesc: string;
    }> = [];

    for (const cls of schoolClassrooms) {
      for (const stu of cls.students) {
        const avg = calculateStudentAverage(stu, cls.tpList);
        rows.push({
          id: `${cls.id}-${stu.id}`,
          classroomId: cls.id,
          subject: cls.subject,
          kktp: cls.kktp,
          name: stu.name,
          nisn: stu.nisn,
          rombel: stu.rombel,
          attendance: stu.attendance,
          checkInTime: stu.checkInTime,
          checkOutTime: stu.checkOutTime,
          attitude: stu.attitude || 'Baik',
          parentName: stu.parentName || '-',
          parentPhone: stu.parentPhone || '-',
          avgScore: avg,
          passed: avg >= cls.kktp,
          reportDesc: generateReportDescription(stu, cls.tpList, cls.kktp),
        });
      }
    }
    return rows;
  }, [schoolClassrooms]);

  const filteredStudents = useMemo(() => {
    return schoolStudentRows.filter((s) => {
      if (attFilter !== 'all' && s.attendance !== attFilter) return false;
      if (studentSearch.trim()) {
        const q = studentSearch.toLowerCase();
        return (
          s.name.toLowerCase().includes(q) ||
          s.nisn.toLowerCase().includes(q) ||
          s.rombel.toLowerCase().includes(q) ||
          s.subject.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [schoolStudentRows, attFilter, studentSearch]);

  // Executive KPIs
  const avgSchoolScore = useMemo(() => {
    if (schoolStudentRows.length === 0) return 0;
    return Math.round(
      schoolStudentRows.reduce((acc, s) => acc + s.avgScore, 0) / schoolStudentRows.length
    );
  }, [schoolStudentRows]);

  const kktpPassPct = useMemo(() => {
    if (schoolStudentRows.length === 0) return 0;
    const passed = schoolStudentRows.filter((s) => s.passed).length;
    return Math.round((passed / schoolStudentRows.length) * 100);
  }, [schoolStudentRows]);

  const attendancePct = useMemo(() => {
    if (schoolStudentRows.length === 0) return 0;
    const hadir = schoolStudentRows.filter((s) => s.attendance === 'H').length;
    return Math.round((hadir / schoolStudentRows.length) * 100);
  }, [schoolStudentRows]);

  const avgTeacherReadiness = useMemo(() => {
    if (schoolClassrooms.length === 0) return 0;
    const sum = schoolClassrooms.reduce(
      (acc, c) => acc + calculateSupervisionReadiness(c, schoolDocuments, schoolExams).percentage,
      0
    );
    return Math.round(sum / schoolClassrooms.length);
  }, [schoolClassrooms, schoolDocuments, schoolExams]);

  const attendancePieData = useMemo(() => {
    const counts = {
      Hadir: schoolStudentRows.filter((s) => s.attendance === 'H').length,
      Sakit: schoolStudentRows.filter((s) => s.attendance === 'S').length,
      Izin: schoolStudentRows.filter((s) => s.attendance === 'I').length,
      Alpa: schoolStudentRows.filter((s) => s.attendance === 'A').length,
      'Belum Scan': schoolStudentRows.filter((s) => s.attendance === 'BELUM').length,
    };
    return Object.entries(counts)
      .filter(([, v]) => v > 0)
      .map(([name, value]) => ({ name, value }));
  }, [schoolStudentRows]);

  const studentScoreChartData = useMemo(
    () =>
      schoolStudentRows.slice(0, 12).map((s) => ({
        name: s.name.split(' ')[0],
        nilai: s.avgScore,
        kktp: s.kktp,
      })),
    [schoolStudentRows]
  );

  const schoolSubmissionSummary = useMemo(
    () =>
      buildSchoolSubmissionSummary(
        schoolClassrooms,
        extracurriculars.filter((e) => e.schoolId === school.id),
        monitorPeriod
      ),
    [schoolClassrooms, extracurriculars, school.id, monitorPeriod]
  );

  // Download Handlers scoped to Principal's School
  const handleDownloadSchoolTeachersWord = () => {
    const sampleClass = schoolClassrooms[0] || {
      subject: 'Semua Mata Pelajaran',
      activeRombel: 'Semua Rombel',
      fase: 'Semua Fase',
      academicYear: school.academicYear,
      semester: school.semester,
    };
    const teacherRows = schoolTeachers
      .map((t) => {
        const cls = schoolClassrooms.find((c) => c.ownerId === t.uid);
        const readiness = cls
          ? calculateSupervisionReadiness(cls, schoolDocuments, schoolExams)
          : { percentage: 0, completedCount: 0, totalCount: 7 };
        const sup = supervisionNotes.find((n) => n.teacherUid === t.uid);
        const docCount = schoolDocuments.filter((d) => d.ownerId === t.uid).length;
        const examCount = schoolExams.filter((e) => e.ownerId === t.uid).length;
        return `<tr>
          <td>${escapeHtml(t.displayName)}</td>
          <td>${escapeHtml(t.nipOrNisn)}</td>
          <td>${escapeHtml(t.subject)}</td>
          <td>${docCount} dok / ${examCount} soal</td>
          <td><strong>${readiness.percentage}%</strong> (${readiness.completedCount}/${readiness.totalCount})</td>
          <td>${escapeHtml(sup?.status || 'Menunggu')}</td>
        </tr>`;
      })
      .join('');

    const docSections = schoolDocuments
      .map(
        (d) =>
          `<div style="margin-top:14px;border-top:1px solid #ccc;padding-top:8px;">
            <h4>${escapeHtml(d.title)} (${escapeHtml(d.docType.toUpperCase())} · ${escapeHtml(d.updatedAt)})</h4>
            <p>${escapeHtml(d.content.slice(0, 600))}${d.content.length > 600 ? '...' : ''}</p>
          </div>`
      )
      .join('');

    const bodyHtml = `<h3>Rekap Kelengkapan Administrasi Guru (${schoolTeachers.length} Guru)</h3>
      <table class="grid">
        <thead><tr><th>Nama Guru</th><th>NIP</th><th>Mapel</th><th>Perangkat</th><th>Kesiapan</th><th>Supervisi</th></tr></thead>
        <tbody>${teacherRows}</tbody>
      </table>
      <h3>Ringkasan Dokumen Perangkat Ajar Sekolah (${schoolDocuments.length} Dokumen)</h3>
      ${docSections || '<p>Belum ada dokumen perangkat ajar tersimpan.</p>'}`;

    const html = buildWordExportHtml(
      school,
      sampleClass as Classroom,
      `REKAP ADMINISTRASI GURU — ${school.name.toUpperCase()}`,
      bodyHtml
    );
    triggerFileDownload(
      `Administrasi_Guru_${school.schoolCode}_${new Date().toISOString().slice(0, 10)}.doc`,
      html,
      'application/msword;charset=utf-8'
    );
    flash(`Rekap Administrasi Guru ${school.name} (.doc) berhasil diunduh.`);
  };

  const handleDownloadTeacherBundle = (teacher: UserProfile) => {
    const cls = schoolClassrooms.find((c) => c.ownerId === teacher.uid) || schoolClassrooms[0];
    if (!cls) return;
    const tDocs = schoolDocuments.filter((d) => d.ownerId === teacher.uid);
    const bodyHtml = [
      `<h3>Identitas Guru: ${escapeHtml(teacher.displayName)} (NIP ${escapeHtml(teacher.nipOrNisn)})</h3>`,
      `<p><strong>Capaian Pembelajaran:</strong> ${escapeHtml(cls.cpText)}</p>`,
      ...tDocs.map(
        (d) =>
          `<hr/><h4>${escapeHtml(d.title)}</h4>${d.content
            .split('\n')
            .map((l) => `<p>${escapeHtml(l)}</p>`)
            .join('')}`
      ),
    ].join('');

    const html = buildWordExportHtml(
      school,
      cls,
      `BERKAS SUPERVISI — ${teacher.displayName.toUpperCase()}`,
      bodyHtml
    );
    triggerFileDownload(
      `Berkas_${teacher.username}_${school.schoolCode}.doc`,
      html,
      'application/msword;charset=utf-8'
    );
    flash(`Berkas administrasi ${teacher.displayName} (.doc) berhasil diunduh.`);
  };

  const handleDownloadSchoolStudentsCsv = () => {
    const headers = [
      'NISN',
      'Nama Siswa',
      'Rombel',
      'Mata Pelajaran',
      'Status Kehadiran',
      'Jam Masuk QR',
      'Jam Pulang',
      'Sikap',
      'Nilai Rata-rata',
      'Ketuntasan KKTP',
      'Wali Murid',
      'No WA Wali',
      'Deskripsi Rapor',
    ];
    const rows = schoolStudentRows.map((s) => [
      s.nisn,
      `"${s.name.replace(/"/g, '""')}"`,
      s.rombel,
      `"${s.subject}"`,
      s.attendance,
      s.checkInTime || '-',
      s.checkOutTime || '-',
      `"${s.attitude}"`,
      String(s.avgScore),
      s.passed ? 'Tuntas' : 'Perlu Bimbingan',
      `"${s.parentName.replace(/"/g, '""')}"`,
      s.parentPhone,
      `"${s.reportDesc.replace(/"/g, '""')}"`,
    ]);
    triggerFileDownload(
      `Data_Siswa_Lengkap_${school.schoolCode}_${new Date().toISOString().slice(0, 10)}.csv`,
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n'),
      'text/csv;charset=utf-8'
    );
    flash(`Data lengkap ${schoolStudentRows.length} siswa ${school.name} (.csv) berhasil diunduh.`);
  };

  const handleDownloadSchoolStudentsWord = () => {
    const sampleClass = schoolClassrooms[0] || {
      subject: 'Rekap Sekolah',
      activeRombel: 'Semua Rombel',
      fase: '-',
      academicYear: school.academicYear,
      semester: school.semester,
    };
    const rowsHtml = schoolStudentRows
      .map(
        (s) =>
          `<tr><td>${escapeHtml(s.nisn)}</td><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.rombel)}</td><td>${escapeHtml(s.attendance)}${s.checkInTime ? ` (${escapeHtml(s.checkInTime)})` : ''}</td><td>${escapeHtml(s.attitude)}</td><td><strong>${s.avgScore}</strong></td><td>${s.passed ? 'Tuntas' : 'Bimbingan'}</td></tr>`
      )
      .join('');
    const html = buildWordExportHtml(
      school,
      sampleClass as Classroom,
      `LAPORAN KEHADIRAN, SIKAP & NILAI SISWA — ${school.name.toUpperCase()}`,
      `<p>Total Siswa: ${schoolStudentRows.length} · Rata-rata Nilai Sekolah: <strong>${avgSchoolScore}</strong> · Ketuntasan KKTP: <strong>${kktpPassPct}%</strong> · Kehadiran Hari Ini: <strong>${attendancePct}%</strong></p>
      <table class="grid"><thead><tr><th>NISN</th><th>Nama Siswa</th><th>Rombel</th><th>Kehadiran</th><th>Sikap</th><th>Rata-rata</th><th>Status</th></tr></thead><tbody>${rowsHtml}</tbody></table>`
    );
    triggerFileDownload(
      `Laporan_Siswa_${school.schoolCode}_${new Date().toISOString().slice(0, 10)}.doc`,
      html,
      'application/msword;charset=utf-8'
    );
    flash(`Laporan Siswa Word (.doc) untuk ${school.name} berhasil diunduh.`);
  };

  const handleDownloadSchoolCbtJournalsCsv = () => {
    const headers = ['Jenis', 'Tanggal', 'Judul / Materi', 'Subjek / Siswa', 'Ringkasan'];
    const rows = [
      ...schoolJournals.map((j) => [
        'Jurnal Mengajar',
        j.date,
        `"${j.topic.replace(/"/g, '""')}"`,
        `"${j.rombel}"`,
        `"H:${j.hadirCount} S:${j.sakitCount} I:${j.izinCount} A:${j.alpaCount} — ${j.activity.replace(/"/g, '""')}"`,
      ]),
      ...schoolAttempts.map((a) => [
        'Hasil Ujian CBT',
        a.submittedAt,
        `"${a.examTitle.replace(/"/g, '""')}"`,
        `"${a.studentName} (${a.studentClass})"`,
        `"Skor ${a.score} (${a.correctCount}/${a.totalQuestions} benar)"`,
      ]),
    ];
    triggerFileDownload(
      `Jurnal_dan_CBT_${school.schoolCode}_${new Date().toISOString().slice(0, 10)}.csv`,
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n'),
      'text/csv;charset=utf-8'
    );
    flash('Rekap Jurnal Mengajar & Hasil CBT Sekolah (.csv) berhasil diunduh.');
  };

  const handleDownloadSchoolBackupJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      exportedBy: user.displayName,
      school,
      kpis: {
        teacherCount: schoolTeachers.length,
        studentCount: schoolStudentRows.length,
        avgSchoolScore,
        kktpPassPct,
        attendancePct,
        avgTeacherReadiness,
      },
      teachers: schoolTeachers,
      classrooms: schoolClassrooms,
      documents: schoolDocuments,
      journals: schoolJournals,
      exams: schoolExams,
      attempts: schoolAttempts,
      supervisionNotes: supervisionNotes.filter((n) => n.schoolId === school.id),
    };
    triggerFileDownload(
      `Arsip_Lengkap_${school.schoolCode}_${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    flash(`Arsip lengkap data ${school.name} (.json) berhasil diunduh.`);
  };

  const handleSaveStatus = (teacher: UserProfile, status: SupervisionNote['status']) => {
    const existing = supervisionNotes.find((n) => n.teacherUid === teacher.uid);
    const noteText =
      noteDrafts[teacher.uid] ??
      existing?.note ??
      'Perangkat pembelajaran telah diperiksa oleh Kepala Sekolah.';
    onSaveSupervisionNote({
      id: existing?.id || `sup-${Date.now()}`,
      schoolId: school.id,
      teacherUid: teacher.uid,
      teacherName: teacher.displayName,
      reviewerName: user.displayName,
      status,
      note: noteText,
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    flash(`Status supervisi untuk ${teacher.displayName} diperbarui menjadi "${status}".`);
  };

  return (
    <div className="space-y-6">
      {savedNotice && (
        <div
          role="status"
          className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* TAB 1: BRIGHT BOTANICAL EXECUTIVE SCHOOL OVERVIEW (Reference-Matched) */}
      {activeTab === 'overview' && (
        <div className="space-y-3.5">
          {/* ROW 1: FULL-WIDTH BRIGHT SAGE HERO BANNER */}
          <section
            data-testid="principal-eco-hero"
            aria-label={`Ringkasan Eksekutif ${school.name}`}
            className="eco-hero-banner relative rounded-[24px] p-4 sm:p-5 overflow-hidden"
          >
            {/* Hero Top Bar */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 mb-2.5">
              <div className="flex items-center gap-2 text-xs font-medium text-[#4a5b50]">
                <BarChart3 className="w-3.5 h-3.5 text-[#365314]" />
                <span>Dashboard Kepala Sekolah</span>
                <span aria-hidden="true">·</span>
                <span>{user.displayName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[#3f6212]">NPSN {school.npsn}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onNavigateTab?.('students');
                  }}
                  className="relative"
                >
                  <Search className="w-3.5 h-3.5 text-[#75847a] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Cari nama siswa..."
                    aria-label="Cari nama siswa"
                    className="w-44 sm:w-52 pl-8 pr-3 py-1.5 rounded-full bg-white/95 border border-white text-xs text-[#18201b] placeholder:text-[#86948a] shadow-xs focus:outline-none focus:ring-2 focus:ring-[#8fd13b]"
                  />
                </form>
                <button
                  type="button"
                  onClick={handleDownloadSchoolTeachersWord}
                  className="vista-btn-primary px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#a3e635]" />
                  <span>Admin Guru (.doc)</span>
                </button>
              </div>
            </div>

            {/* Hero Body: Left Title & 2 Frosted Glass Cards | Center Isometric Campus | Bottom-Right Dual Metric */}
            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              <div className="lg:col-span-5 space-y-3">
                <div className="space-y-0.5">
                  <h1 className="font-display text-xl sm:text-[26px] font-extrabold text-[#162019] tracking-tight leading-[1.12] uppercase">
                    Supervisi Mutu
                    <br />
                    {school.name}
                  </h1>
                  <p className="text-xs text-[#4e5f54] max-w-sm">
                    Pantau kelengkapan administrasi guru, presensi QR harian, capaian nilai siswa, dan unduh arsip sekolah.
                  </p>
                </div>

                {/* 2 Frosted Glass Mini Cards */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('supervision')}
                    className="eco-glass-tile rounded-2xl p-3 text-left space-y-2 hover:bg-white/80 transition-colors cursor-pointer group"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#3f4e45] leading-tight">
                        Kesiapan Admin Guru
                      </span>
                      <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center text-[#18201b] shadow-2xs group-hover:translate-x-0.5 transition-transform shrink-0">
                        <ArrowUpRight className="w-3 h-3" />
                      </span>
                    </div>
                    <p className="font-display text-xl font-extrabold text-[#162019] tabular-nums leading-none">
                      {avgTeacherReadiness}%
                    </p>
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-[#1e2420] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#92d63b]"
                          style={{ width: `${Math.max(15, Math.min(100, avgTeacherReadiness))}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] text-[#607065]">
                        <span>{schoolTeachers.length} guru</span>
                        <span>{schoolDocuments.length} dok</span>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('students')}
                    className="eco-glass-tile rounded-2xl p-3 text-left space-y-2 hover:bg-white/80 transition-colors cursor-pointer group"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#3f4e45] leading-tight">
                        Ketuntasan KKTP
                      </span>
                      <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center text-[#18201b] shadow-2xs group-hover:translate-x-0.5 transition-transform shrink-0">
                        <ArrowUpRight className="w-3 h-3" />
                      </span>
                    </div>
                    <p className="font-display text-xl font-extrabold text-[#162019] tabular-nums leading-none">
                      {kktpPassPct}%
                    </p>
                    <svg viewBox="0 0 120 22" className="w-full h-5" aria-hidden="true">
                      <polyline
                        fill="none"
                        stroke="#84cc16"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points="2,16 24,12 44,17 64,7 84,10 102,4 118,8"
                      />
                      <polyline
                        fill="none"
                        stroke="#1e2420"
                        strokeWidth="1.2"
                        strokeOpacity="0.35"
                        points="2,20 36,18 70,16 118,14"
                      />
                    </svg>
                  </button>
                </div>
              </div>

              {/* Centerpiece 3D Isometric School Campus */}
              <div className="lg:col-span-4 flex items-center justify-center">
                <IsometricCampusIllustration className="w-full max-w-[270px] h-auto drop-shadow-sm" />
              </div>

              {/* Right Bottom Frosted Dual Readout */}
              <div className="lg:col-span-3 flex flex-col justify-end lg:self-end gap-2">
                <div className="eco-glass-tile rounded-2xl p-3.5 grid grid-cols-2 gap-3 divide-x divide-[#18201b]/10">
                  <div>
                    <p className="font-display text-xl font-extrabold text-[#162019] tabular-nums leading-none">
                      {avgSchoolScore}
                      <span className="text-xs font-semibold text-[#526258] ml-0.5">pt</span>
                    </p>
                    <p className="text-[10px] font-semibold tracking-wide text-[#526258] uppercase mt-1">
                      Rata Nilai
                    </p>
                  </div>
                  <div className="pl-3">
                    <p className="font-display text-xl font-extrabold text-[#162019] tabular-nums leading-none">
                      {attendancePct}
                      <span className="text-xs font-semibold text-[#4d7c0f] ml-0.5">%</span>
                    </p>
                    <p className="text-[10px] font-semibold tracking-wide text-[#526258] uppercase mt-1">
                      Hadir QR
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ROW 2: 12-COLUMN ASYMMETRIC BENTO */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-stretch">
            {/* LEFT 7 COLS: 3 Crisp White KPI Strip Cards + Lollipop Student Score Chart */}
            <div className="xl:col-span-7 flex flex-col gap-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="vista-panel rounded-[18px] p-3 flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-[#f1f5f2] text-[#3f4e45] flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-display text-xl font-extrabold text-[#18201b] tabular-nums">
                        {schoolTeachers.length}
                      </span>
                      <span className="text-[10px] font-semibold text-[#4d7c0f]">
                        {schoolDocuments.length} dok
                      </span>
                    </div>
                    <p className="text-xs text-[#6f7d74] truncate">Guru Binaan</p>
                  </div>
                </div>

                <div className="vista-panel rounded-[18px] p-3 flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-[#f1f5f2] text-[#3f4e45] flex items-center justify-center shrink-0">
                    <GraduationCap className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-display text-xl font-extrabold text-[#18201b] tabular-nums">
                        {schoolStudentRows.filter((s) => s.attendance === 'H').length}/{schoolStudentRows.length}
                      </span>
                      <span className="text-[10px] font-semibold text-[#4d7c0f]">
                        {attendancePct}%
                      </span>
                    </div>
                    <p className="text-xs text-[#6f7d74] truncate">Siswa Hadir QR</p>
                  </div>
                </div>

                <div className="vista-panel rounded-[18px] p-3 flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-[#f1f5f2] text-[#3f4e45] flex items-center justify-center shrink-0">
                    <ClipboardCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-display text-xl font-extrabold text-[#18201b] tabular-nums">
                        {schoolJournals.length + schoolExams.length}
                      </span>
                      <span className="text-[10px] font-semibold text-[#5b6a60]">
                        {schoolAttempts.length} CBT
                      </span>
                    </div>
                    <p className="text-xs text-[#6f7d74] truncate">Jurnal &amp; CBT</p>
                  </div>
                </div>
              </div>

              {/* Lollipop Student Score Chart */}
              <div className="flex-1">
                <LollipopMetricChart
                  testId="principal-scores-chart"
                  title="Capaian Nilai Siswa vs KKTP Sekolah"
                  subtitle={`Perbandingan rata-rata nilai formatif & sumatif siswa di ${school.name}.`}
                  actionLabel="Monitoring Siswa >"
                  onAction={() => onNavigateTab?.('students')}
                  data={studentScoreChartData.map((d) => ({
                    label: d.name,
                    value: d.nilai,
                    target: d.kktp,
                  }))}
                />
              </div>
            </div>

            {/* RIGHT 5 COLS: 2 Compact Visual Bento Cards + Stacked Block Bar Chart */}
            <div className="xl:col-span-5 flex flex-col gap-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Card A: Readiness Island */}
                <div className="vista-panel rounded-[22px] p-3.5 flex flex-col justify-between gap-1.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-bold text-sm text-[#18201b]">
                      Kesiapan Sekolah
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigateTab?.('supervision')}
                      aria-label="Buka supervisi guru"
                      className="text-xs font-semibold text-[#5d6b62] hover:text-[#18201b] cursor-pointer"
                    >
                      ···
                    </button>
                  </div>
                  <MiniEcosystemIslandSvg
                    labelTop="Kop & RPP"
                    labelLeft="Presensi QR"
                    labelRight="Ujian CBT"
                  />
                  <div className="flex items-center justify-between text-xs pt-1.5 border-t border-[#edf2ee]">
                    <span className="text-[#6f7d74]">Supervisi</span>
                    <span className="font-semibold text-[#3f6212] inline-flex items-center gap-1.5">
                      <span>Siap</span>
                      <span className="w-6 h-3 rounded-full bg-[#92d63b] inline-block" />
                    </span>
                  </div>
                </div>

                {/* Card B: Deep Botanical QR Attendance Summary + Quick CSV Export */}
                <div className="vista-panel rounded-[22px] p-3.5 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between gap-1">
                    <h3 className="font-display font-bold text-sm text-[#18201b] truncate">
                      Presensi QR
                    </h3>
                    <button
                      type="button"
                      onClick={handleDownloadSchoolStudentsCsv}
                      className="px-2 py-0.5 rounded-full border border-[#dce4de] bg-[#f7faf8] text-[10px] font-semibold text-[#1e2420] cursor-pointer whitespace-nowrap"
                    >
                      CSV &gt;
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('downloads')}
                    data-testid="principal-attendance-chart"
                    className="relative flex-1 min-h-[116px] rounded-2xl overflow-hidden text-left p-3 flex flex-col justify-end cursor-pointer"
                    style={{
                      background:
                        'linear-gradient(150deg, #526451 0%, #3d4d3c 55%, #2f3c2f 100%)',
                    }}
                  >
                    <svg
                      viewBox="0 0 180 96"
                      className="absolute inset-0 w-full h-full opacity-90 pointer-events-none"
                      aria-hidden="true"
                    >
                      <path
                        d="M16,38 C32,20 56,22 68,36 C78,48 64,58 44,54 C28,50 10,48 16,38 Z"
                        fill="#8fd13b"
                        opacity="0.72"
                      />
                      <path
                        d="M78,24 C98,14 128,18 140,32 C148,44 134,56 112,50 C94,46 68,36 78,24 Z"
                        fill="#a3e635"
                        opacity="0.88"
                      />
                      <circle cx="106" cy="34" r="3" fill="#ffffff" />
                      <circle cx="46" cy="40" r="2.5" fill="#d9f99d" />
                    </svg>
                    <div className="relative z-10 rounded-xl bg-white/15 backdrop-blur-md border border-white/25 px-2.5 py-2 space-y-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-semibold text-white">Kehadiran</span>
                        <span className="font-mono text-sm font-bold text-[#d9f99d] tabular-nums">
                          {attendancePct}%
                        </span>
                      </div>
                      <p className="text-[10px] text-white/90 leading-snug">
                        {ATT_LABELS_ORDER.map((lbl) => {
                          const found = attendancePieData.find((p) => p.name === lbl);
                          if (!found) return null;
                          const shortLbl = lbl === 'Belum Scan' ? 'Belum' : lbl;
                          return `${shortLbl} ${found.value}`;
                        })
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Stacked Block Chart: Nilai vs KKTP per Siswa */}
              <div className="flex-1">
                <StackedBlockBarChart
                  title="Efisiensi Capaian vs Target KKTP"
                  subtitle="Perbandingan target KKTP, nilai siswa, dan ruang pengayaan."
                  legend={['Target KKTP', 'Nilai Siswa', 'Ruang Tumbuh']}
                  actionLabel="Unduh Arsip >"
                  onAction={() => onNavigateTab?.('downloads')}
                  items={studentScoreChartData.slice(0, 7).map((d) => ({
                    label: d.name,
                    dark: d.kktp,
                    lime: d.nilai,
                    light: Math.max(15, 100 - d.nilai),
                  }))}
                />
              </div>
            </div>
          </div>

          {/* School-wide Grade Finalization Monitor (Guru Mapel & Eskul -> Wali Kelas) */}
          <div
            data-testid="principal-submission-monitor"
            className="vista-panel rounded-2xl p-4 space-y-3 border border-[#cde6ad] bg-[#f7fbf2]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-sm text-[#18201b] flex items-center gap-1.5">
                  <ClipboardCheck className="w-4 h-4 text-[#4d7c0f]" />
                  <span>Pantauan Finalisasi Setoran Nilai (Guru Mapel &amp; Eskul)</span>
                </h2>
                <p className="text-[11px] text-[#4b5d51]">
                  {schoolSubmissionSummary.submittedCount} dari {schoolSubmissionSummary.totalTracked} target setoran telah difinalisasi ke Wali Kelas ({schoolSubmissionSummary.completionPercent}%).
                </p>
              </div>
              <select
                aria-label="Periode pantauan setoran nilai sekolah"
                value={monitorPeriod}
                onChange={(e) => setMonitorPeriod(e.target.value as GradingPeriodKey)}
                className="vista-input px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white"
              >
                {GRADING_PERIOD_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="h-2 w-full rounded-full bg-white border border-[#d6e9be] overflow-hidden">
              <div
                className="h-full bg-[#65a30d] transition-all"
                style={{ width: `${schoolSubmissionSummary.completionPercent}%` }}
              />
            </div>
            {schoolSubmissionSummary.pendingItems.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-semibold text-amber-900">Menunggu finalisasi:</span>
                {schoolSubmissionSummary.pendingItems.slice(0, 6).map((p) => (
                  <span
                    key={p.id}
                    className="px-2 py-0.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-medium"
                  >
                    {p.label} ({p.rombel})
                  </span>
                ))}
                {schoolSubmissionSummary.pendingItems.length > 6 && (
                  <span className="text-slate-500">
                    +{schoolSubmissionSummary.pendingItems.length - 6} lainnya
                  </span>
                )}
              </div>
            ) : (
              <p className="text-xs font-semibold text-emerald-800">
                Seluruh setoran nilai Guru Mapel &amp; Eskul periode ini sudah terfinalisasi.
              </p>
            )}
          </div>

          {/* Latest Journals & CBT Results Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="vista-panel rounded-xl p-4 space-y-2.5">
              <h2 className="font-display font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-sky-700" />
                <span>Jurnal Mengajar Terbaru ({schoolJournals.length})</span>
              </h2>
              <div className="divide-y divide-slate-200">
                {schoolJournals.slice(0, 4).map((j) => (
                  <div key={j.id} className="py-2 text-xs space-y-0.5">
                    <div className="flex items-center justify-between text-slate-500 font-mono">
                      <span>{j.date} · {j.rombel}</span>
                      <span>H:{j.hadirCount} S:{j.sakitCount} I:{j.izinCount} A:{j.alpaCount}</span>
                    </div>
                    <p className="font-semibold text-slate-900">{j.topic}</p>
                    <p className="text-slate-600 truncate">{j.activity}</p>
                  </div>
                ))}
                {schoolJournals.length === 0 && (
                  <p className="text-xs text-slate-500 py-3">Belum ada jurnal mengajar tercatat.</p>
                )}
              </div>
            </div>

            <div className="vista-panel rounded-xl p-4 space-y-2.5">
              <h2 className="font-display font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <GraduationCap className="w-4 h-4 text-emerald-700" />
                <span>Hasil Ujian CBT Masuk ({schoolAttempts.length})</span>
              </h2>
              <div className="divide-y divide-slate-200">
                {schoolAttempts.slice(0, 4).map((a) => (
                  <div key={a.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {a.studentName} ({a.studentClass})
                      </p>
                      <p className="text-slate-500 truncate">{a.examTitle}</p>
                    </div>
                    <span className="font-mono font-bold text-sm text-emerald-700 shrink-0">
                      {a.score}
                    </span>
                  </div>
                ))}
                {schoolAttempts.length === 0 && (
                  <p className="text-xs text-slate-500 py-3">Belum ada lembar jawaban CBT masuk.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SUPERVISI GURU */}
      {activeTab === 'supervision' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <p className="text-xs font-semibold text-emerald-700">
                Supervisi Akademik · {school.name}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-0.5">
                Monitoring &amp; Validasi Administrasi Guru
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Periksa 7 komponen perangkat ajar setiap guru, berikan umpan balik supervisi, dan unduh berkas guru dalam format Word.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadSchoolTeachersWord}
              className="vista-btn-secondary px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Rekap Semua Guru (.doc)</span>
            </button>
          </div>

          <div className="space-y-4">
            {schoolTeachers.map((teacher) => {
              const cls = schoolClassrooms.find((c) => c.ownerId === teacher.uid);
              const readiness = cls
                ? calculateSupervisionReadiness(cls, schoolDocuments, schoolExams)
                : { percentage: 0, completedCount: 0, totalCount: 7, items: [] };
              const supNote = supervisionNotes.find((n) => n.teacherUid === teacher.uid);

              return (
                <div key={teacher.uid} className="vista-panel rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display font-bold text-base text-slate-900">
                        {teacher.displayName}{' '}
                        <span className="font-mono text-xs font-normal text-sky-800">
                          (@{teacher.username})
                        </span>
                      </h2>
                      <p className="text-xs text-slate-600">
                        {teacher.subject} · NIP {teacher.nipOrNisn} · Status Supervisi:{' '}
                        <strong className="text-sky-800">{supNote?.status || 'Menunggu'}</strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="text-xs text-slate-500">Kesiapan Berkas</p>
                        <p className="font-mono text-xl font-bold text-emerald-700 tabular-nums">
                          {readiness.percentage}% ({readiness.completedCount}/{readiness.totalCount})
                        </p>
                      </div>
                      {cls && (
                        <button
                          type="button"
                          onClick={() => handleDownloadTeacherBundle(teacher)}
                          className="vista-btn-secondary px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Unduh Berkas</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {readiness.items.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                      {readiness.items.map((it) => (
                        <div
                          key={it.key}
                          className={`px-2.5 py-2 rounded border text-xs flex items-center gap-1.5 ${
                            it.ready
                              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                              : 'bg-slate-50 border-slate-200 text-slate-500'
                          }`}
                        >
                          <Check
                            className={`w-3.5 h-3.5 shrink-0 ${
                              it.ready ? 'text-emerald-700' : 'text-slate-300'
                            }`}
                          />
                          <span className="truncate font-medium">{it.label}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2">
                    <label
                      htmlFor={`sup-note-${teacher.uid}`}
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Catatan Pembinaan &amp; Supervisi Kepala Sekolah
                    </label>
                    <textarea
                      id={`sup-note-${teacher.uid}`}
                      rows={2}
                      value={noteDrafts[teacher.uid] ?? supNote?.note ?? ''}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({ ...prev, [teacher.uid]: e.target.value }))
                      }
                      placeholder="Tuliskan umpan balik supervisi perangkat ajar..."
                      className="vista-input w-full p-2.5 rounded-md text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveStatus(teacher, 'Perlu Revisi')}
                      className="vista-btn-secondary px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer"
                    >
                      Minta Revisi
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveStatus(teacher, 'Disetujui')}
                      className="vista-btn-emerald px-4 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>Setujui Berkas Supervisi</span>
                    </button>
                  </div>
                </div>
              );
            })}
            {schoolTeachers.length === 0 && (
              <div className="vista-panel rounded-xl p-8 text-center text-sm text-slate-500">
                Belum ada akun guru terdaftar di {school.name}.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DATA & MONITORING SISWA SEKOLAH */}
      {activeTab === 'students' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                Data Siswa, Presensi QR &amp; Nilai — {school.name}
              </h1>
              <p className="text-sm text-slate-600 mt-0.5">
                Pantau kehadiran QR harian, sikap, nilai rata-rata, dan kontak wali murid seluruh peserta didik sekolah.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadSchoolStudentsCsv}
                className="vista-btn-emerald px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Unduh Excel/CSV Siswa</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadSchoolStudentsWord}
                className="vista-btn-secondary px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh Laporan Word (.doc)</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Cari siswa sekolah"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Cari nama siswa, NISN, rombel, atau mapel..."
                className="vista-input w-full pl-9 pr-3 py-2 rounded-md text-sm"
              />
            </div>
            <select
              aria-label="Filter status kehadiran siswa"
              value={attFilter}
              onChange={(e) => setAttFilter(e.target.value)}
              className="vista-input px-3 py-2 rounded-md text-sm"
            >
              <option value="all">Semua Kehadiran ({schoolStudentRows.length})</option>
              <option value="H">Hadir (H)</option>
              <option value="S">Sakit (S)</option>
              <option value="I">Izin (I)</option>
              <option value="A">Alpa (A)</option>
              <option value="BELUM">Belum Scan QR</option>
            </select>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-x-auto bg-white">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left py-2.5 px-4 font-semibold">Siswa &amp; NISN</th>
                  <th className="text-left py-2.5 px-4 font-semibold">Rombel / Mapel</th>
                  <th className="text-left py-2.5 px-4 font-semibold">Kehadiran &amp; Jam</th>
                  <th className="text-left py-2.5 px-4 font-semibold">Sikap</th>
                  <th className="text-right py-2.5 px-4 font-semibold">Rata-rata</th>
                  <th className="text-left py-2.5 px-4 font-semibold">Wali Murid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((stu) => (
                  <tr key={stu.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-slate-900">{stu.name}</p>
                      <p className="font-mono text-xs text-slate-500">NISN {stu.nisn}</p>
                    </td>
                    <td className="py-2.5 px-4 text-xs">
                      <p className="font-semibold text-slate-800">{stu.rombel}</p>
                      <p className="text-slate-500">{stu.subject}</p>
                    </td>
                    <td className="py-2.5 px-4 text-xs">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-semibold ${
                          stu.attendance === 'H'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : stu.attendance === 'A'
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : stu.attendance === 'BELUM'
                                ? 'bg-slate-100 text-slate-600 border border-slate-200'
                                : 'bg-sky-50 text-sky-800 border border-sky-200'
                        }`}
                      >
                        {stu.attendance === 'H'
                          ? `Hadir${stu.checkInTime ? ` · ${stu.checkInTime}` : ''}`
                          : stu.attendance === 'S'
                            ? 'Sakit'
                            : stu.attendance === 'I'
                              ? 'Izin'
                              : stu.attendance === 'A'
                                ? 'Alpa'
                                : 'Belum Scan'}
                      </span>
                      {stu.checkOutTime && (
                        <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                          Pulang: {stu.checkOutTime}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">{stu.attitude}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums">
                      <span className={stu.passed ? 'text-sky-800' : 'text-amber-700'}>
                        {stu.avgScore}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">
                      <div>{stu.parentName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{stu.parentPhone}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: PUSAT UNDUH DATA SEKOLAH */}
      {activeTab === 'downloads' && (
        <div className="space-y-5">
          <div className="border-b border-slate-200 pb-4">
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Pusat Unduh Data Sekolah — {school.name}
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Unduh seluruh administrasi guru dan rekap data siswa khusus untuk {school.name} (NPSN {school.npsn}) dengan kop surat resmi.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="vista-panel rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sky-800 font-display font-bold text-base">
                  <FileText className="w-5 h-5" />
                  <span>1. Administrasi Lengkap Semua Guru</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Berisi rekap kesiapan supervisi ({schoolTeachers.length} guru), status persetujuan, serta ringkasan {schoolDocuments.length} dokumen ATP, Prota, Promes, Silabus, Modul Ajar, dan LKPD ber-kop resmi sekolah.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadSchoolTeachersWord}
                className="vista-btn-primary py-2.5 px-4 rounded-md text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Unduh Rekap Administrasi Guru (.doc)</span>
              </button>
            </div>

            <div className="vista-panel rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-emerald-800 font-display font-bold text-base">
                  <FileSpreadsheet className="w-5 h-5" />
                  <span>2. Rekap Data, Kehadiran QR &amp; Nilai Siswa</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Mencakup seluruh {schoolStudentRows.length} siswa: NISN, rombel, jam scan QR hadir &amp; pulang, predikat sikap, rata-rata nilai, status KKTP, nomor WA wali murid, dan deskripsi rapor.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDownloadSchoolStudentsCsv}
                  className="vista-btn-emerald py-2.5 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Unduh CSV/Excel</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSchoolStudentsWord}
                  className="vista-btn-secondary py-2.5 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh Word (.doc)</span>
                </button>
              </div>
            </div>

            <div className="vista-panel rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-indigo-800 font-display font-bold text-base">
                  <BookOpen className="w-5 h-5" />
                  <span>3. Jurnal Mengajar &amp; Hasil Ujian CBT</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Rekap {schoolJournals.length} jurnal harian kelas beserta {schoolAttempts.length} lembar hasil ujian CBT otomatis dari seluruh rombel sekolah.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadSchoolCbtJournalsCsv}
                className="vista-btn-secondary py-2.5 px-4 rounded-md text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Unduh Jurnal &amp; CBT (.csv)</span>
              </button>
            </div>

            <div className="vista-panel rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-slate-800 font-display font-bold text-base">
                  <Database className="w-5 h-5" />
                  <span>4. Arsip Cadangan Data Sekolah Lengkap</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Salinan terstruktur lengkap seluruh data guru, rombel, siswa, dokumen AI, soal CBT, jurnal, dan supervisi sekolah dalam format JSON untuk arsip dinas.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadSchoolBackupJson}
                className="vista-btn-secondary py-2.5 px-4 rounded-md text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Database className="w-4 h-4" />
                <span>Unduh Arsip Lengkap Sekolah (.json)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: KOP SURAT SEKOLAH */}
      {activeTab === 'school_format' && (
        <div className="max-w-3xl space-y-5">
          <div className="border-b border-slate-200 pb-4">
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Standar Kop Surat &amp; Format Sekolah
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Perubahan pada kop surat di sini langsung berlaku pada seluruh file Word dan lembar ujian yang dicetak guru di {school.name}.
            </p>
          </div>

          <div className="print-paper-preview print-only-sheet bg-white border border-slate-300 rounded-xl p-6 space-y-6">
            <KopSuratBlock school={school} />
            <div className="text-center py-4 text-xs text-slate-500">
              — Area Isi Dokumen / Surat Resmi {school.name} —
            </div>
            <PrincipalSignatureBlock school={school} />
          </div>

          <div
            data-testid="principal-npsn-key-banner"
            className="rounded-xl p-4 bg-[#f4faec] border border-[#cde6ad] space-y-3 no-print"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#ecfccb] border border-[#bef264] flex items-center justify-center shrink-0 mt-0.5">
                  <KeyRound className="w-4 h-4 text-[#365314]" />
                </div>
                <div>
                  <h2 className="font-display font-bold text-sm text-[#1e2f0f]">
                    Jalur ID Key NPSN &amp; Jenjang Satuan Pendidikan
                  </h2>
                  <p className="text-xs text-[#3f5922] mt-0.5 leading-relaxed">
                    NPSN menjadi <strong>ID Key urat data</strong> yang menyatukan Kepala Sekolah, Wali Kelas, Guru Mapel, Guru Eskul, dan Siswa. Jenjang ({school.educationLevel || inferEducationLevelFromName(school.name)}) otomatis menjadi patokan tingkat kelas &amp; Fase Kurikulum 2026/2027.
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-white border border-[#cde6ad] text-[11px] font-mono font-bold text-[#365314]">
                KEY: {school.id}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="space-y-1">
                <label htmlFor="ks-npsn" className="block text-xs font-semibold text-[#2c4414]">
                  NPSN Sekolah (ID Key Utama)
                </label>
                <input
                  id="ks-npsn"
                  data-testid="principal-npsn-input"
                  type="text"
                  value={npsnDraft}
                  onChange={(e) => setNpsnDraft(e.target.value)}
                  placeholder="Contoh: 20219901"
                  className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono bg-white"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="ks-level" className="block text-xs font-semibold text-[#2c4414]">
                  Jenjang Satuan Pendidikan
                </label>
                <select
                  id="ks-level"
                  data-testid="principal-level-select"
                  value={levelDraft}
                  onChange={(e) => setLevelDraft(e.target.value as EducationLevel)}
                  className="vista-input w-full px-3 py-2 rounded-md text-sm font-semibold bg-white"
                >
                  {EDUCATION_LEVEL_OPTIONS.map((opt) => (
                    <option key={opt.level} value={opt.level}>
                      {opt.shortLabel} ({opt.gradeRangeLabel})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                data-testid="principal-save-npsn-btn"
                onClick={handleSaveNpsnAndLevel}
                className="vista-btn-primary py-2 px-4 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5 text-[#a3e635]" />
                <span>Simpan &amp; Selaraskan Key</span>
              </button>
            </div>
          </div>

          <div className="vista-panel rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 no-print">
            <div className="sm:col-span-2 pb-3 border-b border-[#e5ede7]">
              <p className="text-xs font-semibold text-slate-700 mb-2">Logo Resmi Kop Surat Sekolah</p>
              <SchoolLogoUploader
                logoUrl={school.logoUrl}
                schoolName={school.name}
                onChangeLogo={(logoUrl) => onUpdateSchoolHeader({ logoUrl })}
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="ks-reg" className="block text-xs font-semibold text-slate-700">
                Kop Instansi / Dinas Pendidikan
              </label>
              <input
                id="ks-reg"
                type="text"
                value={school.regencyHeader}
                onChange={(e) => onUpdateSchoolHeader({ regencyHeader: e.target.value })}
                className="vista-input w-full px-3 py-2 rounded-md text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="ks-name" className="block text-xs font-semibold text-slate-700">
                Nama Kepala Sekolah
              </label>
              <input
                id="ks-name"
                type="text"
                value={school.principalName}
                onChange={(e) => onUpdateSchoolHeader({ principalName: e.target.value })}
                className="vista-input w-full px-3 py-2 rounded-md text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="ks-nip" className="block text-xs font-semibold text-slate-700">
                NIP Kepala Sekolah
              </label>
              <input
                id="ks-nip"
                type="text"
                value={school.principalNip}
                onChange={(e) => onUpdateSchoolHeader({ principalNip: e.target.value })}
                className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="ks-addr" className="block text-xs font-semibold text-slate-700">
                Alamat Resmi Sekolah
              </label>
              <input
                id="ks-addr"
                type="text"
                value={school.address}
                onChange={(e) => onUpdateSchoolHeader({ address: e.target.value })}
                className="vista-input w-full px-3 py-2 rounded-md text-sm"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="vista-btn-secondary px-4 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak Uji Kop Surat</span>
          </button>
        </div>
      )}
    </div>
  );
};
