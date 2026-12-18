import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Award,
  BookOpen,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  FileSpreadsheet,
  ImagePlus,
  Lock,
  MapPin,
  Plus,
  Printer,
  Save,
  Send,
  Trash2,
  Trophy,
  Unlock,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  AttendanceStatus,
  Classroom,
  ExtracurricularCategory,
  ExtracurricularGrade,
  ExtracurricularMember,
  ExtracurricularPhoto,
  ExtracurricularProgram,
  GradingPeriodKey,
  School,
  UserProfile,
} from '../types';
import {
  DEFAULT_EXTRACURRICULAR_CATALOG,
  EXTRACURRICULAR_CATEGORIES,
  getGradeLevelsByEducationLevel,
  inferEducationLevelFromName,
} from '../utils/kurikulum2026';
import {
  buildExtracurricularWordHtml,
  buildSchoolMasterStudentRoster,
  downloadEskulGradeImportTemplate,
  parseEskulGradeImportRows,
} from '../utils/studentExcelAndLeger';
import {
  computeEskulRombelGradingProgress,
  finalizeEskulGradesForRombel,
  getDefaultGradingPeriod,
  getEskulSubmissionRecord,
  getGradingPeriodLabel,
  GRADING_PERIOD_OPTIONS,
  reopenEskulGradesForRombel,
} from '../utils/gradeSubmission';
import { compressImageFile, triggerFileDownload } from '../services/aiClient';
import { KopSuratBlock, PrincipalSignatureBlock } from './KopSuratBlock';

interface ExtracurricularPanelProps {
  user: UserProfile;
  school: School;
  schoolClassrooms: Classroom[];
  programs: ExtracurricularProgram[];
  onSaveProgram: (program: ExtracurricularProgram) => void;
  onDeleteProgram: (programId: string) => void;
  onNotify: (msg: string) => void;
}

type EskulSubTab = 'peserta_nilai' | 'absensi' | 'kurikulum' | 'foto' | 'cetak';

const GRADE_OPTIONS: ExtracurricularGrade[] = [
  'Sangat Baik',
  'Baik',
  'Cukup',
  'Perlu Bimbingan',
];

function buildDefaultEskulNote(programName: string, grade: ExtracurricularGrade): string {
  if (grade === 'Sangat Baik') {
    return `Sangat aktif, terampil, dan menunjukkan kepemimpinan positif dalam kegiatan ${programName}.`;
  }
  if (grade === 'Baik') {
    return `Mengikuti latihan ${programName} secara disiplin dan menunjukkan perkembangan keterampilan yang baik.`;
  }
  if (grade === 'Cukup') {
    return `Cukup aktif mengikuti kegiatan ${programName}, perlu meningkatkan konsistensi latihan.`;
  }
  return `Memerlukan motivasi dan pendampingan kehadiran lebih lanjut dalam kegiatan ${programName}.`;
}

export const ExtracurricularPanel: React.FC<ExtracurricularPanelProps> = ({
  user,
  school,
  schoolClassrooms,
  programs,
  onSaveProgram,
  onDeleteProgram,
  onNotify,
}) => {
  const [selectedProgramId, setSelectedProgramId] = useState<string>(programs[0]?.id || '');
  const [activeSubTab, setActiveSubTab] = useState<EskulSubTab>('peserta_nilai');
  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);

  // Create new Extracurricular form state
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<ExtracurricularCategory>('Olahraga');
  const [newCoachName, setNewCoachName] = useState(user.displayName);
  const [newSchedule, setNewSchedule] = useState('Jumat, 14.30 - 16.00 WIB');
  const [newLocation, setNewLocation] = useState('Lapangan / Aula Sekolah');
  const [newDescription, setNewDescription] = useState('');

  const schoolLevel = school.educationLevel || inferEducationLevelFromName(school.name);
  const schoolGradeLevels = useMemo(
    () => getGradeLevelsByEducationLevel(schoolLevel),
    [schoolLevel]
  );

  // Grade-level / rombel filter for school-wide Master Wali Kelas student directory
  const [rosterGradeFilter, setRosterGradeFilter] = useState<string>('ALL');
  const [pickStudentKey, setPickStudentKey] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualNisn, setManualNisn] = useState('');
  const [manualNis, setManualNis] = useState('');
  const [manualRombel, setManualRombel] = useState(`${schoolGradeLevels[0] || 'VII'} A`);

  // Attendance date picker & Grading Period
  const [attendanceDate, setAttendanceDate] = useState<string>(
    () => new Date().toISOString().slice(0, 10)
  );
  const [gradingPeriod, setGradingPeriod] = useState<GradingPeriodKey>(
    () => school.activeGradingPeriod || getDefaultGradingPeriod(school.semester)
  );

  // Curriculum editor draft
  const [draftTargetGrades, setDraftTargetGrades] = useState<string[]>([]);
  const [draftObjective, setDraftObjective] = useState('');
  const [draftCompetencies, setDraftCompetencies] = useState('');
  const [draftSemesterProgram, setDraftSemesterProgram] = useState('');
  const [draftSchedule, setDraftSchedule] = useState('');
  const [draftLocation, setDraftLocation] = useState('');

  // Activity photos upload state
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoDate, setPhotoDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const eskulExcelInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (programs.length === 0) {
      setSelectedProgramId('');
      return;
    }
    if (!programs.some((p) => p.id === selectedProgramId)) {
      setSelectedProgramId(programs[0].id);
    }
  }, [programs, selectedProgramId]);

  const activeProgram = useMemo(
    () => programs.find((p) => p.id === selectedProgramId) || programs[0] || null,
    [programs, selectedProgramId]
  );

  // Sync curriculum draft when active program changes
  useEffect(() => {
    if (!activeProgram) return;
    setDraftTargetGrades(activeProgram.targetGrades || []);
    setDraftObjective(
      activeProgram.curriculum?.objective ||
        `Mengembangkan minat, bakat, karakter, dan keterampilan peserta didik melalui kegiatan ${activeProgram.name}.`
    );
    setDraftCompetencies(
      activeProgram.curriculum?.targetCompetencies ||
        `Penguasaan teknik dasar, disiplin kehadiran, kerja sama tim, dan partisipasi aktif pada ${activeProgram.name}.`
    );
    setDraftSemesterProgram(
      activeProgram.curriculum?.semesterProgram ||
        `Bulan 1: Pengenalan dasar & pembinaan kedisiplinan\nBulan 2: Latihan keterampilan inti\nBulan 3: Uji praktik & kolaborasi tim\nBulan 4: Pentas / evaluasi capaian semester`
    );
    setDraftSchedule(activeProgram.schedule);
    setDraftLocation(activeProgram.location);
  }, [activeProgram?.id]);

  // Authoritative school-wide Master Data Siswa from Wali Kelas (no manual re-entry needed)
  const schoolMasterRoster = useMemo(
    () => buildSchoolMasterStudentRoster(schoolClassrooms),
    [schoolClassrooms]
  );

  const schoolStudentPool = useMemo(
    () =>
      schoolMasterRoster.students.map((stu) => ({
        nisn: stu.nisn,
        nis: stu.indukNumber,
        name: stu.name,
        rombel: stu.rombel,
        gradeLevel: stu.gradeLevel,
      })),
    [schoolMasterRoster]
  );

  const availableRombelFilters = useMemo(() => {
    const set = new Set<string>();
    for (const s of schoolStudentPool) {
      if (s.rombel) set.add(s.rombel);
    }
    return Array.from(set).sort();
  }, [schoolStudentPool]);

  const filteredStudentPool = useMemo(() => {
    if (rosterGradeFilter === 'ALL') return schoolStudentPool;
    return schoolStudentPool.filter(
      (s) => s.rombel === rosterGradeFilter || s.gradeLevel === rosterGradeFilter
    );
  }, [schoolStudentPool, rosterGradeFilter]);

  const allSelectableEskulClasses = useMemo(() => {
    const set = new Set<string>(availableRombelFilters);
    for (const m of activeProgram?.members || []) {
      if (m.rombel) set.add(m.rombel);
    }
    return Array.from(set).sort();
  }, [availableRombelFilters, activeProgram?.members]);

  const visibleEskulMembers = useMemo(() => {
    const members = activeProgram?.members || [];
    if (rosterGradeFilter === 'ALL') return members;
    return members.filter((m) => m.rombel === rosterGradeFilter);
  }, [activeProgram?.members, rosterGradeFilter]);

  const unenrolledInFilterCount = useMemo(() => {
    if (!activeProgram) return 0;
    const existingKeys = new Set(
      activeProgram.members.map((m) => (m.studentNisn || m.studentName).trim().toLowerCase())
    );
    return filteredStudentPool.filter(
      (stu) => !existingKeys.has((stu.nisn || stu.name).trim().toLowerCase())
    ).length;
  }, [activeProgram, filteredStudentPool]);

  const eskulSubmission = useMemo(() => {
    if (!activeProgram) return undefined;
    return getEskulSubmissionRecord(activeProgram, gradingPeriod, rosterGradeFilter || 'ALL');
  }, [activeProgram, gradingPeriod, rosterGradeFilter]);

  const eskulGradingProgress = useMemo(() => {
    if (!activeProgram) {
      return { studentCount: 0, gradedCount: 0, averageScore: 0, isComplete: false };
    }
    return computeEskulRombelGradingProgress(activeProgram, rosterGradeFilter || 'ALL');
  }, [activeProgram, rosterGradeFilter]);

  const isEskulLocked = eskulSubmission?.status === 'submitted';

  const handleFinalizeEskulGrades = () => {
    if (!activeProgram) return;
    const target = rosterGradeFilter || 'ALL';
    if (visibleEskulMembers.length === 0) {
      onNotify('Belum ada peserta pada filter kelas tersebut untuk difinalisasi.');
      return;
    }
    const { updatedProgram } = finalizeEskulGradesForRombel(
      activeProgram,
      target,
      gradingPeriod,
      user
    );
    onSaveProgram(updatedProgram);
    onNotify(
      `Nilai Eskul ${activeProgram.name} (${target === 'ALL' ? 'Semua Kelas' : `Kelas ${target}`} · ${getGradingPeriodLabel(gradingPeriod)}) resmi dikirim & dikunci ke Wali Kelas.`
    );
  };

  const handleReopenEskulGrades = () => {
    if (!activeProgram) return;
    const target = rosterGradeFilter || 'ALL';
    const updated = reopenEskulGradesForRombel(activeProgram, target, gradingPeriod);
    onSaveProgram(updated);
    onNotify(
      `Kunci nilai Eskul ${activeProgram.name} (${target === 'ALL' ? 'Semua Kelas' : `Kelas ${target}`}) dibuka kembali untuk revisi.`
    );
  };

  const totalMembersAcrossSchool = useMemo(
    () => programs.reduce((acc, p) => acc + p.members.length, 0),
    [programs]
  );

  const handleCreateProgram = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (cleanName.length < 2) return;
    const created: ExtracurricularProgram = {
      id: `eskul-${Date.now()}`,
      schoolId: school.id,
      name: cleanName,
      category: newCategory,
      coachUid: user.uid,
      coachName: newCoachName.trim() || user.displayName,
      coachNip: user.nipOrNisn,
      schedule: newSchedule.trim() || 'Sesuai jadwal sekolah',
      location: newLocation.trim() || 'Lingkungan Sekolah',
      description:
        newDescription.trim() ||
        `Kegiatan pengembangan minat, bakat, dan karakter siswa melalui ekstrakurikuler ${cleanName}.`,
      targetGrades: [],
      curriculum: {
        objective: `Membina bakat, minat, dan karakter siswa melalui ${cleanName}.`,
        targetCompetencies: `Penguasaan keterampilan dasar, kedisiplinan, dan kerja sama dalam ${cleanName}.`,
        semesterProgram: `Bulan 1: Pengenalan & dasar\nBulan 2: Latihan rutin\nBulan 3: Proyek/praktik\nBulan 4: Evaluasi semester`,
      },
      attendanceLog: {},
      photos: [],
      members: [],
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    onSaveProgram(created);
    setSelectedProgramId(created.id);
    setShowCreateForm(false);
    setNewName('');
    setNewDescription('');
    onNotify(
      `Ekstrakurikuler "${created.name}" berhasil ditambahkan (${programs.length + 1} eskul aktif di sekolah).`
    );
  };

  const handleAddMemberFromPool = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProgram) return;

    let studentName = manualName.trim();
    let studentNisn = manualNisn.trim();
    let studentNis = manualNis.trim();
    let rombel = manualRombel.trim() || 'VII A';

    if (pickStudentKey) {
      const picked = schoolStudentPool.find((s) => `${s.nisn}|${s.name}` === pickStudentKey);
      if (picked) {
        studentName = picked.name;
        studentNisn = picked.nisn;
        studentNis = picked.nis;
        rombel = picked.rombel;
      }
    }

    if (studentName.length < 2) return;

    const alreadyIn = activeProgram.members.some(
      (m) =>
        (studentNisn && m.studentNisn.trim() === studentNisn) ||
        m.studentName.trim().toLowerCase() === studentName.toLowerCase()
    );
    if (alreadyIn) {
      onNotify(`${studentName} sudah terdaftar pada ekstrakurikuler ${activeProgram.name}.`);
      return;
    }

    const newMember: ExtracurricularMember = {
      id: `em-${Date.now()}`,
      studentNisn: studentNisn || `ESK${Date.now().toString().slice(-6)}`,
      studentNis,
      studentName,
      rombel,
      grade: 'Baik',
      attendanceCount: 0,
      note: buildDefaultEskulNote(activeProgram.name, 'Baik'),
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    onSaveProgram({
      ...activeProgram,
      members: [...activeProgram.members, newMember],
      updatedAt: new Date().toISOString().slice(0, 10),
    });

    setPickStudentKey('');
    setManualName('');
    setManualNisn('');
    setManualNis('');
    onNotify(
      `${studentName} ditambahkan ke ${activeProgram.name} & siap ditarik ke Leger Wali Kelas.`
    );
  };

  const handleEnrollFilteredClass = () => {
    if (!activeProgram || filteredStudentPool.length === 0) return;
    const existingKeys = new Set(
      activeProgram.members.map((m) => (m.studentNisn || m.studentName).trim().toLowerCase())
    );
    const additions: ExtracurricularMember[] = [];
    const today = new Date().toISOString().slice(0, 10);

    filteredStudentPool.forEach((stu, idx) => {
      const key = (stu.nisn || stu.name).trim().toLowerCase();
      if (existingKeys.has(key)) return;
      existingKeys.add(key);
      additions.push({
        id: `em-${Date.now()}-${idx}`,
        studentNisn: stu.nisn,
        studentNis: stu.nis,
        studentName: stu.name,
        rombel: stu.rombel,
        grade: 'Baik',
        attendanceCount: 0,
        note: buildDefaultEskulNote(activeProgram.name, 'Baik'),
        updatedAt: today,
      });
    });

    if (additions.length === 0) {
      onNotify('Seluruh siswa pada filter kelas tersebut sudah terdaftar di eskul ini.');
      return;
    }

    onSaveProgram({
      ...activeProgram,
      members: [...activeProgram.members, ...additions],
      updatedAt: today,
    });
    onNotify(
      `${additions.length} siswa dari ${rosterGradeFilter === 'ALL' ? 'seluruh kelas' : `kelas ${rosterGradeFilter}`} berhasil didaftarkan ke ${activeProgram.name}.`
    );
  };

  const handleUpdateMember = (memberId: string, patch: Partial<ExtracurricularMember>) => {
    if (!activeProgram) return;
    onSaveProgram({
      ...activeProgram,
      members: activeProgram.members.map((m) =>
        m.id === memberId
          ? {
              ...m,
              ...patch,
              updatedAt: new Date().toISOString().slice(0, 10),
            }
          : m
      ),
      updatedAt: new Date().toISOString().slice(0, 10),
    });
  };

  const handleRemoveMember = (memberId: string) => {
    if (!activeProgram) return;
    onSaveProgram({
      ...activeProgram,
      members: activeProgram.members.filter((m) => m.id !== memberId),
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    onNotify(`Peserta dihapus dari ekstrakurikuler ${activeProgram.name}.`);
  };

  // Attendance logging per date with auto-recalculation of attendanceCount
  const handleMarkAttendance = (memberId: string, status: AttendanceStatus) => {
    if (!activeProgram) return;
    const prevLog = activeProgram.attendanceLog || {};
    const dayMap = { ...(prevLog[attendanceDate] || {}), [memberId]: status };
    const nextLog = { ...prevLog, [attendanceDate]: dayMap };

    // Count total H in log for this member (keep at least log H count)
    const updatedMembers = activeProgram.members.map((m) => {
      if (m.id !== memberId) return m;
      let totalH = 0;
      for (const dayRec of Object.values(nextLog)) {
        if (dayRec[m.id] === 'H') totalH += 1;
      }
      return {
        ...m,
        attendanceCount: totalH,
        updatedAt: new Date().toISOString().slice(0, 10),
      };
    });

    onSaveProgram({
      ...activeProgram,
      attendanceLog: nextLog,
      members: updatedMembers,
      updatedAt: new Date().toISOString().slice(0, 10),
    });
  };

  const handleMarkAllPresentToday = () => {
    if (!activeProgram || visibleEskulMembers.length === 0) return;
    const prevLog = activeProgram.attendanceLog || {};
    const dayMap: Record<string, AttendanceStatus> = { ...(prevLog[attendanceDate] || {}) };
    visibleEskulMembers.forEach((m) => {
      dayMap[m.id] = 'H';
    });
    const nextLog = { ...prevLog, [attendanceDate]: dayMap };
    const updatedMembers = activeProgram.members.map((m) => {
      let totalH = 0;
      for (const dayRec of Object.values(nextLog)) {
        if (dayRec[m.id] === 'H') totalH += 1;
      }
      return { ...m, attendanceCount: totalH };
    });

    onSaveProgram({
      ...activeProgram,
      attendanceLog: nextLog,
      members: updatedMembers,
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    onNotify(
      `Seluruh ${visibleEskulMembers.length} peserta${rosterGradeFilter === 'ALL' ? '' : ` Kelas ${rosterGradeFilter}`} ditandai Hadir pada ${attendanceDate}.`
    );
  };

  // Save Program / Kurikulum Eskul
  const handleSaveCurriculum = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProgram) return;
    onSaveProgram({
      ...activeProgram,
      schedule: draftSchedule.trim() || activeProgram.schedule,
      location: draftLocation.trim() || activeProgram.location,
      targetGrades: draftTargetGrades,
      curriculum: {
        objective: draftObjective.trim(),
        targetCompetencies: draftCompetencies.trim(),
        semesterProgram: draftSemesterProgram.trim(),
      },
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    onNotify(`Program & Kurikulum ekstrakurikuler "${activeProgram.name}" berhasil disimpan.`);
  };

  const toggleTargetGrade = (g: string) => {
    setDraftTargetGrades((prev) =>
      prev.includes(g) ? prev.filter((item) => item !== g) : [...prev, g]
    );
  };

  // Upload Foto Kegiatan Eskul
  const handleUploadActivityPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !activeProgram) return;
    setUploadingPhoto(true);
    try {
      const addedPhotos: ExtracurricularPhoto[] = [];
      for (let i = 0; i < Math.min(files.length, 6); i++) {
        const f = files[i];
        const dataUrl = await compressImageFile(f, 960, 0.78);
        addedPhotos.push({
          id: `eph-${Date.now()}-${i}`,
          dataUrl,
          caption: photoCaption.trim() || `Dokumentasi Latihan ${activeProgram.name}`,
          date: photoDate,
        });
      }
      onSaveProgram({
        ...activeProgram,
        photos: [...addedPhotos, ...(activeProgram.photos || [])],
        updatedAt: new Date().toISOString().slice(0, 10),
      });
      setPhotoCaption('');
      onNotify(`${addedPhotos.length} foto kegiatan berhasil ditambahkan ke galeri ${activeProgram.name}.`);
    } catch {
      onNotify('Gagal memproses foto kegiatan. Pastikan file berupa gambar JPG/PNG.');
    } finally {
      setUploadingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleDeletePhoto = (photoId: string) => {
    if (!activeProgram) return;
    onSaveProgram({
      ...activeProgram,
      photos: (activeProgram.photos || []).filter((p) => p.id !== photoId),
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    onNotify('Foto kegiatan dihapus dari galeri.');
  };

  // Download Image 2 Format Import Excel Eskul
  const handleDownloadTemplateExcel = () => {
    if (!activeProgram) return;
    const rows =
      activeProgram.members.length > 0
        ? activeProgram.members.map((m) => ({
            name: m.studentName,
            nisn: m.studentNisn,
            nis: m.studentNis || '',
            grade: m.grade,
            note: m.note,
          }))
        : filteredStudentPool.map((s) => ({
            name: s.name,
            nisn: s.nisn,
            nis: s.nis,
            grade: '',
            note: '',
          }));
    downloadEskulGradeImportTemplate(
      school,
      activeProgram.name,
      rows,
      rosterGradeFilter === 'ALL' ? 'Semua_Kelas' : rosterGradeFilter
    );
    onNotify(`Format Import Nilai Ekstrakurikuler ${activeProgram.name} (.xlsx) berhasil diunduh.`);
  };

  // Import Excel Nilai Eskul (Image 2 Format)
  const handleImportEskulExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeProgram) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
      const parsed = parseEskulGradeImportRows(rawRows);
      if (parsed.length === 0) {
        onNotify('Format Excel tidak dikenali. Gunakan Format Import Nilai Eskul yang disediakan.');
        return;
      }

      const today = new Date().toISOString().slice(0, 10);
      const nextMembers = [...activeProgram.members];
      let updated = 0;
      let added = 0;

      for (const row of parsed) {
        const idx = nextMembers.findIndex(
          (m) =>
            (row.nisn && m.studentNisn.trim() === row.nisn) ||
            (row.name && m.studentName.trim().toLowerCase() === row.name.toLowerCase())
        );
        if (idx >= 0) {
          nextMembers[idx] = {
            ...nextMembers[idx],
            studentNis: row.nis || nextMembers[idx].studentNis,
            grade: row.grade,
            note: row.deskripsi || buildDefaultEskulNote(activeProgram.name, row.grade),
            updatedAt: today,
          };
          updated += 1;
        } else {
          const poolMatch = schoolStudentPool.find(
            (s) =>
              (row.nisn && s.nisn === row.nisn) ||
              s.name.toLowerCase() === row.name.toLowerCase()
          );
          nextMembers.push({
            id: `em-imp-${Date.now()}-${added}`,
            studentNisn: row.nisn || poolMatch?.nisn || '',
            studentNis: row.nis || poolMatch?.nis || '',
            studentName: row.name || poolMatch?.name || 'Siswa',
            rombel: poolMatch?.rombel || rosterGradeFilter === 'ALL' ? 'VII A' : rosterGradeFilter,
            grade: row.grade,
            attendanceCount: 10,
            note: row.deskripsi || buildDefaultEskulNote(activeProgram.name, row.grade),
            updatedAt: today,
          });
          added += 1;
        }
      }

      onSaveProgram({
        ...activeProgram,
        members: nextMembers,
        updatedAt: today,
      });
      onNotify(
        `Import Nilai Eskul berhasil: ${updated} nilai diperbarui, ${added} peserta baru ditambahkan.`
      );
    } catch {
      onNotify('Gagal membaca file Excel Eskul. Pastikan berformat .xlsx atau .xls.');
    } finally {
      if (eskulExcelInputRef.current) eskulExcelInputRef.current.value = '';
    }
  };

  const handleDownloadWord = () => {
    if (!activeProgram) return;
    const html = buildExtracurricularWordHtml(school, activeProgram);
    const slug = `Laporan_Eskul_${activeProgram.name}`.replace(/[^a-zA-Z0-9]+/g, '_');
    triggerFileDownload(`${slug}.doc`, html, 'application/msword;charset=utf-8');
    onNotify(`Laporan Program, Nilai & Foto Ekstrakurikuler (${slug}.doc) berhasil diunduh.`);
  };

  const todayAttendanceMap = activeProgram?.attendanceLog?.[attendanceDate] || {};
  const recordedDates = useMemo(() => {
    if (!activeProgram?.attendanceLog) return [];
    return Object.keys(activeProgram.attendanceLog).sort().reverse();
  }, [activeProgram?.attendanceLog]);

  return (
    <div className="space-y-5">
      {/* Header & Top Action Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <Trophy className="w-6 h-6 text-[#4d7c0f]" />
            <span>Ruang Kerja Guru Ekstrakurikuler (Eskul)</span>
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Kelola <strong>data siswa seluruh jenjang kelas</strong>, <strong>absensi kehadiran</strong>,{' '}
            <strong>program/kurikulum eskul</strong>, <strong>penilaian rapor format Excel</strong>, dan{' '}
            <strong>dokumentasi foto kegiatan</strong> ({programs.length} eskul aktif ·{' '}
            {totalMembersAcrossSchool} keanggotaan di {school.name}).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((prev) => !prev)}
          className="vista-btn-lime px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showCreateForm ? 'Tutup Form Eskul' : 'Tambah Eskul Baru'}</span>
        </button>
      </div>

      {/* Create New Extracurricular Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateProgram}
          data-testid="create-eskul-form"
          className="vista-panel rounded-2xl p-5 space-y-4 border-2 border-[#a3e635]/60 no-print"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display font-bold text-sm text-slate-900">
              Tambah Program Ekstrakurikuler Baru ({school.name})
            </h2>
            <span className="text-[11px] text-slate-500">
              Mendukung lebih dari 5 hingga puluhan eskul sesuai kebutuhan sekolah.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label htmlFor="eskul-new-name" className="block text-xs font-semibold text-slate-700">
                Nama Ekstrakurikuler
              </label>
              <input
                id="eskul-new-name"
                list="eskul-catalog-presets"
                type="text"
                required
                value={newName}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewName(val);
                  const preset = DEFAULT_EXTRACURRICULAR_CATALOG.find(
                    (item) => item.name.toLowerCase() === val.toLowerCase()
                  );
                  if (preset) {
                    setNewCategory(preset.category);
                    setNewSchedule(preset.defaultSchedule);
                    setNewLocation(preset.defaultLocation);
                    setNewDescription(preset.defaultDescription);
                  }
                }}
                placeholder="Misal: Basket Sekolah, Marching Band, OSN Sains"
                className="vista-input w-full px-3 py-2 rounded-lg text-sm"
              />
              <datalist id="eskul-catalog-presets">
                {DEFAULT_EXTRACURRICULAR_CATALOG.map((item) => (
                  <option key={item.name} value={item.name} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1">
              <label htmlFor="eskul-new-cat" className="block text-xs font-semibold text-slate-700">
                Kategori Bidang
              </label>
              <select
                id="eskul-new-cat"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as ExtracurricularCategory)}
                className="vista-input w-full px-3 py-2 rounded-lg text-sm"
              >
                {EXTRACURRICULAR_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="eskul-new-coach" className="block text-xs font-semibold text-slate-700">
                Guru Pembina / Pelatih
              </label>
              <input
                id="eskul-new-coach"
                type="text"
                value={newCoachName}
                onChange={(e) => setNewCoachName(e.target.value)}
                className="vista-input w-full px-3 py-2 rounded-lg text-sm"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="eskul-new-schedule" className="block text-xs font-semibold text-slate-700">
                Jadwal Latihan
              </label>
              <input
                id="eskul-new-schedule"
                type="text"
                value={newSchedule}
                onChange={(e) => setNewSchedule(e.target.value)}
                className="vista-input w-full px-3 py-2 rounded-lg text-sm"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="eskul-new-loc" className="block text-xs font-semibold text-slate-700">
                Lokasi Latihan
              </label>
              <input
                id="eskul-new-loc"
                type="text"
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                className="vista-input w-full px-3 py-2 rounded-lg text-sm"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="eskul-new-desc" className="block text-xs font-semibold text-slate-700">
                Deskripsi Singkat
              </label>
              <input
                id="eskul-new-desc"
                type="text"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Fokus pembinaan & capaian"
                className="vista-input w-full px-3 py-2 rounded-lg text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="vista-btn-secondary px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="vista-btn-primary px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Simpan Program Eskul</span>
            </button>
          </div>
        </form>
      )}

      {/* Grid of All School Extracurricular Programs */}
      <div
        data-testid="eskul-program-grid"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 no-print"
      >
        {programs.map((prog) => {
          const isActive = activeProgram?.id === prog.id;
          return (
            <button
              key={prog.id}
              type="button"
              onClick={() => setSelectedProgramId(prog.id)}
              className={`text-left rounded-2xl p-3.5 border transition-all cursor-pointer space-y-1.5 ${
                isActive
                  ? 'bg-[#18201b] text-white border-[#18201b] shadow-md'
                  : 'bg-white text-slate-900 border-slate-200 hover:border-[#8fd13b]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-md ${
                    isActive
                      ? 'bg-[#a3e635]/20 text-[#d9f99d]'
                      : 'bg-lime-50 text-[#365314] border border-lime-200'
                  }`}
                >
                  {prog.category}
                </span>
                <span
                  className={`font-mono text-xs font-bold ${
                    isActive ? 'text-[#bef264]' : 'text-slate-600'
                  }`}
                >
                  {prog.members.length} siswa
                </span>
              </div>
              <p className="font-display font-bold text-sm leading-snug">{prog.name}</p>
              <p className={`text-[11px] truncate ${isActive ? 'text-slate-300' : 'text-slate-500'}`}>
                Pembina: {prog.coachName}
              </p>
              <p className="text-[11px] truncate text-slate-400">
                {prog.schedule} · {(prog.photos || []).length} foto
              </p>
            </button>
          );
        })}
      </div>

      {/* Selected Program Workspace */}
      {!activeProgram ? (
        <div className="vista-panel rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-800">
            Belum ada program ekstrakurikuler di sekolah ini.
          </p>
          <button
            type="button"
            onClick={() => setShowCreateForm(true)}
            className="vista-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Buat Ekstrakurikuler Pertama</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Active Program Summary Banner + 5 Sub-Tab Switcher */}
          <div className="vista-panel rounded-2xl p-4 space-y-3.5 no-print">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display font-bold text-lg text-slate-900">
                    {activeProgram.name}
                  </h2>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-lime-100 text-[#365314]">
                    {activeProgram.category}
                  </span>
                  {activeProgram.targetGrades && activeProgram.targetGrades.length > 0 && (
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700">
                      Jenjang: Kelas {activeProgram.targetGrades.join(', ')}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                  <span className="flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-[#4d7c0f]" />
                    <strong>Pembina:</strong> {activeProgram.coachName}
                  </span>
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[#4d7c0f]" />
                    {activeProgram.schedule}
                  </span>
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#4d7c0f]" />
                    {activeProgram.location}
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label={`Hapus eskul ${activeProgram.name}`}
                onClick={() => {
                  onDeleteProgram(activeProgram.id);
                  onNotify(`Program ekstrakurikuler "${activeProgram.name}" dihapus.`);
                }}
                className="vista-btn-danger px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Eskul</span>
              </button>
            </div>

            {/* Scroll-Entry Control Bar: Dropdown Pilih Kelas & Dropdown Mode Pengisian (Penilaian / Absensi) */}
            <div
              data-testid="eskul-scroll-entry-bar"
              className="rounded-xl border border-[#cde6ad] bg-[#f7fbf2] p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#18201b] flex items-center gap-1.5">
                  <ClipboardCheck className="w-4 h-4 text-[#4d7c0f]" />
                  <span>Scroll-Entry Pembina Eskul Per Kelas — Pilih Kelas &amp; Jenis Pengisian</span>
                </p>
                <span className="px-2.5 py-0.5 rounded-full bg-[#1e2420] text-[#bef264] font-mono text-[11px] font-bold">
                  {visibleEskulMembers.length} peserta ditampilkan
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-5 space-y-1">
                  <label
                    htmlFor="eskul-class-select"
                    className="block text-[11px] font-bold text-[#365314]"
                  >
                    1. Pilih Kelas / Rombel Sekolah
                  </label>
                  <select
                    id="eskul-class-select"
                    data-testid="eskul-class-select"
                    value={rosterGradeFilter}
                    onChange={(e) => {
                      setRosterGradeFilter(e.target.value);
                      setPickStudentKey('');
                    }}
                    className="vista-input w-full px-3 py-2 rounded-xl text-xs font-semibold bg-white"
                  >
                    <option value="ALL">
                      Semua Kelas Terdaftar ({activeProgram.members.length} peserta)
                    </option>
                    {allSelectableEskulClasses.map((cls) => {
                      const enrolledCount = activeProgram.members.filter((m) => m.rombel === cls).length;
                      const masterCount = schoolStudentPool.filter((s) => s.rombel === cls).length;
                      return (
                        <option key={cls} value={cls}>
                          Kelas {cls} ({enrolledCount} peserta eskul / {masterCount} siswa Master)
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="sm:col-span-4 space-y-1">
                  <label
                    htmlFor="eskul-mode-select"
                    className="block text-[11px] font-bold text-[#365314]"
                  >
                    2. Pilih Menu Pengisian Eskul
                  </label>
                  <select
                    id="eskul-mode-select"
                    data-testid="eskul-mode-select"
                    value={activeSubTab}
                    onChange={(e) => setActiveSubTab(e.target.value as EskulSubTab)}
                    className="vista-input w-full px-3 py-2 rounded-xl text-xs font-semibold bg-white"
                  >
                    <option value="peserta_nilai">Isi Penilaian Eskul (Scroll Per Kelas)</option>
                    <option value="absensi">Isi Absensi Eskul (Scroll Per Kelas)</option>
                    <option value="kurikulum">Program / Kurikulum Eskul</option>
                    <option value="foto">Foto Kegiatan ({(activeProgram.photos || []).length})</option>
                    <option value="cetak">Format Cetak &amp; Ekspor Excel</option>
                  </select>
                </div>

                <div className="sm:col-span-3">
                  {unenrolledInFilterCount > 0 ? (
                    <button
                      type="button"
                      data-testid="eskul-quick-load-class-btn"
                      onClick={handleEnrollFilteredClass}
                      className="w-full vista-btn-lime px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>
                        Muat +{unenrolledInFilterCount}{' '}
                        {rosterGradeFilter === 'ALL' ? 'Siswa Sekolah' : `Siswa ${rosterGradeFilter}`}
                      </span>
                    </button>
                  ) : (
                    <div className="px-3 py-2 rounded-xl bg-white border border-[#cde6ad] text-[11px] font-semibold text-[#365314] text-center">
                      Seluruh siswa filter sudah dimuat
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 5 Dedicated Guru Eskul Tabs (NO CBT) */}
            <div
              data-testid="eskul-subtabs"
              className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/80"
            >
              {(
                [
                  { id: 'peserta_nilai', label: 'Data Siswa & Penilaian Eskul', icon: Award },
                  { id: 'absensi', label: 'Absensi Kehadiran', icon: ClipboardCheck },
                  { id: 'kurikulum', label: 'Program / Kurikulum Eskul', icon: BookOpen },
                  {
                    id: 'foto',
                    label: `Foto Kegiatan (${(activeProgram.photos || []).length})`,
                    icon: Camera,
                  },
                  { id: 'cetak', label: 'Format Cetak & Ekspor', icon: Printer },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeSubTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`eskul-tab-${tab.id}`}
                    onClick={() => setActiveSubTab(tab.id)}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                      active
                        ? 'vista-btn-primary text-white shadow-sm'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* TAB 1: DATA SISWA SELURUH JENJANG KELAS & PENILAIAN ESKUL (FORMAT IMAGE 2) */}
          {activeSubTab === 'peserta_nilai' && (
            <div className="space-y-4">
              {/* Master Wali Kelas Auto-Sync Info Banner for Guru Eskul */}
              <div
                data-testid="eskul-master-roster-banner"
                className="rounded-2xl border border-lime-300 bg-[#f6fbe9] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#365314]"
              >
                <div className="flex items-start gap-2 max-w-3xl">
                  <Database className="w-4 h-4 text-[#4d7c0f] shrink-0 mt-0.5" />
                  <span>
                    <strong>Data Siswa Otomatis dari Master Wali Kelas Seluruh Jenjang</strong> — Guru Eskul{' '}
                    <strong>tidak perlu input biodata siswa ulang</strong>. Cukup pilih siswa atau daftarkan 1
                    kelas sekaligus dari {schoolStudentPool.length} siswa ({availableRombelFilters.length}{' '}
                    rombel) di {school.name}.
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="eskul-toggle-manual-btn"
                  onClick={() => setShowManualInput((prev) => !prev)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white border border-lime-300 text-[#365314] hover:bg-lime-50 cursor-pointer whitespace-nowrap"
                >
                  {showManualInput
                    ? 'Tutup Input Manual'
                    : 'Input Manual (Siswa Belum di Wali Kelas)'}
                </button>
              </div>

              {/* School-wide student filter + bulk enroll + Excel format toolbar */}
              <form
                onSubmit={handleAddMemberFromPool}
                className="vista-panel rounded-2xl p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5 text-[#4d7c0f]" />
                    <span>
                      Pilih Siswa dari Master Wali Kelas ({schoolStudentPool.length} siswa di {school.name})
                    </span>
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter kelas siswa sekolah untuk eskul"
                      value={rosterGradeFilter}
                      onChange={(e) => {
                        setRosterGradeFilter(e.target.value);
                        setPickStudentKey('');
                      }}
                      className="vista-input px-2.5 py-1.5 rounded-lg text-xs font-semibold"
                    >
                      <option value="ALL">Semua Jenjang / Kelas ({schoolStudentPool.length})</option>
                      {availableRombelFilters.map((r) => (
                        <option key={r} value={r}>
                          Kelas {r} ({schoolStudentPool.filter((s) => s.rombel === r).length} siswa)
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleEnrollFilteredClass}
                      className="vista-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Users className="w-3.5 h-3.5 text-[#4d7c0f]" />
                      <span>
                        Daftarkan Semua{' '}
                        {rosterGradeFilter === 'ALL' ? 'Siswa Sekolah' : `Kelas ${rosterGradeFilter}`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadTemplateExcel}
                      className="vista-btn-lime px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Unduh Format Excel Eskul</span>
                    </button>
                    <label className="vista-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5 text-[#4d7c0f]" />
                      <span>Import Nilai Excel</span>
                      <input
                        ref={eskulExcelInputRef}
                        type="file"
                        accept=".xlsx,.xls"
                        onChange={handleImportEskulExcel}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pt-2 border-t border-slate-100">
                  <div className={showManualInput ? 'sm:col-span-4 space-y-1' : 'sm:col-span-9 space-y-1'}>
                    <label
                      htmlFor="eskul-pick-student"
                      className="block text-[11px] font-semibold text-slate-600"
                    >
                      Pilih Siswa dari Master Wali Kelas ({filteredStudentPool.length} tersedia)
                    </label>
                    <select
                      id="eskul-pick-student"
                      value={pickStudentKey}
                      onChange={(e) => setPickStudentKey(e.target.value)}
                      className="vista-input w-full px-2.5 py-2 rounded-lg text-xs"
                    >
                      <option value="">-- Pilih Siswa Terdaftar di Master Wali Kelas --</option>
                      {filteredStudentPool.map((s) => (
                        <option key={`${s.nisn}|${s.name}`} value={`${s.nisn}|${s.name}`}>
                          {s.name} — {s.rombel} (NISN {s.nisn}{s.nis ? ` · NIS ${s.nis}` : ''})
                        </option>
                      ))}
                    </select>
                  </div>

                  {showManualInput && (
                    <>
                      <div className="sm:col-span-2 space-y-1">
                        <label
                          htmlFor="eskul-manual-name"
                          className="block text-[11px] font-semibold text-slate-600"
                        >
                          Nama Manual
                        </label>
                        <input
                          id="eskul-manual-name"
                          type="text"
                          disabled={Boolean(pickStudentKey)}
                          value={manualName}
                          onChange={(e) => setManualName(e.target.value)}
                          placeholder="Nama siswa..."
                          className="vista-input w-full px-2.5 py-2 rounded-lg text-xs disabled:opacity-50"
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <label
                          htmlFor="eskul-manual-nisn"
                          className="block text-[11px] font-semibold text-slate-600"
                        >
                          NISN
                        </label>
                        <input
                          id="eskul-manual-nisn"
                          type="text"
                          disabled={Boolean(pickStudentKey)}
                          value={manualNisn}
                          onChange={(e) => setManualNisn(e.target.value)}
                          placeholder="01189..."
                          className="vista-input w-full px-2.5 py-2 rounded-lg text-xs font-mono disabled:opacity-50"
                        />
                      </div>

                      <div className="sm:col-span-1 space-y-1">
                        <label
                          htmlFor="eskul-manual-nis"
                          className="block text-[11px] font-semibold text-slate-600"
                        >
                          NIS
                        </label>
                        <input
                          id="eskul-manual-nis"
                          type="text"
                          disabled={Boolean(pickStudentKey)}
                          value={manualNis}
                          onChange={(e) => setManualNis(e.target.value)}
                          placeholder="2601"
                          className="vista-input w-full px-2 py-2 rounded-lg text-xs font-mono disabled:opacity-50"
                        />
                      </div>

                      <div className="sm:col-span-1 space-y-1">
                        <label
                          htmlFor="eskul-manual-rombel"
                          className="block text-[11px] font-semibold text-slate-600"
                        >
                          Kelas
                        </label>
                        <input
                          id="eskul-manual-rombel"
                          type="text"
                          disabled={Boolean(pickStudentKey)}
                          value={manualRombel}
                          onChange={(e) => setManualRombel(e.target.value)}
                          placeholder="III C"
                          className="vista-input w-full px-2 py-2 rounded-lg text-xs disabled:opacity-50"
                        />
                      </div>
                    </>
                  )}

                  <div className={showManualInput ? 'sm:col-span-2' : 'sm:col-span-3'}>
                    <button
                      type="submit"
                      className="w-full vista-btn-primary px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Peserta</span>
                    </button>
                  </div>
                </div>
              </form>

              {/* Finalize / Lock Eskul Grade Submission Bar */}
              <div
                data-testid="eskul-submission-bar"
                className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 no-print ${
                  isEskulLocked
                    ? 'bg-emerald-50 border-emerald-300'
                    : 'bg-[#f7fbf2] border-[#cde6ad]'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-[#18201b] flex items-center gap-1.5">
                      {isEskulLocked ? (
                        <Lock className="w-4 h-4 text-emerald-700" />
                      ) : (
                        <Send className="w-4 h-4 text-[#4d7c0f]" />
                      )}
                      <span>
                        Setoran Nilai Eskul ke Wali Kelas · {activeProgram.name} (
                        {rosterGradeFilter === 'ALL' ? 'Semua Kelas' : `Kelas ${rosterGradeFilter}`})
                      </span>
                    </span>
                    {isEskulLocked ? (
                      <span
                        data-testid="eskul-locked-badge"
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
                    Progres penilaian:{' '}
                    <strong>
                      {eskulGradingProgress.gradedCount}/{eskulGradingProgress.studentCount} peserta terisi predikat &amp; deskripsi
                    </strong>
                    {isEskulLocked && eskulSubmission?.submittedAt
                      ? ` · Dikirim ${new Date(eskulSubmission.submittedAt).toLocaleString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : ' · Klik Finalisasi agar Wali Kelas melihat nilai eskul siap ditarik ke Leger & Rapor.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Periode pelaporan nilai Eskul"
                    data-testid="eskul-period-select"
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
                  {isEskulLocked ? (
                    <button
                      type="button"
                      data-testid="eskul-reopen-btn"
                      onClick={handleReopenEskulGrades}
                      className="vista-btn-secondary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Unlock className="w-3.5 h-3.5 text-amber-700" />
                      <span>Buka Kunci / Revisi</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid="eskul-finalize-btn"
                      onClick={handleFinalizeEskulGrades}
                      className="vista-btn-lime px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Kirim / Finalisasi Nilai Eskul ke Wali Kelas</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Grading Table Matching Image 2 Format (Scroll-Entry Per Class): NO | NAMA SISWA | NISN | NIS | NAMA EKSKUL | NILAI | DESKRIPSI */}
              <div
                data-testid="eskul-scroll-grade-table"
                className="border border-slate-200 rounded-2xl overflow-hidden bg-white"
              >
                <div className="px-4 py-2.5 bg-[#f7fbf2] border-b border-[#cde6ad] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#18201b] uppercase">
                    SCROLL-ENTRY PENILAIAN ESKUL — {activeProgram.name} ·{' '}
                    {rosterGradeFilter === 'ALL' ? 'Semua Kelas' : `Kelas ${rosterGradeFilter}`} (
                    {visibleEskulMembers.length} siswa)
                    {isEskulLocked ? ' · TERKUNCI' : ''}
                  </span>
                  <span className="text-[11px] text-[#4b5d51]">
                    {isEskulLocked
                      ? 'Nilai eskul sudah difinalisasi ke Wali Kelas. Klik "Buka Kunci / Revisi" jika perlu mengubah.'
                      : 'Nilai ini otomatis siap ditarik oleh Wali Kelas ke Leger Nilai & Rapor Siswa.'}
                  </span>
                </div>
                <div className="max-h-[480px] overflow-y-auto overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 z-10 bg-[#eff6ea] border-b border-slate-200 text-slate-700 shadow-2xs">
                      <tr>
                        <th className="text-center py-2.5 px-2 font-bold w-10">NO</th>
                        <th className="text-left py-2.5 px-3 font-bold min-w-[160px]">NAMA SISWA</th>
                        <th className="text-center py-2.5 px-2 font-bold w-28">NISN</th>
                        <th className="text-center py-2.5 px-2 font-bold w-24">NIS</th>
                        <th className="text-left py-2.5 px-2.5 font-bold w-32">NAMA EKSKUL</th>
                        <th className="text-left py-2.5 px-2.5 font-bold w-36">NILAI</th>
                        <th className="text-left py-2.5 px-3 font-bold min-w-[240px]">DESKRIPSI</th>
                        <th className="text-right py-2.5 px-2.5 font-bold w-12">AKSI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleEskulMembers.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-slate-500">
                            Belum ada peserta pada filter{' '}
                            <strong>
                              {rosterGradeFilter === 'ALL'
                                ? activeProgram.name
                                : `Kelas ${rosterGradeFilter}`}
                            </strong>
                            . Klik tombol <strong>Muat Siswa</strong> di bar atas atau pilih siswa dari Master Wali Kelas.
                          </td>
                        </tr>
                      ) : (
                        visibleEskulMembers.map((m, idx) => (
                          <tr key={m.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-2 text-center font-mono text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-3">
                              <p className="font-semibold text-slate-900">{m.studentName}</p>
                              <p className="text-[11px] text-slate-500">
                                Kelas {m.rombel} · Hadir {m.attendanceCount}x
                              </p>
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-700">
                              {m.studentNisn}
                            </td>
                            <td className="py-2.5 px-2 text-center">
                              <input
                                type="text"
                                disabled={isEskulLocked}
                                aria-label={`NIS ${m.studentName}`}
                                value={m.studentNis || ''}
                                onChange={(e) =>
                                  handleUpdateMember(m.id, { studentNis: e.target.value })
                                }
                                placeholder="NIS"
                                className="vista-input w-20 px-1.5 py-1 rounded text-center font-mono text-[11px] disabled:bg-slate-100 disabled:text-slate-500"
                              />
                            </td>
                            <td className="py-2.5 px-2.5 font-medium text-slate-800">
                              {activeProgram.name}
                            </td>
                            <td className="py-2.5 px-2.5">
                              <select
                                disabled={isEskulLocked}
                                aria-label={`Predikat ${m.studentName} ${activeProgram.name}`}
                                value={m.grade}
                                onChange={(e) => {
                                  const nextGrade = e.target.value as ExtracurricularGrade;
                                  handleUpdateMember(m.id, {
                                    grade: nextGrade,
                                    note: buildDefaultEskulNote(activeProgram.name, nextGrade),
                                  });
                                }}
                                className="vista-input w-full px-2 py-1 rounded text-xs font-semibold disabled:bg-slate-100 disabled:text-slate-500"
                              >
                                {GRADE_OPTIONS.map((g) => (
                                  <option key={g} value={g}>
                                    {g}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="text"
                                disabled={isEskulLocked}
                                aria-label={`Catatan eskul ${m.studentName}`}
                                value={m.note}
                                onChange={(e) => handleUpdateMember(m.id, { note: e.target.value })}
                                className="vista-input w-full px-2.5 py-1 rounded text-xs disabled:bg-slate-100 disabled:text-slate-500"
                              />
                            </td>
                            <td className="py-2.5 px-2.5 text-right">
                              <button
                                type="button"
                                disabled={isEskulLocked}
                                aria-label={`Hapus ${m.studentName} dari ${activeProgram.name}`}
                                onClick={() => handleRemoveMember(m.id)}
                                className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ABSENSI KEHADIRAN ESKUL HARIAN / PERTEMUAN */}
          {activeSubTab === 'absensi' && (
            <div data-testid="eskul-attendance-panel" className="vista-panel rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h3 className="font-display font-bold text-sm text-slate-900">
                    Absensi Pertemuan Latihan — {activeProgram.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Pilih tanggal latihan lalu tandai Hadir (H), Sakit (S), Izin (I), atau Alpa (A). Total kehadiran otomatis dihitung ke laporan eskul.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    aria-label="Tanggal latihan eskul"
                    value={attendanceDate}
                    onChange={(e) => setAttendanceDate(e.target.value)}
                    className="vista-input px-3 py-1.5 rounded-lg text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleMarkAllPresentToday}
                    className="vista-btn-lime px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Hadir Semua</span>
                  </button>
                </div>
              </div>

              {recordedDates.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-semibold text-slate-500">Riwayat Pertemuan:</span>
                  {recordedDates.slice(0, 8).map((dt) => (
                    <button
                      key={dt}
                      type="button"
                      onClick={() => setAttendanceDate(dt)}
                      className={`px-2 py-0.5 rounded-md font-mono cursor-pointer border ${
                        dt === attendanceDate
                          ? 'bg-[#18201b] text-[#bef264] border-[#18201b]'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {dt}
                    </button>
                  ))}
                </div>
              )}

              <div
                data-testid="eskul-scroll-attendance-table"
                className="border border-slate-200 rounded-xl overflow-hidden bg-white"
              >
                <div className="px-3.5 py-2 bg-[#f7fbf2] border-b border-[#cde6ad] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#18201b]">
                    Scroll-Entry Absensi ·{' '}
                    {rosterGradeFilter === 'ALL' ? 'Semua Kelas' : `Kelas ${rosterGradeFilter}`} (
                    {visibleEskulMembers.length} siswa)
                  </span>
                  <span className="text-[11px] text-[#4b5d51]">
                    Klik H / S / I / A sambil menggulir daftar peserta
                  </span>
                </div>
                <div className="max-h-[480px] overflow-y-auto overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-600 shadow-2xs">
                      <tr>
                        <th className="py-2.5 px-3 text-center w-10">No</th>
                        <th className="py-2.5 px-3 text-left">Nama Peserta &amp; Kelas</th>
                        <th className="py-2.5 px-3 text-center">Status ({attendanceDate})</th>
                        <th className="py-2.5 px-3 text-center w-28">Total Hadir</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleEskulMembers.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-slate-500">
                            Belum ada peserta pada filter{' '}
                            <strong>
                              {rosterGradeFilter === 'ALL'
                                ? activeProgram.name
                                : `Kelas ${rosterGradeFilter}`}
                            </strong>
                            . Klik tombol <strong>Muat Siswa</strong> di bar atas untuk mengambil siswa dari Master Wali Kelas.
                          </td>
                        </tr>
                      ) : (
                        visibleEskulMembers.map((m, idx) => {
                          const status = todayAttendanceMap[m.id] || 'BELUM';
                          return (
                            <tr key={m.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3 text-center font-mono text-slate-500">
                                {idx + 1}
                              </td>
                              <td className="py-2.5 px-3">
                                <p className="font-semibold text-slate-900">{m.studentName}</p>
                                <p className="text-[11px] text-slate-500">
                                  {m.rombel} · NISN {m.studentNisn}
                                </p>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="flex items-center justify-center gap-1.5">
                                  {(['H', 'S', 'I', 'A'] as const).map((code) => {
                                    const isPicked = status === code;
                                    const colorCls =
                                      code === 'H'
                                        ? isPicked
                                          ? 'bg-emerald-600 text-white border-emerald-600'
                                          : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                                        : code === 'S'
                                          ? isPicked
                                            ? 'bg-amber-500 text-white border-amber-500'
                                            : 'bg-white text-amber-700 border-amber-200 hover:bg-amber-50'
                                          : code === 'I'
                                            ? isPicked
                                              ? 'bg-sky-600 text-white border-sky-600'
                                              : 'bg-white text-sky-700 border-sky-200 hover:bg-sky-50'
                                            : isPicked
                                              ? 'bg-rose-600 text-white border-rose-600'
                                              : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50';
                                    return (
                                      <button
                                        key={code}
                                        type="button"
                                        onClick={() => handleMarkAttendance(m.id, code)}
                                        className={`w-8 h-8 rounded-lg font-bold text-xs border cursor-pointer transition-all ${colorCls}`}
                                      >
                                        {code}
                                      </button>
                                    );
                                  })}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-900">
                                {m.attendanceCount}x
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: PROGRAM / KURIKULUM EKSTRAKURIKULER */}
          {activeSubTab === 'kurikulum' && (
            <form
              onSubmit={handleSaveCurriculum}
              data-testid="eskul-curriculum-form"
              className="vista-panel rounded-2xl p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <h3 className="font-display font-bold text-sm text-slate-900">
                    Program Kerja &amp; Kurikulum Ekstrakurikuler — {activeProgram.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Atur sasaran jenjang kelas, tujuan pembinaan, kompetensi inti, dan silabus latihan per semester.
                  </p>
                </div>
                <button
                  type="submit"
                  className="vista-btn-primary px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Simpan Program &amp; Kurikulum</span>
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-700">
                    Sasaran Jenjang Kelas Peserta — Patokan Jenjang {schoolLevel}:
                  </p>
                  <span className="text-[11px] font-mono text-[#365314] bg-[#f4faec] border border-[#cde6ad] px-2 py-0.5 rounded">
                    Key: {school.id}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5" data-testid="eskul-target-grade-buttons">
                  {schoolGradeLevels.map((g) => {
                    const active = draftTargetGrades.includes(g);
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => toggleTargetGrade(g)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-all ${
                          active
                            ? 'bg-[#18201b] text-[#bef264] border-[#18201b]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-[#8fd13b]'
                        }`}
                      >
                        Kelas {g}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="eskul-curr-schedule" className="block text-xs font-semibold text-slate-700">
                    Jadwal Latihan Rutin
                  </label>
                  <input
                    id="eskul-curr-schedule"
                    type="text"
                    value={draftSchedule}
                    onChange={(e) => setDraftSchedule(e.target.value)}
                    className="vista-input w-full px-3 py-2 rounded-lg text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="eskul-curr-loc" className="block text-xs font-semibold text-slate-700">
                    Lokasi / Sarana Latihan
                  </label>
                  <input
                    id="eskul-curr-loc"
                    type="text"
                    value={draftLocation}
                    onChange={(e) => setDraftLocation(e.target.value)}
                    className="vista-input w-full px-3 py-2 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="eskul-curr-obj" className="block text-xs font-semibold text-slate-700">
                  Tujuan Pembinaan Ekstrakurikuler
                </label>
                <textarea
                  id="eskul-curr-obj"
                  rows={2}
                  value={draftObjective}
                  onChange={(e) => setDraftObjective(e.target.value)}
                  className="vista-input w-full px-3 py-2 rounded-lg text-xs"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="eskul-curr-comp" className="block text-xs font-semibold text-slate-700">
                  Target Kompetensi &amp; Karakter Peserta Didik
                </label>
                <textarea
                  id="eskul-curr-comp"
                  rows={2}
                  value={draftCompetencies}
                  onChange={(e) => setDraftCompetencies(e.target.value)}
                  className="vista-input w-full px-3 py-2 rounded-lg text-xs"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="eskul-curr-prog" className="block text-xs font-semibold text-slate-700">
                  Program Kerja / Silabus Latihan Semester ({school.semester} {school.academicYear})
                </label>
                <textarea
                  id="eskul-curr-prog"
                  rows={5}
                  value={draftSemesterProgram}
                  onChange={(e) => setDraftSemesterProgram(e.target.value)}
                  className="vista-input w-full px-3 py-2 rounded-lg text-xs leading-relaxed"
                />
              </div>
            </form>
          )}

          {/* TAB 4: DOKUMENTASI FOTO-FOTO KEGIATAN ESKUL */}
          {activeSubTab === 'foto' && (
            <div data-testid="eskul-photo-gallery" className="vista-panel rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
                    <Camera className="w-4 h-4 text-[#4d7c0f]" />
                    <span>Dokumentasi Foto Kegiatan — {activeProgram.name}</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Unggah foto latihan, lomba, atau pentas siswa. Foto otomatis ikut dicetak pada laporan resmi ekstrakurikuler.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div className="sm:col-span-5 space-y-1">
                  <label htmlFor="eskul-photo-caption" className="block text-[11px] font-semibold text-slate-700">
                    Keterangan / Judul Foto Kegiatan
                  </label>
                  <input
                    id="eskul-photo-caption"
                    type="text"
                    value={photoCaption}
                    onChange={(e) => setPhotoCaption(e.target.value)}
                    placeholder={`Misal: Latihan rutin ${activeProgram.name} minggu ke-3`}
                    className="vista-input w-full px-3 py-2 rounded-lg text-xs"
                  />
                </div>
                <div className="sm:col-span-3 space-y-1">
                  <label htmlFor="eskul-photo-date" className="block text-[11px] font-semibold text-slate-700">
                    Tanggal Kegiatan
                  </label>
                  <input
                    id="eskul-photo-date"
                    type="date"
                    value={photoDate}
                    onChange={(e) => setPhotoDate(e.target.value)}
                    className="vista-input w-full px-3 py-2 rounded-lg text-xs font-mono"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="w-full vista-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>{uploadingPhoto ? 'Memproses Foto...' : 'Unggah Foto Kegiatan'}</span>
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={uploadingPhoto}
                      onChange={handleUploadActivityPhoto}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {(activeProgram.photos || []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center space-y-2 bg-white">
                  <Camera className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-xs font-semibold text-slate-600">
                    Belum ada foto kegiatan untuk {activeProgram.name}.
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Pilih satu atau beberapa foto kegiatan di atas untuk melengkapi dokumentasi pembina.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {(activeProgram.photos || []).map((photo) => (
                    <div
                      key={photo.id}
                      className="rounded-xl border border-slate-200 overflow-hidden bg-white shadow-sm flex flex-col"
                    >
                      <img
                        src={photo.dataUrl}
                        alt={photo.caption}
                        className="w-full h-44 object-cover bg-slate-100"
                      />
                      <div className="p-3 flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-slate-900 leading-snug">
                            {photo.caption}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 mt-0.5">{photo.date}</p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Hapus foto ${photo.caption}`}
                          onClick={() => handleDeletePhoto(photo.id)}
                          className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: FORMAT CETAK & EKSPOR RESMI (KOP + PROGRAM + NILAI + FOTO + TTD KEPSEK NIP) */}
          {activeSubTab === 'cetak' && (
            <div className="space-y-4">
              <div className="vista-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 no-print">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <Award className="w-4 h-4 text-[#4d7c0f]" />
                  <span>Pratinjau Cetak Resmi — Ekstrakurikuler {activeProgram.name}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="vista-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak Laporan Eskul</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadWord}
                    className="vista-btn-secondary px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Word (.doc)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadTemplateExcel}
                    className="vista-btn-lime px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Unduh Excel Format Nilai (.xlsx)</span>
                  </button>
                </div>
              </div>

              <div
                data-testid="eskul-print-sheet"
                className="print-paper-preview print-only-sheet rounded-2xl border border-slate-300 p-6 sm:p-8 space-y-5 bg-white"
              >
                <KopSuratBlock school={school} />

                <div className="text-center space-y-1">
                  <h3 className="font-display font-extrabold text-base text-slate-950 uppercase">
                    LAPORAN PROGRAM, KEHADIRAN &amp; NILAI EKSTRAKURIKULER
                  </h3>
                  <p className="text-xs font-semibold text-slate-700 uppercase">
                    SEMESTER {school.semester} · TAHUN PELAJARAN {school.academicYear}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 text-xs text-slate-800 border-y border-slate-200 py-2.5">
                  <div className="flex gap-2">
                    <span className="font-semibold w-36 shrink-0">Nama Ekstrakurikuler</span>
                    <span className="font-bold">: {activeProgram.name}</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="font-semibold w-32 shrink-0">Kategori Bidang</span>
                    <span>: {activeProgram.category}</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="font-semibold w-36 shrink-0">Pembina / Pelatih</span>
                    <span>: {activeProgram.coachName}</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="font-semibold w-32 shrink-0">Jadwal &amp; Lokasi</span>
                    <span>
                      : {activeProgram.schedule} ({activeProgram.location})
                    </span>
                  </div>
                </div>

                {activeProgram.curriculum && (
                  <div className="border border-slate-300 rounded-xl p-3.5 bg-slate-50/70 text-xs space-y-1.5">
                    <p className="font-bold text-slate-900 uppercase text-[11px]">
                      Program &amp; Kurikulum Pembinaan
                    </p>
                    <p>
                      <strong>Tujuan:</strong> {activeProgram.curriculum.objective}
                    </p>
                    <p>
                      <strong>Target Kompetensi:</strong> {activeProgram.curriculum.targetCompetencies}
                    </p>
                    <p className="whitespace-pre-line">
                      <strong>Program Semester:</strong>
                      {'\n'}
                      {activeProgram.curriculum.semesterProgram}
                    </p>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs text-slate-900">
                    <thead>
                      <tr className="bg-slate-100">
                        <th className="border border-slate-700 px-2 py-2 text-center font-bold w-9">No</th>
                        <th className="border border-slate-700 px-2.5 py-2 text-left font-bold">Nama Siswa</th>
                        <th className="border border-slate-700 px-2 py-2 text-center font-bold w-24">NISN</th>
                        <th className="border border-slate-700 px-2 py-2 text-center font-bold w-20">NIS</th>
                        <th className="border border-slate-700 px-2 py-2 text-center font-bold w-14">Hadir</th>
                        <th className="border border-slate-700 px-2 py-2 text-center font-bold w-24 bg-lime-50">
                          Nilai
                        </th>
                        <th className="border border-slate-700 px-2.5 py-2 text-left font-bold">
                          Deskripsi Capaian
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeProgram.members.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="border border-slate-700 py-6 text-center text-slate-500">
                            Belum ada anggota terdaftar pada ekstrakurikuler ini.
                          </td>
                        </tr>
                      ) : (
                        activeProgram.members.map((m, idx) => (
                          <tr key={m.id}>
                            <td className="border border-slate-700 px-2 py-1.5 text-center font-mono">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-700 px-2.5 py-1.5 font-semibold">
                              {m.studentName}{' '}
                              <span className="text-[10px] font-normal text-slate-500">({m.rombel})</span>
                            </td>
                            <td className="border border-slate-700 px-2 py-1.5 text-center font-mono text-[11px]">
                              {m.studentNisn}
                            </td>
                            <td className="border border-slate-700 px-2 py-1.5 text-center font-mono text-[11px]">
                              {m.studentNis || '-'}
                            </td>
                            <td className="border border-slate-700 px-2 py-1.5 text-center font-mono">
                              {m.attendanceCount}x
                            </td>
                            <td className="border border-slate-700 px-2 py-1.5 text-center font-bold bg-lime-50/50">
                              {m.grade}
                            </td>
                            <td className="border border-slate-700 px-2.5 py-1.5 text-[11px] leading-relaxed">
                              {m.note}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {(activeProgram.photos || []).length > 0 && (
                  <div className="space-y-2 pt-2">
                    <p className="text-xs font-bold uppercase text-slate-900">
                      Dokumentasi Foto Kegiatan
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      {(activeProgram.photos || []).slice(0, 4).map((p) => (
                        <div
                          key={p.id}
                          className="border border-slate-300 rounded-lg p-2 text-center space-y-1"
                        >
                          <img
                            src={p.dataUrl}
                            alt={p.caption}
                            className="w-full h-36 object-cover rounded"
                          />
                          <p className="text-[11px] font-semibold text-slate-800">{p.caption}</p>
                          <p className="text-[10px] font-mono text-slate-500">{p.date}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <PrincipalSignatureBlock
                  school={school}
                  teacherName={activeProgram.coachName}
                  teacherNip={activeProgram.coachNip || user.nipOrNisn}
                  teacherRoleLabel="Pembina Ekstrakurikuler"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
