import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  ListChecks,
  Lock,
  Plus,
  Printer,
  Send,
  Sparkles,
  Trash2,
  Trophy,
  Unlock,
  Users,
} from 'lucide-react';
import type {
  AdminDocType,
  AdminDocument,
  Classroom,
  EducationLevel,
  ExamPackage,
  ExtracurricularProgram,
  GradingPeriodKey,
  School,
  TeacherAssignmentType,
  TeachingJournal,
  TpItem,
  UserProfile,
} from '../types';
import {
  buildCanonicalSchoolIdFromNpsn,
  buildWordExportHtml,
  calculatePromesStats,
  calculateStudentAverage,
  calculateSupervisionReadiness,
  escapeHtml,
  generateParallelRombels,
  generateReportDescription,
} from '../utils/academicLogic';
import {
  applyGradeAndTeacherMode,
  EDUCATION_LEVEL_OPTIONS,
  getGradeOptionsByEducationLevel,
  getOfficialCpPreset,
  getWaliKelasSubjectCatalog,
  GURU_MAPEL_SUBJECT_OPTIONS,
  inferEducationLevelFromName,
  KURIKULUM_REGULATION_LABEL,
  SPECIALIST_SD_SUBJECTS,
  switchClassroomSubjectWorkspace,
  toggleClassroomHandledSubject,
} from '../utils/kurikulum2026';
import {
  buildSchoolMasterStudentRoster,
  selectSchoolRombelForClassroom,
} from '../utils/studentExcelAndLeger';
import {
  computeClassroomRombelGradingProgress,
  finalizeClassroomGradesForRombel,
  getClassroomSubmissionRecord,
  getDefaultGradingPeriod,
  getGradingPeriodLabel,
  GRADING_PERIOD_OPTIONS,
  reopenClassroomGradesForRombel,
} from '../utils/gradeSubmission';
import { generateAdminDocWithAi, triggerFileDownload } from '../services/aiClient';
import { QrAttendancePanel } from './QrAttendancePanel';
import { StudentDatabaseManager } from './StudentDatabaseManager';
import { AttendanceLegerPanel } from './AttendanceLegerPanel';
import { ClassGradeListPanel } from './ClassGradeListPanel';
import { ExtracurricularPanel } from './ExtracurricularPanel';
import { UserHeroBanner } from './UserHeroBanner';
import {
  KopSuratBlock,
  PrincipalSignatureBlock,
  SchoolLogoUploader,
} from './KopSuratBlock';

export type TeacherTabId =
  | 'overview'
  | 'data_kelas'
  | 'cp_tp'
  | 'semester_plan'
  | 'perangkat_ajar'
  | 'harian'
  | 'rapor'
  | 'eskul'
  | 'supervisi'
  | 'studio_soal';

interface TeacherWorkspaceProps {
  activeTab: TeacherTabId;
  onSelectTab: (tab: TeacherTabId) => void;
  user: UserProfile;
  school: School;
  classroom: Classroom;
  schoolClassrooms?: Classroom[];
  schoolExtracurriculars?: ExtracurricularProgram[];
  documents: AdminDocument[];
  journals: TeachingJournal[];
  exams: ExamPackage[];
  onUpdateAvatar?: (dataUrl: string) => void;
  onUpdateClassroom: (updated: Classroom) => void;
  onSaveDocument: (docItem: AdminDocument) => void;
  onAddJournal: (journal: TeachingJournal) => void;
  onUpdateSchoolHeader: (patch: Partial<School>) => void;
  onSaveExtracurricular?: (program: ExtracurricularProgram) => void;
  onDeleteExtracurricular?: (programId: string) => void;
}

const WEEKS = Array.from({ length: 16 }, (_, i) => i + 1);
const PARALLEL_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export const TeacherWorkspace: React.FC<TeacherWorkspaceProps> = ({
  activeTab,
  onSelectTab,
  user,
  school,
  classroom,
  schoolClassrooms = [],
  schoolExtracurriculars = [],
  documents,
  journals,
  exams,
  onUpdateAvatar,
  onUpdateClassroom,
  onSaveDocument,
  onAddJournal,
  onUpdateSchoolHeader,
  onSaveExtracurricular,
  onDeleteExtracurricular,
}) => {
  const schoolLevel = school.educationLevel || inferEducationLevelFromName(school.name);
  const allowedGradeOptions = useMemo(
    () => getGradeOptionsByEducationLevel(schoolLevel, classroom.gradeLevel),
    [schoolLevel, classroom.gradeLevel]
  );
  // Sub-tab states
  const [semesterSubTab, setSemesterSubTab] = useState<'atp' | 'prota' | 'promes' | 'silabus'>('promes');
  const [perangkatSubTab, setPerangkatSubTab] = useState<'modul_ajar' | 'lkpd'>('modul_ajar');
  const [selectedTpId, setSelectedTpId] = useState<string>(classroom.tpList[0]?.id || '');
  const [harianSubTab, setHarianSubTab] = useState<'presensi' | 'leger' | 'jurnal' | 'nilai'>('presensi');
  const [nilaiViewMode, setNilaiViewMode] = useState<'input' | 'cetak'>('input');
  const [gradingPeriod, setGradingPeriod] = useState<GradingPeriodKey>(
    () => school.activeGradingPeriod || getDefaultGradingPeriod(classroom.semester)
  );
  const [customSubjectInput, setCustomSubjectInput] = useState<string>('');

  // Parallel rombel modal/panel
  const [rombelEndLetter, setRombelEndLetter] = useState<string>(
    classroom.rombelList[classroom.rombelList.length - 1]?.split(' ').pop() || 'C'
  );
  const [statusNotice, setStatusNotice] = useState<string>('');

  // AI Loading & error state
  const [aiLoadingKey, setAiLoadingKey] = useState<string>('');
  const [aiError, setAiError] = useState<string>('');
  const [aiInstruction, setAiInstruction] = useState<string>('');

  // New TP form state
  const [newTpCode, setNewTpCode] = useState('');
  const [newTpTitle, setNewTpTitle] = useState('');
  const [newTpJp, setNewTpJp] = useState(8);

  // Journal form state
  const [journalDate, setJournalDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [journalTopic, setJournalTopic] = useState(classroom.tpList[0]?.title || '');
  const [journalActivity, setJournalActivity] = useState('Diskusi kelompok, latihan soal 1–5, dan refleksi.');
  const [journalNotes, setJournalNotes] = useState('');

  // School NPSN & identity draft inside Kop Surat (avoids mid-typing rekey)
  const [schoolNameDraft, setSchoolNameDraft] = useState(school.name);
  const [schoolNpsnDraft, setSchoolNpsnDraft] = useState(school.npsn || '');
  const [schoolLevelDraft, setSchoolLevelDraft] = useState<EducationLevel>(
    school.educationLevel || inferEducationLevelFromName(school.name)
  );

  useEffect(() => {
    setSchoolNameDraft(school.name);
    setSchoolNpsnDraft(school.npsn || '');
    setSchoolLevelDraft(school.educationLevel || inferEducationLevelFromName(school.name));
  }, [school.id, school.name, school.npsn, school.educationLevel]);

  const classDocs = useMemo(
    () => documents.filter((d) => d.classroomId === classroom.id),
    [documents, classroom.id]
  );

  const readiness = useMemo(
    () => calculateSupervisionReadiness(classroom, documents, exams),
    [classroom, documents, exams]
  );

  const promesStats = useMemo(
    () => calculatePromesStats(classroom.tpList, classroom.promesGrid),
    [classroom.tpList, classroom.promesGrid]
  );

  const activeTp = classroom.tpList.find((t) => t.id === selectedTpId) || classroom.tpList[0];

  const notify = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(''), 3500);
  };

  const getDoc = (type: AdminDocType, tpCode = 'ALL'): AdminDocument | undefined => {
    return (
      classDocs.find((d) => d.docType === type && d.tpCode === tpCode) ||
      classDocs.find((d) => d.docType === type)
    );
  };

  const handleAiGenerateDoc = async (docType: AdminDocType | 'cp_tp', tpTarget?: TpItem) => {
    setAiError('');
    setAiLoadingKey(docType);
    try {
      const generated = await generateAdminDocWithAi({
        docType,
        schoolName: school.name,
        subject: classroom.subject,
        gradeLevel: classroom.gradeLevel,
        fase: classroom.fase,
        semester: classroom.semester,
        academicYear: classroom.academicYear,
        cpText: classroom.cpText,
        tpList: classroom.tpList,
        selectedTp: tpTarget ? `${tpTarget.code} ${tpTarget.title}` : undefined,
        customPrompt: aiInstruction.trim() || undefined,
      });

      if (docType === 'cp_tp') {
        onUpdateClassroom({
          ...classroom,
          cpText: generated,
        });
        notify('CP & TP berhasil disusun ulang dengan bantuan AI.');
      } else {
        const tpCode = tpTarget ? tpTarget.code : 'ALL';
        const existing = getDoc(docType, tpCode);
        const labelMap: Record<AdminDocType, string> = {
          atp: `Alur Tujuan Pembelajaran (ATP) ${classroom.subject} ${classroom.activeRombel}`,
          prota: `Program Tahunan (Prota) ${classroom.subject} ${classroom.gradeLevel}`,
          promes: `Program Semester (Promes) ${classroom.subject} ${classroom.gradeLevel}`,
          silabus: `Silabus ${classroom.subject} ${classroom.activeRombel}`,
          modul_ajar: `Modul Ajar ${tpCode} — ${tpTarget?.title || classroom.subject}`,
          lkpd: `LKPD ${tpCode} — ${tpTarget?.title || classroom.subject}`,
          deskripsi_rapor: `Panduan Deskripsi Rapor ${classroom.subject}`,
        };

        onSaveDocument({
          id: existing?.id || `doc-${docType}-${tpCode.replace(/\W+/g, '')}-${Date.now()}`,
          ownerId: user.uid,
          schoolId: school.id,
          classroomId: classroom.id,
          docType,
          title: labelMap[docType],
          tpCode,
          content: generated,
          status: 'ready',
          updatedAt: new Date().toISOString().slice(0, 10),
        });
        notify(`Dokumen ${labelMap[docType]} berhasil dibuat dengan AI.`);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal menghubungi AI.');
    } finally {
      setAiLoadingKey('');
    }
  };

  const handleDownloadWordDoc = (title: string, plainTextContent: string) => {
    const htmlBody = plainTextContent
      .split('\n')
      .map((line) => (line.trim() ? `<p>${escapeHtml(line)}</p>` : '<br/>'))
      .join('');
    const fullDoc = buildWordExportHtml(school, classroom, title, htmlBody);
    const slug = title.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 50);
    triggerFileDownload(`${slug}.doc`, fullDoc, 'application/msword;charset=utf-8');
    notify(`Berkas Word "${slug}.doc" berhasil diunduh.`);
  };

  const handleDownloadSupervisionBundle = () => {
    const sections = [
      `<h3>1. Capaian & Tujuan Pembelajaran</h3><p>${escapeHtml(classroom.cpText)}</p>`,
      ...classroom.tpList.map(
        (tp) => `<p><strong>TP ${escapeHtml(tp.code)}:</strong> ${escapeHtml(tp.title)} (${tp.jp} JP)</p>`
      ),
      ...classDocs.map(
        (d) =>
          `<hr/><h3>${escapeHtml(d.title)}</h3>${d.content
            .split('\n')
            .map((l) => `<p>${escapeHtml(l)}</p>`)
            .join('')}`
      ),
      `<hr/><h3>Rekap Nilai & Deskripsi Rapor (${escapeHtml(classroom.activeRombel)})</h3>
      <table class="grid"><thead><tr><th>Nama Siswa</th><th>Rata-rata</th><th>Deskripsi Rapor</th></tr></thead><tbody>
      ${classroom.students
        .map(
          (s) =>
            `<tr><td>${escapeHtml(s.name)}</td><td>${calculateStudentAverage(s, classroom.tpList)}</td><td>${escapeHtml(generateReportDescription(s, classroom.tpList, classroom.kktp))}</td></tr>`
        )
        .join('')}
      </tbody></table>`,
    ].join('');

    const html = buildWordExportHtml(
      school,
      classroom,
      `PAKET SIAP SUPERVISI — ${classroom.subject.toUpperCase()} ${classroom.activeRombel}`,
      sections
    );
    triggerFileDownload(
      `Paket_Supervisi_${classroom.subject}_${classroom.activeRombel.replace(/\s+/g, '_')}.doc`,
      html,
      'application/msword;charset=utf-8'
    );
    notify('Paket Siap Supervisi lengkap (.doc) berhasil diunduh.');
  };

  const handleDownloadReportCsv = () => {
    const headers = [
      'NISN',
      'Nama Siswa',
      'Rombel',
      ...classroom.tpList.map((t) => `TP ${t.code}`),
      'Sumatif',
      'Rata-rata',
      'Deskripsi Rapor',
    ];
    const rows = classroom.students.map((s) => [
      s.nisn,
      `"${s.name.replace(/"/g, '""')}"`,
      s.rombel,
      ...classroom.tpList.map((t) => String(s.scores[t.id] ?? 0)),
      String(s.sumatif),
      String(calculateStudentAverage(s, classroom.tpList)),
      `"${generateReportDescription(s, classroom.tpList, classroom.kktp).replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    triggerFileDownload(
      `Rekap_eRapor_${classroom.subject}_${classroom.activeRombel.replace(/\s+/g, '_')}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
    notify('Rekap nilai e-Rapor (.csv) berhasil diekspor.');
  };

  const togglePromesWeek = (tpId: string, week: number) => {
    const currentWeeks = classroom.promesGrid[tpId] ?? [];
    const exists = currentWeeks.includes(week);
    const updatedWeeks = exists
      ? currentWeeks.filter((w) => w !== week)
      : [...currentWeeks, week].sort((a, b) => a - b);

    onUpdateClassroom({
      ...classroom,
      promesGrid: {
        ...classroom.promesGrid,
        [tpId]: updatedWeeks,
      },
    });
  };

  const handleAddTp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTpCode.trim() || !newTpTitle.trim()) return;
    const item: TpItem = {
      id: `tp-${Date.now()}`,
      code: newTpCode.trim(),
      title: newTpTitle.trim(),
      jp: Math.max(2, Number(newTpJp) || 4),
      summary: `Peserta didik mampu memahami dan menerapkan ${newTpTitle.trim().toLowerCase()}.`,
    };
    onUpdateClassroom({
      ...classroom,
      tpList: [...classroom.tpList, item],
    });
    setNewTpCode('');
    setNewTpTitle('');
    setNewTpJp(8);
    notify(`TP ${item.code} berhasil ditambahkan.`);
  };

  const handleSaveJournalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!journalTopic.trim()) return;
    const hadir = classroom.students.filter((s) => s.attendance === 'H').length;
    const izin = classroom.students.filter((s) => s.attendance === 'I').length;
    const sakit = classroom.students.filter((s) => s.attendance === 'S').length;
    const alpa = classroom.students.filter((s) => s.attendance === 'A').length;

    onAddJournal({
      id: `jrn-${Date.now()}`,
      ownerId: user.uid,
      schoolId: school.id,
      classroomId: classroom.id,
      rombel: classroom.activeRombel,
      date: journalDate,
      topic: journalTopic.trim(),
      activity: journalActivity.trim(),
      notes: journalNotes.trim(),
      hadirCount: hadir,
      izinCount: izin,
      sakitCount: sakit,
      alpaCount: alpa,
    });
    setJournalNotes('');
    notify('Jurnal mengajar & rekap presensi tersimpan.');
  };

  const MODULE_TILES: Array<{ label: string; tab: TeacherTabId; sub?: string }> = [
    { label: 'Data Kelas Saya', tab: 'data_kelas', sub: `${classroom.activeRombel} · ${classroom.subject}` },
    { label: 'CP dan TP', tab: 'cp_tp', sub: `${classroom.tpList.length} TP aktif` },
    { label: 'ATP', tab: 'semester_plan', sub: 'Alur Tujuan Pembelajaran' },
    { label: 'Prota', tab: 'semester_plan', sub: 'Program Tahunan' },
    { label: 'Promes', tab: 'semester_plan', sub: `${promesStats.allocatedWeeks} minggu efektif` },
    { label: 'Silabus', tab: 'semester_plan', sub: 'Silabus Kurikulum Merdeka' },
    { label: 'Modul Ajar / RPP', tab: 'perangkat_ajar', sub: 'Generator AI per TP' },
    { label: 'LKPD', tab: 'perangkat_ajar', sub: 'Lembar Kerja Siswa' },
    { label: 'Soal Harian & Kuis', tab: 'studio_soal', sub: 'Soal bergambar + CBT' },
    { label: 'Asesmen Sumatif', tab: 'studio_soal', sub: 'Lengkap kisi-kisi & kunci' },
    { label: 'Soal STS dan SAS', tab: 'studio_soal', sub: 'Cetak Word & CBT' },
    { label: 'Daftar Nilai', tab: 'harian', sub: `${classroom.students.length} siswa` },
    { label: 'Presensi QR & WA', tab: 'harian', sub: 'Scan QR + WA Wali' },
    { label: 'Jurnal Mengajar', tab: 'harian', sub: `${journals.length} catatan` },
    { label: 'Deskripsi Rapor', tab: 'rapor', sub: 'Otomatis dari nilai TP' },
    { label: 'Rekap Nilai Rapor', tab: 'rapor', sub: 'Ekspor CSV & Word' },
    {
      label: 'Ekstrakurikuler (Eskul)',
      tab: 'eskul',
      sub: `${schoolExtracurriculars.length} program aktif sekolah`,
    },
    { label: 'Paket Siap Supervisi', tab: 'supervisi', sub: `${readiness.percentage}% siap` },
    { label: 'Format Sekolah', tab: 'supervisi', sub: 'Kop surat resmi NPSN' },
  ];

  const isWaliKelas = classroom.teacherType === 'guru_kelas';
  const isMultiSubjectMode =
    isWaliKelas || (classroom.subjects && classroom.subjects.length > 1);
  const activeSubjectList =
    classroom.subjects && classroom.subjects.length > 0 ? classroom.subjects : [classroom.subject];

  const waliSubjectCatalog = useMemo(
    () => getWaliKelasSubjectCatalog(schoolLevel, classroom.fase, activeSubjectList),
    [schoolLevel, classroom.fase, activeSubjectList]
  );

  const schoolMasterRoster = useMemo(
    () =>
      buildSchoolMasterStudentRoster(
        schoolClassrooms.filter((c) => c.schoolId === school.id)
      ),
    [schoolClassrooms, school.id]
  );

  const selectableRombels = useMemo(() => {
    const set = new Set<string>();
    if (classroom.activeRombel) set.add(classroom.activeRombel);
    for (const r of classroom.rombelList || []) {
      if (r) set.add(r);
    }
    for (const r of schoolMasterRoster.rombelList) {
      if (r) set.add(r);
    }
    return Array.from(set).sort();
  }, [classroom.activeRombel, classroom.rombelList, schoolMasterRoster.rombelList]);

  const activeRombelStudents = useMemo(() => {
    const matched = classroom.students.filter(
      (s) => (s.rombel || classroom.activeRombel) === classroom.activeRombel
    );
    if (matched.length > 0 || classroom.teacherType === 'guru_mapel') {
      return matched;
    }
    return classroom.students;
  }, [classroom.students, classroom.activeRombel, classroom.teacherType]);

  const rombelGradingProgress = useMemo(
    () => computeClassroomRombelGradingProgress(classroom, classroom.activeRombel),
    [classroom]
  );

  const currentSubmission = useMemo(
    () => getClassroomSubmissionRecord(classroom, gradingPeriod, classroom.activeRombel),
    [classroom, gradingPeriod]
  );

  const isCurrentRombelLocked = !isWaliKelas && currentSubmission?.status === 'submitted';

  const handleFinalizeMapelGrades = () => {
    if (activeRombelStudents.length === 0) {
      notify(`Belum ada siswa di Kelas ${classroom.activeRombel} untuk difinalisasi.`);
      return;
    }
    const { updatedClassroom } = finalizeClassroomGradesForRombel(
      classroom,
      classroom.activeRombel,
      gradingPeriod,
      user
    );
    onUpdateClassroom(updatedClassroom);
    notify(
      `Nilai ${classroom.subject} Kelas ${classroom.activeRombel} (${getGradingPeriodLabel(gradingPeriod)}) resmi dikirim & dikunci ke Wali Kelas.`
    );
  };

  const handleReopenMapelGrades = () => {
    const updated = reopenClassroomGradesForRombel(
      classroom,
      classroom.activeRombel,
      gradingPeriod
    );
    onUpdateClassroom(updated);
    notify(
      `Kunci nilai ${classroom.subject} Kelas ${classroom.activeRombel} dibuka kembali untuk revisi.`
    );
  };

  const handleSwitchSubject = (targetSubject: string) => {
    if (targetSubject === classroom.subject) return;
    const switched = switchClassroomSubjectWorkspace(classroom, targetSubject);
    onUpdateClassroom(switched);
    setSelectedTpId(switched.tpList[0]?.id || '');
    notify(
      `Beralih ke mapel ${targetSubject} (${switched.fase}). Daftar siswa & presensi kelas tetap terpadu.`
    );
  };

  const handleToggleWaliSubject = (subjectName: string) => {
    const alreadyChecked = activeSubjectList.some(
      (s) => s.trim().toLowerCase() === subjectName.trim().toLowerCase()
    );
    if (alreadyChecked && activeSubjectList.length <= 1) {
      notify('Minimal 1 mata pelajaran harus tetap dicentang agar ruang kerja kelas tetap aktif.');
      return;
    }
    const updated = toggleClassroomHandledSubject(classroom, subjectName);
    onUpdateClassroom(updated);
    setSelectedTpId(updated.tpList[0]?.id || '');
    notify(
      alreadyChecked
        ? `"${subjectName}" dihapus dari mapel Wali Kelas (akan dianggap diampu Guru Mapel lain & ditarik ke Leger).`
        : `"${subjectName}" dicentang sebagai mapel yang diampu Wali Kelas — siap diisi nilainya.`
    );
  };

  const handleSelectHarianRombel = (nextRombel: string) => {
    if (!nextRombel) return;
    const result = selectSchoolRombelForClassroom(classroom, schoolClassrooms, nextRombel);
    onUpdateClassroom(result.updatedClassroom);
    if (result.addedCount > 0) {
      notify(
        `Beralih ke Kelas ${nextRombel} — ${result.addedCount} siswa otomatis disinkronkan dari Master Wali Kelas.`
      );
    } else {
      notify(`Menampilkan pengisian untuk Kelas ${nextRombel}.`);
    }
  };

  const handleAddCustomSubject = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customSubjectInput.trim();
    if (!clean) return;
    const switched = switchClassroomSubjectWorkspace(classroom, clean);
    onUpdateClassroom(switched);
    setSelectedTpId(switched.tpList[0]?.id || '');
    setCustomSubjectInput('');
    notify(`Mata pelajaran "${clean}" ditambahkan ke ruang kerja multi-mapel kelas ${classroom.activeRombel}.`);
  };

  const handleLoadOfficialCpPreset = () => {
    const preset = getOfficialCpPreset(classroom.subject, classroom.fase, classroom.gradeLevel);
    const nextPromes: Record<string, number[]> = {};
    preset.tpList.forEach((tp, idx) => {
      const start = idx * 4 + 1;
      nextPromes[tp.id] = [start, start + 1, start + 2].filter((w) => w <= 16);
    });
    onUpdateClassroom({
      ...classroom,
      cpText: preset.cpText,
      tpList: preset.tpList,
      promesGrid: nextPromes,
    });
    setSelectedTpId(preset.tpList[0]?.id || '');
    notify(
      `CP & TP resmi ${classroom.subject} (${classroom.fase}) sesuai BSKAP 046/H/KR/2025 berhasil dimuat.`
    );
  };

  const renderDocEditor = (docType: AdminDocType, label: string, tpTarget?: TpItem) => {
    const tpCode = tpTarget ? tpTarget.code : 'ALL';
    const current = getDoc(docType, tpCode);
    const contentValue = current?.content || '';
    const isGenerating = aiLoadingKey === docType;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-base text-slate-900">{label}</h3>
            <p className="text-xs text-slate-600">
              {school.name} · {classroom.subject} · {classroom.activeRombel} · Semester {classroom.semester}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => handleAiGenerateDoc(docType, tpTarget)}
              className="vista-btn-primary px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isGenerating ? 'AI sedang menyusun...' : 'Susun / Perbarui dengan AI'}</span>
            </button>
            <button
              type="button"
              disabled={!contentValue.trim()}
              onClick={() => handleDownloadWordDoc(current?.title || label, contentValue)}
              className="vista-btn-secondary px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Word (.doc)</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={aiInstruction}
            onChange={(e) => setAiInstruction(e.target.value)}
            placeholder="Catatan khusus untuk AI (opsional), misal: fokus model Problem-Based Learning..."
            className="vista-input flex-1 px-3 py-2 rounded-md text-xs"
          />
        </div>

        {aiError && (
          <div role="alert" className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
            {aiError}
          </div>
        )}

        <textarea
          rows={14}
          aria-label={`Isi dokumen ${label}`}
          value={contentValue}
          onChange={(e) =>
            onSaveDocument({
              id: current?.id || `doc-${docType}-${tpCode.replace(/\W+/g, '')}`,
              ownerId: user.uid,
              schoolId: school.id,
              classroomId: classroom.id,
              docType,
              title: current?.title || label,
              tpCode,
              content: e.target.value,
              status: e.target.value.trim().length > 20 ? 'ready' : 'draft',
              updatedAt: new Date().toISOString().slice(0, 10),
            })
          }
          placeholder={`Klik "Susun / Perbarui dengan AI" atau ketik manual isi ${label} di sini...`}
          className="vista-input w-full p-4 rounded-lg text-sm leading-relaxed font-sans"
        />
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Live Feedback Banner */}
      {statusNotice && (
        <div
          role="status"
          className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      {/* Guru Kelas SD Multi-Mapel Switcher Bar (Permendikdasmen 13/2025 & BSKAP 046/2025) */}
      {isMultiSubjectMode && activeTab !== 'eskul' && (
        <div
          data-testid="sd-multimapel-bar"
          className="vista-panel rounded-2xl p-3.5 sm:p-4 space-y-2.5 border border-[#cde6ad] bg-[#f7fbf2] no-print"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#1e2420] text-[#a3e635] text-[11px] font-bold">
                <BookOpen className="w-3 h-3" />
                <span>Guru Kelas SD · Multi-Mapel ({classroom.activeRombel})</span>
              </span>
              <span className="text-[11px] font-semibold text-[#3f6212]">
                {classroom.fase} · {KURIKULUM_REGULATION_LABEL}
              </span>
            </div>
            <form onSubmit={handleAddCustomSubject} className="flex items-center gap-1.5">
              <input
                type="text"
                aria-label="Tambah mata pelajaran baru pada kelas SD"
                value={customSubjectInput}
                onChange={(e) => setCustomSubjectInput(e.target.value)}
                placeholder="+ Tambah mapel (mis. Bahasa Daerah)"
                className="vista-input px-2.5 py-1 rounded-lg text-xs w-48 sm:w-56"
              />
              <button
                type="submit"
                className="vista-btn-secondary px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                + Mapel
              </button>
            </form>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {activeSubjectList.map((subj) => {
              const isActive = subj === classroom.subject;
              return (
                <button
                  key={subj}
                  type="button"
                  onClick={() => handleSwitchSubject(subj)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'vista-btn-primary text-white shadow-xs'
                      : 'bg-white border border-[#d6e4d2] text-[#28362c] hover:border-[#8fd13b] hover:bg-[#f1f9e8]'
                  }`}
                >
                  {subj}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[#526558]">
            <strong>1 Database Siswa &amp; 1 Absensi QR</strong> untuk seluruh mapel kelas ini — klik nama mapel di atas untuk berpindah CP, TP, Promes, dan Daftar Nilai. Nilai dari <strong>Guru Mapel ({SPECIALIST_SD_SUBJECTS.join(' / ')})</strong> &amp; <strong>Guru Eskul</strong> otomatis masuk saat cetak Rapor Per Siswa.
          </p>
        </div>
      )}

      {/* TAB 1: OVERVIEW (PORTRAIT HERO BENTO + 18-MODULE HUB) */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <div className="xl:col-span-8">
              <UserHeroBanner
                user={user}
                school={school}
                kicker={`${classroom.subject} · ${classroom.activeRombel} (${classroom.fase}) · TA ${classroom.academicYear}`}
                headline="Administrasi Guru Satu Semester"
                ctaLabel="Buka Studio Soal & CBT"
                onCtaClick={() => onSelectTab('studio_soal')}
                metrics={[
                  { value: String(classroom.rombelList.length), label: 'Rombel', accentColor: '#60a5fa' },
                  { value: `${promesStats.totalJp} JP`, label: 'Beban Ajar', accentColor: '#f472b6' },
                  { value: String(exams.length), label: 'Paket CBT', accentColor: '#bef264' },
                  { value: `${readiness.percentage}%`, label: 'Supervisi', accentColor: '#fb923c' },
                ]}
                onQuickArrowClick={() => onSelectTab('harian')}
                quickArrowLabel="Buka Presensi QR & WhatsApp Wali"
                onUpdateAvatar={onUpdateAvatar}
              />
            </div>

            <div className="xl:col-span-4 flex flex-col gap-5">
              {/* Top Right Card: Presensi QR & WA Wali Highlight */}
              <div className="vista-panel rounded-[22px] p-5 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-[#6f7d74]">Absensi QR &amp; Notifikasi Wali</p>
                      <h2 className="font-display font-bold text-base text-[#18201b] mt-0.5">
                        Kehadiran {classroom.activeRombel}
                      </h2>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#1e2420] font-mono text-xs font-bold text-[#a3e635] tabular-nums">
                      {classroom.students.filter((s) => s.attendance === 'H').length}/{classroom.students.length}
                    </span>
                  </div>

                  {/* Live Attendance Proportion Bar */}
                  <div className="space-y-1.5">
                    <div className="h-2.5 w-full rounded-full bg-[#e6ede7] overflow-hidden flex">
                      <div
                        className="h-full bg-[#8fd13b]"
                        style={{
                          width: `${
                            classroom.students.length
                              ? (classroom.students.filter((s) => s.attendance === 'H').length /
                                  classroom.students.length) *
                                100
                              : 0
                          }%`,
                        }}
                      />
                      <div
                        className="h-full bg-[#f59e0b]"
                        style={{
                          width: `${
                            classroom.students.length
                              ? (classroom.students.filter(
                                  (s) => s.attendance === 'I' || s.attendance === 'S'
                                ).length /
                                  classroom.students.length) *
                                100
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5e6c63] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-[#8fd13b]" />
                        Hadir: <strong className="text-[#18201b]">{classroom.students.filter((s) => s.attendance === 'H').length}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-[#f59e0b]" />
                        S/I/A: <strong className="text-[#18201b]">{classroom.students.filter((s) => ['S', 'I', 'A'].includes(s.attendance)).length}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-[#9ca8a0]" />
                        Belum: <strong className="text-[#18201b]">{classroom.students.filter((s) => s.attendance === 'BELUM').length}</strong>
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectTab('harian')}
                  className="w-full vista-btn-primary py-2.5 px-4 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Buka Scanner QR &amp; WA Wali
                </button>
              </div>

              {/* Bottom Right Card: Botanical Lime Supervision Readiness + Bundle Download */}
              <div className="vista-panel rounded-[22px] p-5 flex items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[#6f7d74]">Paket Siap Supervisi</p>
                  <p className="font-display text-3xl font-extrabold text-[#3f6212] tabular-nums leading-none">
                    {readiness.percentage}%
                  </p>
                  <p className="text-[11px] text-[#6f7d74]">
                    {readiness.completedCount}/{readiness.totalCount} komponen siap cetak
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadSupervisionBundle}
                  className="vista-btn-lime px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh .doc</span>
                </button>
              </div>
            </div>
          </div>

          {/* 18-Module Launchpad Grid (Direct KapurBiru Inspiration) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base text-slate-900">
                18 Modul Administrasi Terhubung
              </h2>
              <span className="text-xs text-slate-500">Klik modul mana saja untuk mulai mengelola</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {MODULE_TILES.map((tile) => (
                <button
                  key={tile.label}
                  type="button"
                  onClick={() => onSelectTab(tile.tab)}
                  className="vista-panel hover:border-[#8fd13b] p-3.5 rounded-2xl text-left transition-all flex items-center justify-between gap-3 cursor-pointer group"
                >
                  <div className="min-w-0">
                    <p className="font-display font-semibold text-sm text-[#18201b] group-hover:text-[#3f6212] truncate">
                      {tile.label}
                    </p>
                    <p className="text-xs text-[#6f7d74] truncate mt-0.5">{tile.sub}</p>
                  </div>
                  <FileText className="w-4 h-4 text-[#5c9418] shrink-0 opacity-80 group-hover:opacity-100" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DATA KELAS SAYA, ROMBEL PARALEL & DATABASE SISWA LENGKAP */}
      {activeTab === 'data_kelas' && (
        <div className="space-y-6">
          <div className="space-y-6 max-w-4xl">
            <div className="border-b border-slate-200 pb-4">
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Data Kelas Saya — Cukup Isi Sekali
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Identitas kelas ini otomatis mengisi kop dokumen ATP, Prota, Promes, Silabus, Modul Ajar, LKPD, Soal, hingga Rapor.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="dk-school" className="block text-xs font-semibold text-slate-700">
                Satuan Pendidikan (Terkunci dari ID Key NPSN)
              </label>
              <input
                id="dk-school"
                type="text"
                readOnly
                value={`${school.name} · Jenjang ${schoolLevel} (NPSN: ${school.npsn})`}
                className="vista-input w-full px-3 py-2.5 rounded-md text-sm bg-slate-100 text-slate-700"
              />
              <p
                data-testid="teacher-school-level-key-badge"
                className="text-[11px] font-mono text-[#365314] bg-[#f4faec] border border-[#cde6ad] rounded-md px-2.5 py-1 inline-block"
              >
                Jenjang {schoolLevel} · ID Key: <strong>{school.id}</strong>
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="dk-teacher-type" className="block text-xs font-semibold text-slate-700">
                Tipe Tugas Guru (Kurikulum 2026/2027)
              </label>
              <select
                id="dk-teacher-type"
                value={classroom.teacherType || 'guru_mapel'}
                onChange={(e) => {
                  const nextType = e.target.value as TeacherAssignmentType;
                  if (nextType === 'guru_eskul') {
                    onUpdateClassroom({ ...classroom, teacherType: 'guru_eskul' });
                    notify('Mode Pembina Ekstrakurikuler diaktifkan — buka menu Ekstrakurikuler di sidebar.');
                    return;
                  }
                  const updated = applyGradeAndTeacherMode(classroom, classroom.gradeLevel, nextType);
                  onUpdateClassroom(updated);
                  setSelectedTpId(updated.tpList[0]?.id || '');
                  notify(
                    nextType === 'guru_kelas'
                      ? `Mode Guru Kelas SD Multi-Mapel aktif (${updated.subjects?.length || 1} mapel ${updated.fase}).`
                      : 'Mode Guru Mata Pelajaran Tunggal (PAI/PJOK/SMP/SMA) aktif.'
                  );
                }}
                className="vista-input w-full px-3 py-2.5 rounded-md text-sm"
              >
                <option value="guru_kelas">Guru Kelas SD · Multi-Mapel (Kelas I–VI / Fase A–C)</option>
                <option value="guru_mapel">Guru Mata Pelajaran (PAI, PJOK, Mapel SMP/SMA)</option>
                <option value="guru_eskul">Guru / Pembina Ekstrakurikuler (Eskul)</option>
              </select>
            </div>

            {isWaliKelas ? (
              <div
                data-testid="wali-kelas-subject-checkboxes"
                className="md:col-span-2 rounded-2xl border border-[#cde6ad] bg-[#f7fbf2] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#18201b] flex items-center gap-1.5">
                      <ListChecks className="w-4 h-4 text-[#4d7c0f]" />
                      <span>
                        Mata Pelajaran yang Diampu Wali Kelas ({activeSubjectList.length} mapel aktif)
                      </span>
                    </p>
                    <p className="text-[11px] text-[#526558] mt-0.5">
                      Centang mata pelajaran yang Anda handle sendiri agar langsung muncul di switcher atas &amp; menu input nilai. Mapel yang tidak dicentang diampu oleh Guru Mapel lain dan nilainya ditarik otomatis ke Leger Wali Kelas.
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#1e2420] text-[#bef264] text-[11px] font-bold whitespace-nowrap">
                    Aktif: {classroom.subject}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {waliSubjectCatalog.map((item) => {
                    const isChecked = activeSubjectList.some(
                      (s) => s.trim().toLowerCase() === item.name.toLowerCase()
                    );
                    const isCurrent =
                      classroom.subject.trim().toLowerCase() === item.name.toLowerCase();
                    return (
                      <div
                        key={item.name}
                        className={`rounded-xl border p-2.5 transition-all flex items-start justify-between gap-2 ${
                          isChecked
                            ? isCurrent
                              ? 'bg-white border-[#65a30d] ring-1 ring-[#a3e635]/60 shadow-xs'
                              : 'bg-white border-[#cde6ad] hover:border-[#8fd13b]'
                            : 'bg-slate-50/70 border-slate-200/80 opacity-85 hover:opacity-100'
                        }`}
                      >
                        <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleWaliSubject(item.name)}
                            aria-label={`Ampu mapel ${item.name}`}
                            className="mt-0.5 w-4 h-4 rounded accent-[#4d7c0f] cursor-pointer shrink-0"
                          />
                          <span className="min-w-0">
                            <span className="block text-xs font-bold text-[#18201b] leading-snug">
                              {item.name}
                            </span>
                            {item.note && (
                              <span className="block text-[10px] text-[#5c6d62] leading-tight mt-0.5">
                                {item.note}
                              </span>
                            )}
                          </span>
                        </label>
                        {isChecked ? (
                          isCurrent ? (
                            <span className="px-1.5 py-0.5 rounded bg-[#18201b] text-[#bef264] text-[10px] font-bold shrink-0">
                              Dibuka
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSwitchSubject(item.name)}
                              className="px-2 py-0.5 rounded bg-[#f1f9e8] border border-[#cde6ad] text-[#365314] hover:bg-[#e2f5c8] text-[10px] font-bold cursor-pointer shrink-0"
                            >
                              Buka
                            </button>
                          )
                        ) : (
                          item.typicallySpecialist && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600 text-[10px] font-semibold shrink-0">
                              Guru Mapel
                            </span>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#d8ebc0]">
                  <form onSubmit={handleAddCustomSubject} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      aria-label="Tambah mata pelajaran khusus Wali Kelas"
                      value={customSubjectInput}
                      onChange={(e) => setCustomSubjectInput(e.target.value)}
                      placeholder="+ Mapel lain (mis. Bahasa Sunda, Tahfidz)"
                      className="vista-input px-2.5 py-1.5 rounded-lg text-xs w-56 sm:w-64 bg-white"
                    />
                    <button
                      type="submit"
                      className="vista-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      + Tambah &amp; Centang
                    </button>
                  </form>
                  <p className="text-[11px] text-[#4b5d51]">
                    Diampu Guru Mapel lain:{' '}
                    <strong className="text-[#18201b]">
                      {waliSubjectCatalog
                        .filter(
                          (item) =>
                            !activeSubjectList.some(
                              (s) => s.trim().toLowerCase() === item.name.toLowerCase()
                            )
                        )
                        .map((item) => item.name)
                        .join(', ') || 'Semua mapel pada daftar ditangani Wali Kelas'}
                    </strong>
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label htmlFor="dk-subject" className="block text-xs font-semibold text-slate-700">
                  Mata Pelajaran yang Diampu (Guru Mapel)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    aria-label="Pilih preset mata pelajaran Guru Mapel"
                    value={
                      GURU_MAPEL_SUBJECT_OPTIONS.includes(classroom.subject)
                        ? classroom.subject
                        : '__CUSTOM__'
                    }
                    onChange={(e) => {
                      if (e.target.value !== '__CUSTOM__') {
                        onUpdateClassroom({
                          ...classroom,
                          subject: e.target.value,
                          subjects: [e.target.value],
                        });
                        notify(`Mata pelajaran Guru Mapel diatur ke "${e.target.value}".`);
                      }
                    }}
                    className="vista-input px-3 py-2.5 rounded-md text-sm sm:w-60"
                  >
                    {GURU_MAPEL_SUBJECT_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                    <option value="__CUSTOM__">Ketik Manual...</option>
                  </select>
                  <input
                    id="dk-subject"
                    type="text"
                    value={classroom.subject}
                    onChange={(e) =>
                      onUpdateClassroom({
                        ...classroom,
                        subject: e.target.value,
                        subjects: [e.target.value],
                      })
                    }
                    placeholder="Nama mata pelajaran..."
                    className="vista-input flex-1 px-3 py-2.5 rounded-md text-sm"
                  />
                </div>
                <p className="text-[11px] text-[#4d7c0f]">
                  Biodata siswa ({schoolMasterRoster.students.length} siswa di {schoolMasterRoster.rombelList.length} kelas) otomatis diambil dari Master Wali Kelas — tinggal pilih kelas lewat dropdown di menu <strong>Presensi QR, Nilai &amp; Leger</strong>.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="dk-grade" className="block text-xs font-semibold text-slate-700">
                Tingkat Kelas — Jenjang {schoolLevel} (Auto-Fase Permendikdasmen 13/2025)
              </label>
              <select
                id="dk-grade"
                value={classroom.gradeLevel}
                onChange={(e) => {
                  const grade = e.target.value;
                  const nextType = classroom.teacherType || 'guru_mapel';
                  const updated = applyGradeAndTeacherMode(classroom, grade, nextType);
                  const newRombels = generateParallelRombels(grade, rombelEndLetter);
                  onUpdateClassroom({
                    ...updated,
                    rombelList: newRombels,
                    activeRombel: newRombels[0],
                  });
                  setSelectedTpId(updated.tpList[0]?.id || '');
                  notify(
                    `Kelas ${grade} (${updated.fase}) diterapkan — CP & daftar mapel disesuaikan BSKAP 046/H/KR/2025.`
                  );
                }}
                className="vista-input w-full px-3 py-2.5 rounded-md text-sm"
              >
                {allowedGradeOptions.map((opt) => (
                  <option key={opt.gradeLevel} value={opt.gradeLevel}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="dk-fase" className="block text-xs font-semibold text-slate-700">
                Fase Kurikulum Merdeka ({KURIKULUM_REGULATION_LABEL})
              </label>
              <input
                id="dk-fase"
                type="text"
                value={classroom.fase}
                onChange={(e) => onUpdateClassroom({ ...classroom, fase: e.target.value })}
                className="vista-input w-full px-3 py-2.5 rounded-md text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="dk-year" className="block text-xs font-semibold text-slate-700">
                Tahun Ajaran
              </label>
              <input
                id="dk-year"
                type="text"
                value={classroom.academicYear}
                onChange={(e) => onUpdateClassroom({ ...classroom, academicYear: e.target.value })}
                className="vista-input w-full px-3 py-2.5 rounded-md text-sm font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="dk-sem" className="block text-xs font-semibold text-slate-700">
                  Semester
                </label>
                <select
                  id="dk-sem"
                  value={classroom.semester}
                  onChange={(e) =>
                    onUpdateClassroom({
                      ...classroom,
                      semester: e.target.value as 'Ganjil' | 'Genap',
                    })
                  }
                  className="vista-input w-full px-3 py-2.5 rounded-md text-sm"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="dk-kktp" className="block text-xs font-semibold text-slate-700">
                  KKTP Minimal
                </label>
                <input
                  id="dk-kktp"
                  type="number"
                  min={50}
                  max={95}
                  value={classroom.kktp}
                  onChange={(e) =>
                    onUpdateClassroom({
                      ...classroom,
                      kktp: Number(e.target.value) || 75,
                    })
                  }
                  className="vista-input w-full px-3 py-2.5 rounded-md text-sm font-mono"
                />
              </div>
            </div>
          </div>

          {/* 3-Tap Parallel Rombel Builder (Directly inspired by KapurBiru video) */}
          <div className="vista-panel rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-sky-700" />
                  <span>Tambah Rombel Paralel (3 Ketukan)</span>
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Pilih huruf rombel terakhir untuk menggandakan struktur kelas {classroom.gradeLevel} secara instan.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {PARALLEL_LETTERS.map((letter) => {
                const idx = PARALLEL_LETTERS.indexOf(letter);
                const selectedIdx = PARALLEL_LETTERS.indexOf(rombelEndLetter);
                const included = idx <= selectedIdx;
                return (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => setRombelEndLetter(letter)}
                    className={`py-2.5 px-3 rounded-md text-sm font-display font-bold transition-all cursor-pointer ${
                      included ? 'vista-btn-primary text-white' : 'vista-btn-secondary'
                    }`}
                  >
                    {classroom.gradeLevel} {letter}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span>Rombel Aktif Saat Ini:</span>
                {classroom.rombelList.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onUpdateClassroom({ ...classroom, activeRombel: r })}
                    className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                      classroom.activeRombel === r
                        ? 'vista-btn-primary text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  const list = generateParallelRombels(classroom.gradeLevel, rombelEndLetter);
                  onUpdateClassroom({
                    ...classroom,
                    rombelList: list,
                    activeRombel: list.includes(classroom.activeRombel)
                      ? classroom.activeRombel
                      : list[0],
                  });
                  notify(`Rombel paralel diperbarui menjadi ${list.length} kelas (${list[0]} – ${list[list.length - 1]}).`);
                }}
                className="vista-btn-primary px-4 py-2 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Terapkan {PARALLEL_LETTERS.indexOf(rombelEndLetter) + 1} Rombel Paralel
              </button>
            </div>
          </div>
          </div>

          {/* Complete Student Database (Master Data Wali Kelas + Auto-Sync Guru Mapel) */}
          <StudentDatabaseManager
            school={school}
            classroom={classroom}
            user={user}
            schoolClassrooms={schoolClassrooms}
            onUpdateClassroom={onUpdateClassroom}
            onNotify={notify}
          />
        </div>
      )}

      {/* TAB 3: CP & TP */}
      {activeTab === 'cp_tp' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                Capaian Pembelajaran (CP) &amp; Tujuan Pembelajaran (TP)
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                {classroom.subject} · {classroom.fase} · {classroom.activeRombel} ·{' '}
                <span className="text-[#3f6212] font-semibold">{KURIKULUM_REGULATION_LABEL}</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="load-official-cp-btn"
                onClick={handleLoadOfficialCpPreset}
                className="vista-btn-lime px-3.5 py-2 rounded-md text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Muat CP Resmi 2026/2027 ({classroom.fase})</span>
              </button>
              <button
                type="button"
                disabled={aiLoadingKey === 'cp_tp'}
                onClick={() => handleAiGenerateDoc('cp_tp')}
                className="vista-btn-primary px-4 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {aiLoadingKey === 'cp_tp' ? 'AI sedang menyusun CP...' : 'Susun CP & Rekomendasi TP dengan AI'}
                </span>
              </button>
            </div>
          </div>

          {aiError && (
            <div role="alert" className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
              {aiError}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="cp-textarea" className="block text-xs font-semibold text-slate-700">
              Narasi Capaian Pembelajaran ({classroom.fase})
            </label>
            <textarea
              id="cp-textarea"
              rows={4}
              value={classroom.cpText}
              onChange={(e) => onUpdateClassroom({ ...classroom, cpText: e.target.value })}
              className="vista-input w-full p-3.5 rounded-lg text-sm leading-relaxed"
            />
          </div>

          <div className="space-y-3">
            <h2 className="font-display font-bold text-base text-slate-900">
              Daftar Tujuan Pembelajaran ({classroom.tpList.length} TP · Total {promesStats.totalJp} JP)
            </h2>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
              {classroom.tpList.map((tp) => (
                <div
                  key={tp.id}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-sky-800">{tp.code}</span>
                      <span className="font-display font-semibold text-sm text-slate-900">
                        {tp.title}
                      </span>
                      <span className="text-xs text-slate-500 font-mono">· {tp.jp} JP</span>
                    </div>
                    <p className="text-xs text-slate-600">{tp.summary}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTpId(tp.id);
                        onSelectTab('perangkat_ajar');
                      }}
                      className="vista-btn-secondary px-2.5 py-1.5 rounded text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Buat Modul / LKPD
                    </button>
                    <button
                      type="button"
                      aria-label={`Hapus TP ${tp.code}`}
                      onClick={() =>
                        onUpdateClassroom({
                          ...classroom,
                          tpList: classroom.tpList.filter((item) => item.id !== tp.id),
                        })
                      }
                      className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={handleAddTp} className="vista-panel rounded-lg p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="new-tp-code" className="block text-xs font-semibold text-slate-700">
                Kode TP
              </label>
              <input
                id="new-tp-code"
                type="text"
                required
                value={newTpCode}
                onChange={(e) => setNewTpCode(e.target.value)}
                placeholder="7.5"
                className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-6 space-y-1">
              <label htmlFor="new-tp-title" className="block text-xs font-semibold text-slate-700">
                Judul Tujuan Pembelajaran
              </label>
              <input
                id="new-tp-title"
                type="text"
                required
                value={newTpTitle}
                onChange={(e) => setNewTpTitle(e.target.value)}
                placeholder="Misal: Persamaan Linear Satu Variabel"
                className="vista-input w-full px-3 py-2 rounded-md text-sm"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="new-tp-jp" className="block text-xs font-semibold text-slate-700">
                Alokasi JP
              </label>
              <input
                id="new-tp-jp"
                type="number"
                min={2}
                max={40}
                value={newTpJp}
                onChange={(e) => setNewTpJp(Number(e.target.value))}
                className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="w-full vista-btn-primary py-2 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah TP</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: PERSIAPAN SEMESTER (ATP, PROTA, PROMES 16 MINGGU, SILABUS) */}
      {activeTab === 'semester_plan' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                Persiapan Semester — ATP, Prota, Promes & Silabus
              </h1>
              <p className="text-sm text-slate-600 mt-0.5">
                Semua dokumen otomatis menyambung dengan daftar TP dan dapat diunduh ke Word.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
              {(
                [
                  { id: 'atp', label: 'ATP' },
                  { id: 'prota', label: 'Prota' },
                  { id: 'promes', label: 'Promes (16 Minggu)' },
                  { id: 'silabus', label: 'Silabus' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSemesterSubTab(t.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    semesterSubTab === t.id
                      ? 'vista-btn-primary text-white'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {semesterSubTab === 'promes' ? (
            <div className="space-y-5">
              <div className="vista-panel rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                      <CalendarDays className="w-4 h-4 text-sky-700" />
                      <span>Matriks Program Semester ({classroom.semester} · 16 Minggu Efektif)</span>
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Klik kotak minggu (1–16) untuk memetakan jadwal setiap TP. Total {promesStats.totalJp} JP tersebar di {promesStats.allocatedWeeks} minggu efektif.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const rowsHtml = classroom.tpList
                        .map((tp) => {
                          const wks = (classroom.promesGrid[tp.id] ?? []).join(', ') || '-';
                          return `<tr><td>TP ${escapeHtml(tp.code)}</td><td>${escapeHtml(tp.title)}</td><td>${tp.jp} JP</td><td>Minggu ke: ${wks}</td></tr>`;
                        })
                        .join('');
                      const tableHtml = `<table class="grid"><thead><tr><th>Kode</th><th>Tujuan Pembelajaran</th><th>Alokasi</th><th>Jadwal Minggu Efektif</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
                      const docHtml = buildWordExportHtml(
                        school,
                        classroom,
                        `PROGRAM SEMESTER (PROMES) ${classroom.semester.toUpperCase()}`,
                        tableHtml
                      );
                      triggerFileDownload(
                        `Promes_${classroom.subject}_${classroom.activeRombel.replace(/\s+/g, '_')}.doc`,
                        docHtml,
                        'application/msword;charset=utf-8'
                      );
                      notify('Matriks Promes (.doc) berhasil diunduh.');
                    }}
                    className="vista-btn-secondary px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Tabel Promes (.doc)</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-600">
                        <th className="text-left py-2 pr-3 font-semibold min-w-[180px]">
                          Tujuan Pembelajaran
                        </th>
                        {WEEKS.map((w) => (
                          <th key={w} className="text-center py-2 px-1 font-mono font-semibold w-8">
                            {w}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {classroom.tpList.map((tp) => {
                        const activeWeeks = classroom.promesGrid[tp.id] ?? [];
                        return (
                          <tr key={tp.id}>
                            <td className="py-2.5 pr-3">
                              <div className="font-display font-semibold text-slate-900">
                                TP {tp.code} · {tp.title}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                {tp.jp} JP · {activeWeeks.length} minggu
                              </div>
                            </td>
                            {WEEKS.map((w) => {
                              const active = activeWeeks.includes(w);
                              return (
                                <td key={w} className="p-1 text-center">
                                  <button
                                    type="button"
                                    aria-label={`TP ${tp.code} minggu ${w} ${active ? 'aktif' : 'kosong'}`}
                                    aria-pressed={active}
                                    onClick={() => togglePromesWeek(tp.id, w)}
                                    className={`w-7 h-7 rounded-sm border transition-all cursor-pointer ${
                                      active
                                        ? 'vista-btn-primary border-sky-700'
                                        : 'bg-slate-50 border-slate-200 hover:border-sky-400 hover:bg-sky-50'
                                    }`}
                                  />
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {renderDocEditor('promes', 'Narasi & Catatan Program Semester (Promes)')}
            </div>
          ) : semesterSubTab === 'atp' ? (
            renderDocEditor('atp', 'Alur Tujuan Pembelajaran (ATP)')
          ) : semesterSubTab === 'prota' ? (
            renderDocEditor('prota', 'Program Tahunan (Prota)')
          ) : (
            renderDocEditor('silabus', 'Silabus Mata Pelajaran')
          )}
        </div>
      )}

      {/* TAB 5: MODUL AJAR / RPP & LKPD */}
      {activeTab === 'perangkat_ajar' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                Modul Ajar / RPP & LKPD Berbantuan AI
              </h1>
              <p className="text-sm text-slate-600 mt-0.5">
                Pilih tujuan pembelajaran untuk menyusun Modul Ajar atau LKPD siap cetak dalam hitungan detik.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setPerangkatSubTab('modul_ajar')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  perangkatSubTab === 'modul_ajar'
                    ? 'vista-btn-primary text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                Modul Ajar / RPP
              </button>
              <button
                type="button"
                onClick={() => setPerangkatSubTab('lkpd')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  perangkatSubTab === 'lkpd'
                    ? 'vista-btn-primary text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                LKPD Siswa
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 space-y-2">
              <p className="text-xs font-semibold text-slate-600">Pilih Tujuan Pembelajaran</p>
              {classroom.tpList.map((tp) => {
                const selected = activeTp?.id === tp.id;
                return (
                  <button
                    key={tp.id}
                    type="button"
                    onClick={() => setSelectedTpId(tp.id)}
                    className={`w-full text-left p-3.5 rounded-lg border transition-all cursor-pointer ${
                      selected
                        ? 'bg-sky-50 border-sky-500 ring-1 ring-sky-300'
                        : 'bg-white border-slate-200 hover:border-sky-300'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-bold text-sky-800">TP {tp.code}</span>
                      <span className="font-mono text-slate-500">{tp.jp} JP</span>
                    </div>
                    <p className="font-display font-semibold text-sm text-slate-900 mt-1">
                      {tp.title}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-8">
              {activeTp &&
                renderDocEditor(
                  perangkatSubTab,
                  `${perangkatSubTab === 'modul_ajar' ? 'Modul Ajar / RPP' : 'LKPD'} — TP ${activeTp.code} ${activeTp.title}`,
                  activeTp
                )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: HARIAN KELAS (PRESENSI, JURNAL MENGAJAR, DAFTAR NILAI) */}
      {activeTab === 'harian' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                Harian di Kelas — {classroom.activeRombel}
              </h1>
              <p className="text-sm text-slate-600 mt-0.5">
                Catat presensi, jurnal mengajar, dan nilai siswa langsung dari komputer atau ponsel.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 no-print">
              {(
                [
                  { id: 'presensi', label: 'Presensi QR & WA' },
                  { id: 'leger', label: 'Leger Absensi (Cetak)' },
                  { id: 'jurnal', label: 'Jurnal Mengajar' },
                  { id: 'nilai', label: 'Daftar Nilai' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setHarianSubTab(t.id)}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    harianSubTab === t.id
                      ? 'vista-btn-primary text-white'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Unified Scroll-Entry Control Bar: Dropdown Pilih Kelas & Dropdown Mode Pengisian (Absensi / Nilai / Jurnal) */}
          <div
            data-testid="harian-scroll-entry-bar"
            className="vista-panel rounded-2xl p-4 bg-[#f7fbf2] border border-[#cde6ad] no-print space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#18201b] flex items-center gap-1.5">
                  <ClipboardCheck className="w-4 h-4 text-[#4d7c0f]" />
                  <span>
                    {isWaliKelas
                      ? 'Pengisian Cepat Wali Kelas — Pilih Mapel Diampu & Mode Pengisian'
                      : 'Scroll-Entry Guru Mapel Per Kelas — Pilih Kelas & Mau Isi Absensi atau Nilai'}
                  </span>
                </p>
                <p className="text-[11px] text-[#526558] mt-0.5">
                  {isWaliKelas
                    ? `Data siswa kelas ${classroom.activeRombel} terpadu untuk seluruh mapel yang Anda centang.`
                    : `Siswa tiap kelas ditarik otomatis dari Master Wali Kelas (${school.name}) — pilih kelas di dropdown lalu gulir daftar siswa di bawah untuk mengisi presensi atau nilai.`}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#1e2420] text-[#bef264] text-[11px] font-mono font-bold whitespace-nowrap">
                {activeRombelStudents.length} siswa · Kelas {classroom.activeRombel}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Dropdown 1: Pilih Kelas / Rombel Sekolah */}
              <div className="space-y-1">
                <label
                  htmlFor="harian-rombel-select"
                  className="block text-[11px] font-bold text-[#365314]"
                >
                  1. Pilih Kelas / Rombel Sekolah
                </label>
                <select
                  id="harian-rombel-select"
                  data-testid="harian-rombel-select"
                  value={classroom.activeRombel}
                  onChange={(e) => handleSelectHarianRombel(e.target.value)}
                  className="vista-input w-full px-3 py-2 rounded-xl text-xs font-semibold bg-white"
                >
                  {selectableRombels.map((r) => {
                    const localCount = classroom.students.filter((s) => s.rombel === r).length;
                    const masterCount = (schoolMasterRoster.studentsByRombel[r] || []).length;
                    const countLabel = Math.max(localCount, masterCount);
                    return (
                      <option key={r} value={r}>
                        Kelas {r} ({countLabel} siswa{masterCount > localCount ? ' · Siap Tarik Master' : ''})
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Dropdown 2: Pilih Mau Isi Nilai atau Absensi */}
              <div className="space-y-1">
                <label
                  htmlFor="harian-mode-select"
                  className="block text-[11px] font-bold text-[#365314]"
                >
                  2. Pilih Pengisian (Absensi / Nilai / Jurnal)
                </label>
                <select
                  id="harian-mode-select"
                  data-testid="harian-mode-select"
                  value={harianSubTab}
                  onChange={(e) => {
                    const nextMode = e.target.value as 'presensi' | 'leger' | 'jurnal' | 'nilai';
                    setHarianSubTab(nextMode);
                    if (nextMode === 'nilai') setNilaiViewMode('input');
                  }}
                  className="vista-input w-full px-3 py-2 rounded-xl text-xs font-semibold bg-white"
                >
                  <option value="presensi">Isi Presensi / Absensi Kelas (Scroll Per Kelas)</option>
                  <option value="nilai">Isi Nilai Mapel — TP &amp; Sumatif (Scroll Per Kelas)</option>
                  <option value="leger">Leger Absensi Bulanan / Semester (Cetak)</option>
                  <option value="jurnal">Catat Jurnal Mengajar Pertemuan</option>
                </select>
              </div>

              {/* Dropdown 3: Wali Kelas Checked Subject Picker OR Guru Mapel Active Subject Badge */}
              {isWaliKelas ? (
                <div className="space-y-1">
                  <label
                    htmlFor="wali-grade-subject-select"
                    className="block text-[11px] font-bold text-[#365314]"
                  >
                    3. Mapel yang Diampu Wali Kelas ({activeSubjectList.length})
                  </label>
                  <select
                    id="wali-grade-subject-select"
                    data-testid="wali-grade-subject-select"
                    value={classroom.subject}
                    onChange={(e) => handleSwitchSubject(e.target.value)}
                    className="vista-input w-full px-3 py-2 rounded-xl text-xs font-semibold bg-white"
                  >
                    {activeSubjectList.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-1">
                  <span className="block text-[11px] font-bold text-[#365314]">
                    3. Mata Pelajaran Aktif (Guru Mapel)
                  </span>
                  <div className="px-3 py-2 rounded-xl bg-white border border-[#cde6ad] text-xs font-bold text-[#18201b] flex items-center justify-between gap-2">
                    <span className="truncate">{classroom.subject}</span>
                    <span className="text-[10px] font-normal text-[#4d7c0f] whitespace-nowrap">
                      Sinkron Leger Wali
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {harianSubTab === 'presensi' && (
            <QrAttendancePanel
              user={user}
              school={school}
              classroom={classroom}
              onUpdateClassroom={onUpdateClassroom}
              onNotify={notify}
              onOpenStudentDatabase={() => onSelectTab('data_kelas')}
            />
          )}

          {harianSubTab === 'leger' && (
            <AttendanceLegerPanel
              user={user}
              school={school}
              classroom={classroom}
              onNotify={notify}
            />
          )}

          {harianSubTab === 'jurnal' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <form onSubmit={handleSaveJournalSubmit} className="lg:col-span-5 vista-panel rounded-xl p-5 space-y-3.5">
                <h2 className="font-display font-bold text-base text-slate-900">
                  Catat Jurnal Mengajar Baru
                </h2>
                <div className="space-y-1">
                  <label htmlFor="jrn-date" className="block text-xs font-semibold text-slate-700">
                    Tanggal Pertemuan
                  </label>
                  <input
                    id="jrn-date"
                    type="date"
                    required
                    value={journalDate}
                    onChange={(e) => setJournalDate(e.target.value)}
                    className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="jrn-topic" className="block text-xs font-semibold text-slate-700">
                    Materi / Topik Pembelajaran
                  </label>
                  <input
                    id="jrn-topic"
                    type="text"
                    required
                    value={journalTopic}
                    onChange={(e) => setJournalTopic(e.target.value)}
                    className="vista-input w-full px-3 py-2 rounded-md text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="jrn-act" className="block text-xs font-semibold text-slate-700">
                    Kegiatan di Kelas
                  </label>
                  <textarea
                    id="jrn-act"
                    rows={3}
                    value={journalActivity}
                    onChange={(e) => setJournalActivity(e.target.value)}
                    className="vista-input w-full p-2.5 rounded-md text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="jrn-note" className="block text-xs font-semibold text-slate-700">
                    Catatan Refleksi / Tindak Lanjut
                  </label>
                  <textarea
                    id="jrn-note"
                    rows={2}
                    value={journalNotes}
                    onChange={(e) => setJournalNotes(e.target.value)}
                    placeholder="Catat ketercapaian atau siswa yang perlu bimbingan..."
                    className="vista-input w-full p-2.5 rounded-md text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full vista-btn-primary py-2.5 px-4 rounded-md text-sm font-semibold cursor-pointer"
                >
                  Simpan Jurnal Mengajar
                </button>
              </form>

              <div className="lg:col-span-7 space-y-3">
                <h2 className="font-display font-bold text-base text-slate-900">
                  Riwayat Jurnal ({journals.length} Pertemuan)
                </h2>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
                  {journals.map((j) => (
                    <div key={j.id} className="p-4 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-sky-800">
                          {j.date} · {j.rombel}
                        </span>
                        <span className="font-mono">
                          H:{j.hadirCount} · I:{j.izinCount} · S:{j.sakitCount} · A:{j.alpaCount}
                        </span>
                      </div>
                      <p className="font-display font-semibold text-sm text-slate-900">{j.topic}</p>
                      <p className="text-xs text-slate-700">{j.activity}</p>
                      {j.notes && <p className="text-xs text-slate-500">Catatan: {j.notes}</p>}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {harianSubTab === 'nilai' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 no-print">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setNilaiViewMode('input')}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      nilaiViewMode === 'input'
                        ? 'vista-btn-primary text-white'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    Input Nilai Cepat
                  </button>
                  <button
                    type="button"
                    onClick={() => setNilaiViewMode('cetak')}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      nilaiViewMode === 'cetak'
                        ? 'vista-btn-primary text-white'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    Format Cetak Nilai (Guru Mapel &amp; Wali Kelas)
                  </button>
                </div>

                {nilaiViewMode === 'input' && (
                  <button
                    type="button"
                    onClick={() => onSelectTab('rapor')}
                    className="vista-btn-secondary px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer"
                  >
                    Lihat Deskripsi Rapor Otomatis
                  </button>
                )}
              </div>

              {nilaiViewMode === 'cetak' ? (
                <ClassGradeListPanel
                  user={user}
                  school={school}
                  classroom={classroom}
                  schoolClassrooms={schoolClassrooms}
                  schoolExtracurriculars={schoolExtracurriculars}
                  onUpdateClassroom={onUpdateClassroom}
                  onNotify={notify}
                />
              ) : (
                <>
                  {/* Finalize / Lock Grade Submission Bar for Guru Mapel */}
                  {!isWaliKelas && (
                    <div
                      data-testid="mapel-submission-bar"
                      className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 no-print ${
                        isCurrentRombelLocked
                          ? 'bg-emerald-50 border-emerald-300'
                          : 'bg-[#f7fbf2] border-[#cde6ad]'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-[#18201b] flex items-center gap-1.5">
                            {isCurrentRombelLocked ? (
                              <Lock className="w-4 h-4 text-emerald-700" />
                            ) : (
                              <Send className="w-4 h-4 text-[#4d7c0f]" />
                            )}
                            <span>
                              Setoran Nilai ke Wali Kelas · {classroom.subject} ({classroom.activeRombel})
                            </span>
                          </span>
                          {isCurrentRombelLocked ? (
                            <span
                              data-testid="mapel-locked-badge"
                              className="px-2.5 py-0.5 rounded-full bg-emerald-700 text-white text-[11px] font-bold"
                            >
                              Terkirim &amp; Terkunci
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                              Draft — Belum Difinalisasi
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#4b5d51]">
                          Progres kelas {classroom.activeRombel}:{' '}
                          <strong>
                            {rombelGradingProgress.gradedCount}/{rombelGradingProgress.studentCount} siswa dinilai
                          </strong>
                          {rombelGradingProgress.averageScore > 0
                            ? ` · Rata-rata ${rombelGradingProgress.averageScore}`
                            : ''}
                          {isCurrentRombelLocked && currentSubmission?.submittedAt
                            ? ` · Dikirim ${new Date(currentSubmission.submittedAt).toLocaleString('id-ID', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}`
                            : ' · Klik Finalisasi agar Wali Kelas melihat nilai ini siap ditarik ke Leger.'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label="Periode pelaporan nilai Guru Mapel"
                          data-testid="mapel-period-select"
                          value={gradingPeriod}
                          onChange={(e) => setGradingPeriod(e.target.value as GradingPeriodKey)}
                          className="vista-input px-2.5 py-2 rounded-xl text-xs font-semibold bg-white"
                        >
                          {GRADING_PERIOD_OPTIONS.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        {isCurrentRombelLocked ? (
                          <button
                            type="button"
                            data-testid="mapel-reopen-btn"
                            onClick={handleReopenMapelGrades}
                            className="vista-btn-secondary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Unlock className="w-3.5 h-3.5 text-amber-700" />
                            <span>Buka Kunci / Revisi</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid="mapel-finalize-btn"
                            onClick={handleFinalizeMapelGrades}
                            className="vista-btn-lime px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Kirim / Finalisasi Nilai ke Wali Kelas</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {isWaliKelas && (
                    <div className="rounded-xl border border-[#cde6ad] bg-[#f7fbf2] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs no-print">
                      <span className="text-[#365314]">
                        Ingin memantau Guru Mapel &amp; Eskul mana saja yang <strong>sudah finalisasi atau belum setor nilai</strong> untuk Kelas {classroom.activeRombel}?
                      </span>
                      <button
                        type="button"
                        onClick={() => setNilaiViewMode('cetak')}
                        className="vista-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Buka Pantauan Setoran &amp; Leger Wali Kelas
                      </button>
                    </div>
                  )}

                  <div
                    data-testid="scroll-entry-grade-panel"
                    className="border border-slate-200 rounded-xl overflow-hidden bg-white"
                  >
                    <div className="px-4 py-2.5 bg-[#f7fbf2] border-b border-[#cde6ad] flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#18201b]">
                        Scroll-Entry Nilai · {classroom.subject} · Kelas {classroom.activeRombel} ({activeRombelStudents.length} siswa)
                        {isCurrentRombelLocked ? ' · TERKUNCI' : ''}
                      </span>
                      <span className="text-[11px] text-[#4b5d51]">
                        {isCurrentRombelLocked
                          ? 'Nilai sudah difinalisasi ke Wali Kelas. Klik "Buka Kunci / Revisi" di atas jika ingin mengubah nilai.'
                          : 'Gulir daftar siswa ke bawah untuk mengisi TP & Sumatif — tersimpan otomatis & siap ditarik ke Leger Wali Kelas.'}
                      </span>
                    </div>
                    <div className="max-h-[480px] overflow-y-auto overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-xs text-slate-600 shadow-2xs">
                          <tr>
                            <th className="text-center py-2.5 px-2 font-semibold w-10">No</th>
                            <th className="text-left py-2.5 px-4 font-semibold min-w-[180px]">Nama Siswa &amp; NISN</th>
                            {classroom.tpList.map((tp) => (
                              <th key={tp.id} className="text-center py-2.5 px-2 font-mono font-semibold">
                                TP {tp.code}
                              </th>
                            ))}
                            <th className="text-center py-2.5 px-2 font-semibold">Sumatif</th>
                            <th className="text-right py-2.5 px-4 font-semibold">Rata-rata</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activeRombelStudents.length === 0 ? (
                            <tr>
                              <td
                                colSpan={classroom.tpList.length + 4}
                                className="py-8 px-4 text-center text-xs text-slate-500"
                              >
                                Belum ada siswa di Kelas {classroom.activeRombel}. Pilih kelas lain pada dropdown di atas atau pastikan Wali Kelas sudah mengisi Master Data Siswa.
                              </td>
                            </tr>
                          ) : (
                            activeRombelStudents.map((stu, idx) => {
                              const avg = calculateStudentAverage(stu, classroom.tpList);
                              return (
                                <tr key={stu.id} className="hover:bg-[#f7fbf2]/70">
                                  <td className="py-2 px-2 text-center font-mono text-xs text-slate-500">
                                    {idx + 1}
                                  </td>
                                  <td className="py-2 px-4">
                                    <p className="font-medium text-slate-900">{stu.name}</p>
                                    <p className="font-mono text-[11px] text-slate-500">
                                      NISN {stu.nisn} · {stu.rombel}
                                    </p>
                                  </td>
                                  {classroom.tpList.map((tp) => (
                                    <td key={tp.id} className="py-2 px-2 text-center">
                                      <input
                                        type="number"
                                        min={0}
                                        max={100}
                                        disabled={isCurrentRombelLocked}
                                        aria-label={`Nilai ${stu.name} TP ${tp.code}`}
                                        value={stu.scores[tp.id] ?? 0}
                                        onChange={(e) => {
                                          if (isCurrentRombelLocked) return;
                                          const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                                          onUpdateClassroom({
                                            ...classroom,
                                            students: classroom.students.map((s) =>
                                              s.id === stu.id
                                                ? { ...s, scores: { ...s.scores, [tp.id]: val } }
                                                : s
                                            ),
                                          });
                                        }}
                                        className="vista-input w-16 px-2 py-1 rounded text-center font-mono text-xs tabular-nums disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                                      />
                                    </td>
                                  ))}
                                  <td className="py-2 px-2 text-center">
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      disabled={isCurrentRombelLocked}
                                      aria-label={`Nilai Sumatif ${stu.name}`}
                                      value={stu.sumatif}
                                      onChange={(e) => {
                                        if (isCurrentRombelLocked) return;
                                        const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                                        onUpdateClassroom({
                                          ...classroom,
                                          students: classroom.students.map((s) =>
                                            s.id === stu.id ? { ...s, sumatif: val } : s
                                          ),
                                        });
                                      }}
                                      className="vista-input w-16 px-2 py-1 rounded text-center font-mono text-xs tabular-nums disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                                    />
                                  </td>
                                  <td
                                    className={`py-2 px-4 text-right font-mono font-bold tabular-nums ${
                                      avg < classroom.kktp ? 'text-amber-700' : 'text-[#365314]'
                                    }`}
                                  >
                                    {avg}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setNilaiViewMode('cetak')}
                      className="vista-btn-lime px-4 py-2 rounded-md text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Buka Format Cetak Daftar Nilai per Kelas</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectTab('rapor')}
                      className="vista-btn-primary px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
                    >
                      Lihat Deskripsi Rapor Otomatis
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 7: DESKRIPSI RAPOR & REKAP NILAI */}
      {activeTab === 'rapor' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                Deskripsi Rapor & Rekap Nilai · {classroom.activeRombel}
              </h1>
              <p className="text-sm text-slate-600 mt-0.5">
                Deskripsi rapor setiap siswa otomatis tersusun dari capaian TP tertinggi dan yang perlu pendampingan (KKTP {classroom.kktp}).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setHarianSubTab('nilai');
                  setNilaiViewMode('cetak');
                  onSelectTab('harian');
                }}
                className="vista-btn-lime px-4 py-2 rounded-md text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Daftar Nilai per Kelas</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadReportCsv}
                className="vista-btn-primary px-4 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Ekspor Rekap e-Rapor (.csv)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const tableRows = classroom.students
                    .map(
                      (s) =>
                        `<tr><td>${escapeHtml(s.nisn)}</td><td>${escapeHtml(s.name)}</td><td>${calculateStudentAverage(s, classroom.tpList)}</td><td>${escapeHtml(generateReportDescription(s, classroom.tpList, classroom.kktp))}</td></tr>`
                    )
                    .join('');
                  const html = buildWordExportHtml(
                    school,
                    classroom,
                    `REKAP NILAI & DESKRIPSI RAPOR — ${classroom.activeRombel}`,
                    `<table class="grid"><thead><tr><th>NISN</th><th>Nama Siswa</th><th>Nilai Akhir</th><th>Deskripsi Capaian Kompetensi</th></tr></thead><tbody>${tableRows}</tbody></table>`
                  );
                  triggerFileDownload(
                    `Rekap_Rapor_${classroom.subject}_${classroom.activeRombel.replace(/\s+/g, '_')}.doc`,
                    html,
                    'application/msword;charset=utf-8'
                  );
                  notify('Rekap Nilai Rapor Word (.doc) berhasil diunduh.');
                }}
                className="vista-btn-secondary px-4 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh Word (.doc)</span>
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {classroom.students.map((stu) => {
              const avg = calculateStudentAverage(stu, classroom.tpList);
              const autoDesc = generateReportDescription(stu, classroom.tpList, classroom.kktp);
              return (
                <div key={stu.id} className="vista-panel rounded-lg p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-display font-bold text-sm text-slate-900">{stu.name}</p>
                      <p className="text-xs text-slate-500 font-mono">
                        NISN {stu.nisn} · {stu.rombel} · {avg >= classroom.kktp ? 'Tuntas KKTP' : 'Perlu Bimbingan'}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-xl font-bold tabular-nums ${
                        avg >= classroom.kktp ? 'text-sky-700' : 'text-amber-700'
                      }`}
                    >
                      {avg}
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    aria-label={`Deskripsi rapor ${stu.name}`}
                    value={stu.customDescription ?? autoDesc}
                    onChange={(e) =>
                      onUpdateClassroom({
                        ...classroom,
                        students: classroom.students.map((s) =>
                          s.id === stu.id ? { ...s, customDescription: e.target.value } : s
                        ),
                      })
                    }
                    className="vista-input w-full p-2.5 rounded-md text-xs leading-relaxed"
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 8: PAKET SIAP SUPERVISI & FORMAT SEKOLAH */}
      {activeTab === 'supervisi' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Paket Siap Supervisi
                </h1>
                <p className="text-sm text-slate-600 mt-0.5">
                  Kelengkapan berkas semester {classroom.semester}: {readiness.completedCount} dari {readiness.totalCount} komponen siap ({readiness.percentage}%).
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadSupervisionBundle}
                className="vista-btn-primary px-4 py-2.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Unduh Paket Lengkap (.doc)</span>
              </button>
            </div>

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
              {readiness.items.map((item) => (
                <div key={item.key} className="p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                        item.ready
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-100 text-slate-400'
                      }`}
                    >
                      {item.ready ? <Check className="w-3.5 h-3.5" /> : <ListChecks className="w-3.5 h-3.5" />}
                    </span>
                    <div className="min-w-0">
                      <p className="font-display font-semibold text-sm text-slate-900 truncate">
                        {item.label}
                      </p>
                      <p className="text-xs text-slate-500">{item.detail}</p>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap ${
                      item.ready ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {item.ready ? 'Sudah ada' : 'Belum lengkap'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Format Kop Surat Sekolah Preview & Editor */}
          <div className="lg:col-span-5 space-y-4">
            <div className="vista-panel rounded-xl p-5 space-y-4">
              <div>
                <h2 className="font-display font-bold text-base text-slate-900">
                  Format Kop Surat Sekolah
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Otomatis tercetak pada setiap file Word & lembar soal sekolah Anda.
                </p>
              </div>

              {/* Official School Header & Signature Live Preview */}
              <div className="print-paper-preview print-only-sheet bg-white border border-slate-300 rounded-md p-4 space-y-4">
                <KopSuratBlock school={school} compact />
                <PrincipalSignatureBlock
                  school={school}
                  teacherName={user.displayName}
                  teacherNip={user.nipOrNisn}
                  compact
                />
              </div>

              <div className="space-y-2.5 text-xs no-print">
                <div className="p-2.5 rounded-lg bg-[#f4faec] border border-[#d6e8bf] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#2d480d]">Identitas Sekolah &amp; ID Key NPSN</span>
                    <span className="font-mono text-[11px] text-[#3f6212]">
                      {buildCanonicalSchoolIdFromNpsn(schoolNpsnDraft || school.npsn || school.schoolCode)}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="kop-school-name" className="block font-semibold text-slate-700">
                      Nama Satuan Pendidikan
                    </label>
                    <input
                      id="kop-school-name"
                      type="text"
                      value={schoolNameDraft}
                      onChange={(e) => {
                        const next = e.target.value;
                        setSchoolNameDraft(next);
                        if (/\b(SD|SDN|SDS|MI|SMP|SMPN|MTS|SMA|SMAN|MAN|SMK)\b/i.test(next)) {
                          setSchoolLevelDraft(inferEducationLevelFromName(next));
                        }
                      }}
                      placeholder="Contoh: SD Negeri 02 Kedung Waringin"
                      className="vista-input w-full px-3 py-1.5 rounded-md text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label htmlFor="kop-school-npsn" className="block font-semibold text-slate-700">
                        NPSN Sekolah
                      </label>
                      <input
                        id="kop-school-npsn"
                        type="text"
                        value={schoolNpsnDraft}
                        onChange={(e) => setSchoolNpsnDraft(e.target.value)}
                        placeholder="8 digit NPSN"
                        className="vista-input w-full px-3 py-1.5 rounded-md text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="kop-school-level" className="block font-semibold text-slate-700">
                        Jenjang Sekolah
                      </label>
                      <select
                        id="kop-school-level"
                        value={schoolLevelDraft}
                        onChange={(e) => setSchoolLevelDraft(e.target.value as EducationLevel)}
                        className="vista-input w-full px-2.5 py-1.5 rounded-md text-xs font-semibold"
                      >
                        {EDUCATION_LEVEL_OPTIONS.map((opt) => (
                          <option key={opt.level} value={opt.level}>
                            {opt.shortLabel} ({opt.gradeRangeLabel})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const cleanNpsn = schoolNpsnDraft.trim();
                      const cleanName = schoolNameDraft.trim();
                      if (cleanNpsn.length < 5) {
                        notify('Masukkan NPSN minimal 5 karakter sebagai ID Key sekolah.');
                        return;
                      }
                      onUpdateSchoolHeader({
                        name: cleanName || school.name,
                        npsn: cleanNpsn,
                        schoolCode: cleanNpsn,
                        educationLevel: schoolLevelDraft,
                      });
                      notify(
                        `Sekolah & ID Key NPSN (${buildCanonicalSchoolIdFromNpsn(cleanNpsn)}) diselaraskan dan disimpan.`
                      );
                    }}
                    className="w-full vista-btn-primary py-1.5 px-3 rounded-md text-xs font-semibold cursor-pointer"
                  >
                    Simpan &amp; Selaraskan NPSN Sekolah
                  </button>
                </div>

                <div className="pb-2 border-b border-[#e5ede7]">
                  <p className="font-semibold text-slate-700 mb-1.5">Logo Kop Surat Sekolah</p>
                  <SchoolLogoUploader
                    logoUrl={school.logoUrl}
                    schoolName={school.name}
                    onChangeLogo={(logoUrl) => onUpdateSchoolHeader({ logoUrl })}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="kop-regency" className="block font-semibold text-slate-700">
                    Baris Instansi / Dinas Pendidikan
                  </label>
                  <input
                    id="kop-regency"
                    type="text"
                    value={school.regencyHeader}
                    onChange={(e) => onUpdateSchoolHeader({ regencyHeader: e.target.value })}
                    className="vista-input w-full px-3 py-2 rounded-md text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="kop-addr" className="block font-semibold text-slate-700">
                    Alamat Sekolah
                  </label>
                  <input
                    id="kop-addr"
                    type="text"
                    value={school.address}
                    onChange={(e) => onUpdateSchoolHeader({ address: e.target.value })}
                    className="vista-input w-full px-3 py-2 rounded-md text-xs"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label htmlFor="kop-kepsek" className="block font-semibold text-slate-700">
                      Nama Kepala Sekolah
                    </label>
                    <input
                      id="kop-kepsek"
                      type="text"
                      value={school.principalName}
                      onChange={(e) => onUpdateSchoolHeader({ principalName: e.target.value })}
                      className="vista-input w-full px-3 py-2 rounded-md text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="kop-kepsek-nip" className="block font-semibold text-slate-700">
                      NIP Kepala Sekolah
                    </label>
                    <input
                      id="kop-kepsek-nip"
                      type="text"
                      value={school.principalNip}
                      onChange={(e) => onUpdateSchoolHeader({ principalNip: e.target.value })}
                      className="vista-input w-full px-3 py-2 rounded-md text-xs font-mono"
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => window.print()}
                className="w-full vista-btn-secondary py-2 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Pratinjau Format</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB EKSTRAKURIKULER (ESKUL) — MENDUKUNG > 5 / TAK TERBATAS PROGRAM SEKOLAH */}
      {activeTab === 'eskul' && onSaveExtracurricular && onDeleteExtracurricular && (
        <ExtracurricularPanel
          user={user}
          school={school}
          programs={schoolExtracurriculars}
          schoolClassrooms={schoolClassrooms.length > 0 ? schoolClassrooms : [classroom]}
          onSaveProgram={onSaveExtracurricular}
          onDeleteProgram={onDeleteExtracurricular}
          onNotify={notify}
        />
      )}
    </div>
  );
};
