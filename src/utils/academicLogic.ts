import type {
  AdminDocument,
  CbtAttempt,
  Classroom,
  EducationLevel,
  ExamPackage,
  ExtracurricularProgram,
  QuestionItem,
  School,
  StudentRecord,
  SupervisionNote,
  TeachingJournal,
  TpItem,
  UserProfile,
} from '../types';
import { inferEducationLevelFromName } from './kurikulum2026';

export interface GradeSummary {
  score: number;
  correctCount: number;
  totalQuestions: number;
  gradedAutoCount: number;
  details: Array<{
    questionId: string;
    number: number;
    isCorrect: boolean;
    studentAnswer: string;
    correctAnswer: string;
  }>;
}

export interface SupervisionItem {
  key: string;
  label: string;
  ready: boolean;
  detail: string;
}

export interface SupervisionReadiness {
  items: SupervisionItem[];
  completedCount: number;
  totalCount: number;
  percentage: number;
}

export function calculateStudentAverage(student: StudentRecord, tpList: TpItem[]): number {
  const tpValues = tpList
    .map((tp) => student.scores[tp.id])
    .filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));

  const combined = [...tpValues];
  if (typeof student.sumatif === 'number' && !Number.isNaN(student.sumatif) && student.sumatif > 0) {
    combined.push(student.sumatif);
  }
  if (combined.length === 0) return 0;
  const total = combined.reduce((acc, val) => acc + val, 0);
  return Math.round(total / combined.length);
}

export function generateReportDescription(
  student: StudentRecord,
  tpList: TpItem[],
  kktp = 75
): string {
  if (student.customDescription && student.customDescription.trim().length > 0) {
    return student.customDescription.trim();
  }
  if (tpList.length === 0) {
    return `Ananda ${student.name} mengikuti pembelajaran dengan baik sepanjang semester.`;
  }

  const scoredTps = tpList
    .map((tp) => ({
      tp,
      score: typeof student.scores[tp.id] === 'number' ? student.scores[tp.id] : 0,
    }))
    .sort((a, b) => b.score - a.score);

  const highest = scoredTps[0];
  const lowest = scoredTps[scoredTps.length - 1];

  const highPredicate =
    highest.score >= 90
      ? 'penguasaan yang sangat baik'
      : highest.score >= kktp
        ? 'penguasaan yang baik'
        : 'perkembangan bertahap';

  if (scoredTps.length === 1 || highest.tp.id === lowest.tp.id) {
    return `Ananda ${student.name} menunjukkan ${highPredicate} dalam materi ${highest.tp.title.toLowerCase()}.`;
  }

  if (lowest.score < kktp) {
    return `Ananda ${student.name} menunjukkan ${highPredicate} dalam ${highest.tp.title.toLowerCase()}, namun masih perlu bimbingan dalam ${lowest.tp.title.toLowerCase()}.`;
  }

  return `Ananda ${student.name} menunjukkan ${highPredicate} dalam ${highest.tp.title.toLowerCase()} serta pemahaman yang stabil pada ${lowest.tp.title.toLowerCase()}.`;
}

export function gradeCbtSubmission(
  questions: QuestionItem[],
  answers: Record<string, string>
): GradeSummary {
  if (questions.length === 0) {
    return {
      score: 0,
      correctCount: 0,
      totalQuestions: 0,
      gradedAutoCount: 0,
      details: [],
    };
  }

  let correctCount = 0;
  let earnedPoints = 0;
  let totalPoints = 0;
  let gradedAutoCount = 0;

  const details = questions.map((q) => {
    const rawStudent = (answers[q.id] ?? '').trim();
    const rawKey = q.correctAnswer.trim();
    const pts = q.points > 0 ? q.points : 10;
    totalPoints += pts;

    let isCorrect = false;
    if (q.type === 'pg') {
      gradedAutoCount += 1;
      isCorrect = rawStudent.toUpperCase() === rawKey.toUpperCase() && rawStudent.length > 0;
    } else {
      gradedAutoCount += 1;
      isCorrect =
        rawStudent.length > 0 &&
        (rawStudent.toLowerCase().includes(rawKey.toLowerCase()) ||
          rawKey.toLowerCase().includes(rawStudent.toLowerCase()));
    }

    if (isCorrect) {
      correctCount += 1;
      earnedPoints += pts;
    }

    return {
      questionId: q.id,
      number: q.number,
      isCorrect,
      studentAnswer: rawStudent || '-',
      correctAnswer: rawKey,
    };
  });

  const score = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;

  return {
    score,
    correctCount,
    totalQuestions: questions.length,
    gradedAutoCount,
    details,
  };
}

export function generateParallelRombels(gradeLevel: string, endLetter: string): string[] {
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const cleanGrade = gradeLevel.trim() || 'VII';
  const targetIdx = letters.indexOf(endLetter.toUpperCase());
  const count = targetIdx >= 0 ? targetIdx + 1 : 1;
  return letters.slice(0, count).map((l) => `${cleanGrade} ${l}`);
}

export function calculatePromesStats(
  tpList: TpItem[],
  promesGrid: Record<string, number[]>
): { totalJp: number; allocatedWeeks: number; scheduledTpCount: number } {
  let totalJp = 0;
  const weekSet = new Set<number>();
  let scheduledTpCount = 0;

  for (const tp of tpList) {
    totalJp += tp.jp;
    const weeks = promesGrid[tp.id] ?? [];
    if (weeks.length > 0) {
      scheduledTpCount += 1;
      weeks.forEach((w) => weekSet.add(w));
    }
  }

  return {
    totalJp,
    allocatedWeeks: weekSet.size,
    scheduledTpCount,
  };
}

export function calculateSupervisionReadiness(
  classroom: Classroom,
  documents: AdminDocument[],
  exams: ExamPackage[]
): SupervisionReadiness {
  const classDocs = documents.filter((d) => d.classroomId === classroom.id);
  const classExams = exams.filter((e) => e.classroomId === classroom.id);

  const hasDoc = (type: AdminDocument['docType']) =>
    classDocs.some((d) => d.docType === type && d.content.trim().length > 20);

  const promesStats = calculatePromesStats(classroom.tpList, classroom.promesGrid);
  const hasGrades = classroom.students.some(
    (s) => Object.keys(s.scores).length > 0 || s.sumatif > 0
  );

  const items: SupervisionItem[] = [
    {
      key: 'atp',
      label: 'Alur Tujuan Pembelajaran (ATP)',
      ready: hasDoc('atp') || classroom.tpList.length >= 2,
      detail: `${classroom.tpList.length} TP terpetakan`,
    },
    {
      key: 'prota',
      label: 'Program Tahunan (Prota)',
      ready: hasDoc('prota'),
      detail: hasDoc('prota') ? 'Dokumen siap cetak' : 'Belum dibuat',
    },
    {
      key: 'promes',
      label: 'Program Semester (Promes)',
      ready: promesStats.allocatedWeeks > 0,
      detail: `${promesStats.allocatedWeeks} minggu efektif · ${promesStats.totalJp} JP`,
    },
    {
      key: 'silabus',
      label: 'Silabus Mata Pelajaran',
      ready: hasDoc('silabus'),
      detail: hasDoc('silabus') ? 'Dokumen siap cetak' : 'Belum dibuat',
    },
    {
      key: 'modul_ajar',
      label: 'Modul Ajar / RPP',
      ready: hasDoc('modul_ajar'),
      detail: `${classDocs.filter((d) => d.docType === 'modul_ajar').length} modul tersusun`,
    },
    {
      key: 'asesmen',
      label: 'Asesmen Sumatif & Bank Soal',
      ready: classExams.length > 0,
      detail: `${classExams.length} paket soal`,
    },
    {
      key: 'nilai',
      label: 'Daftar Nilai & Deskripsi Rapor',
      ready: hasGrades,
      detail: `${classroom.students.length} siswa tercatat`,
    },
  ];

  const completedCount = items.filter((i) => i.ready).length;
  const percentage = Math.round((completedCount / items.length) * 100);

  return {
    items,
    completedCount,
    totalCount: items.length,
    percentage,
  };
}

export function generateCbtCode(subject: string, gradeLevel: string, seedSuffix?: string): string {
  const cleanSub =
    subject
      .replace(/[^a-zA-Z]/g, '')
      .toUpperCase()
      .slice(0, 3) || 'UJN';
  const cleanGrade =
    gradeLevel
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 3) || 'VII';
  const suffix =
    seedSuffix ??
    Math.floor(100 + Math.random() * 900)
      .toString()
      .slice(0, 3);
  return `${cleanSub}-${cleanGrade}${suffix}`;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSafeLogoDataUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  return (
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(url) ||
    /^\/src\/assets\/images\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/.test(url)
  );
}

const DEFAULT_WORD_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 80 80">
  <path d="M40 6 L68 16 V40 C68 57 55 68 40 74 C25 68 12 57 12 40 V16 Z" fill="#1e293b" stroke="#4d7c0f" stroke-width="3"/>
  <path d="M24 38 C30 35 36 36 40 40 C44 36 50 35 56 38 V52 C50 49 44 50 40 54 C36 50 30 49 24 52 Z" fill="#ffffff"/>
  <polygon points="40,18 42.5,24 49,24.5 44,28.5 45.5,35 40,31.5 34.5,35 36,28.5 31,24.5 37.5,24" fill="#a3e635"/>
</svg>`;

export function normalizeNpsnKey(raw?: string): string {
  return (raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function buildCanonicalSchoolIdFromNpsn(npsnOrCode: string): string {
  const clean = normalizeNpsnKey(npsnOrCode).slice(0, 24);
  return `sch-npsn-${(clean || 'custom').toLowerCase()}`;
}

export function resolveOrCreateSchoolByCode(
  schools: School[],
  codeOrNpsn?: string,
  fallbackSchoolId?: string,
  customSchoolName?: string,
  educationLevel?: EducationLevel
): { school: School; isNew: boolean } {
  const cleanCode = (codeOrNpsn || '').trim().toUpperCase();
  const cleanKey = normalizeNpsnKey(cleanCode);
  if (cleanCode && cleanKey) {
    const canonicalId = buildCanonicalSchoolIdFromNpsn(cleanCode);
    const matched = schools.find(
      (s) =>
        s.id === canonicalId ||
        normalizeNpsnKey(s.schoolCode) === cleanKey ||
        normalizeNpsnKey(s.npsn) === cleanKey
    );
    if (matched) return { school: matched, isNew: false };

    const safeName =
      customSchoolName && customSchoolName.trim().length >= 3
        ? customSchoolName.trim()
        : `Sekolah NPSN ${cleanCode}`;
    const resolvedLevel = educationLevel || inferEducationLevelFromName(safeName);
    const created: School = {
      id: canonicalId,
      name: safeName,
      npsn: cleanCode,
      schoolCode: cleanCode,
      educationLevel: resolvedLevel,
      regencyHeader: 'PEMERINTAH KABUPATEN / KOTA — DINAS PENDIDIKAN',
      address: 'Alamat sekolah dapat dilengkapi melalui menu Kop Surat',
      principalName: 'Kepala Sekolah',
      principalNip: '-',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      status: 'active',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    return { school: created, isNew: true };
  }

  const byId = schools.find((s) => s.id === fallbackSchoolId);
  return { school: byId || schools[0], isNew: false };
}

export interface SchoolDatasetBundle {
  schools: School[];
  users: UserProfile[];
  classrooms: Classroom[];
  documents: AdminDocument[];
  journals: TeachingJournal[];
  exams: ExamPackage[];
  attempts: CbtAttempt[];
  supervisionNotes: SupervisionNote[];
  extracurriculars: ExtracurricularProgram[];
}

export interface RekeySchoolResult {
  bundle: SchoolDatasetBundle;
  updatedSchool: School;
  oldSchoolId: string;
  newSchoolId: string;
  rekeyed: boolean;
}

export function rekeySchoolAcrossDataset(
  bundle: SchoolDatasetBundle,
  targetSchoolId: string,
  patch: Partial<School>
): RekeySchoolResult {
  const patchNpsnKey = normalizeNpsnKey(patch.npsn);
  const existing =
    bundle.schools.find((s) => s.id === targetSchoolId) ||
    (patchNpsnKey ? bundle.schools.find((s) => normalizeNpsnKey(s.npsn) === patchNpsnKey) : undefined);

  if (!existing) {
    const fallbackNpsn = (patch.npsn || patch.schoolCode || targetSchoolId).trim();
    const nextId = normalizeNpsnKey(fallbackNpsn)
      ? buildCanonicalSchoolIdFromNpsn(fallbackNpsn)
      : targetSchoolId;
    const nextName = (patch.name || `Sekolah NPSN ${fallbackNpsn}`).trim();
    const created: School = {
      id: nextId,
      name: nextName,
      npsn: fallbackNpsn,
      schoolCode: (patch.schoolCode || fallbackNpsn).trim(),
      educationLevel: patch.educationLevel || inferEducationLevelFromName(nextName),
      regencyHeader: patch.regencyHeader || 'PEMERINTAH KABUPATEN / KOTA — DINAS PENDIDIKAN',
      address: patch.address || 'Alamat sekolah dapat dilengkapi melalui menu Kop Surat',
      principalName: patch.principalName || 'Kepala Sekolah',
      principalNip: patch.principalNip || '-',
      logoUrl: patch.logoUrl,
      academicYear: patch.academicYear || '2026/2027',
      semester: patch.semester || 'Ganjil',
      status: patch.status || 'active',
      createdAt: patch.createdAt || new Date().toISOString().slice(0, 10),
    };
    return {
      bundle: { ...bundle, schools: [created, ...bundle.schools] },
      updatedSchool: created,
      oldSchoolId: targetSchoolId,
      newSchoolId: nextId,
      rekeyed: nextId !== targetSchoolId,
    };
  }

  const nextNpsn = (patch.npsn !== undefined ? patch.npsn : existing.npsn).trim() || existing.npsn;
  const nextId = normalizeNpsnKey(nextNpsn)
    ? buildCanonicalSchoolIdFromNpsn(nextNpsn)
    : existing.id;
  const nextName = (patch.name !== undefined ? patch.name : existing.name).trim() || existing.name;
  const nextCode =
    (patch.schoolCode !== undefined ? patch.schoolCode : existing.schoolCode).trim() || nextNpsn;
  const nextLevel =
    patch.educationLevel || existing.educationLevel || inferEducationLevelFromName(nextName);

  const updatedSchool: School = {
    ...existing,
    ...patch,
    id: nextId,
    name: nextName,
    npsn: nextNpsn,
    schoolCode: nextCode,
    educationLevel: nextLevel,
  };

  const matchIds = new Set<string>([existing.id, targetSchoolId, nextId]);
  const seenSchoolIds = new Set<string>();
  const nextSchools: School[] = [];
  for (const s of bundle.schools) {
    if (matchIds.has(s.id)) {
      if (!seenSchoolIds.has(nextId)) {
        seenSchoolIds.add(nextId);
        nextSchools.push(updatedSchool);
      }
      continue;
    }
    if (!seenSchoolIds.has(s.id)) {
      seenSchoolIds.add(s.id);
      nextSchools.push(s);
    }
  }
  if (!seenSchoolIds.has(nextId)) {
    nextSchools.unshift(updatedSchool);
  }

  const nextBundle: SchoolDatasetBundle = {
    schools: nextSchools,
    users: bundle.users.map((u) =>
      u.schoolId !== 'ALL' && matchIds.has(u.schoolId)
        ? { ...u, schoolId: nextId, schoolName: nextName }
        : u
    ),
    classrooms: bundle.classrooms.map((c) =>
      matchIds.has(c.schoolId) ? { ...c, schoolId: nextId, schoolName: nextName } : c
    ),
    documents: bundle.documents.map((d) =>
      matchIds.has(d.schoolId) ? { ...d, schoolId: nextId } : d
    ),
    journals: bundle.journals.map((j) =>
      matchIds.has(j.schoolId) ? { ...j, schoolId: nextId } : j
    ),
    exams: bundle.exams.map((e) =>
      matchIds.has(e.schoolId) ? { ...e, schoolId: nextId, schoolName: nextName } : e
    ),
    attempts: bundle.attempts.map((a) =>
      matchIds.has(a.schoolId) ? { ...a, schoolId: nextId } : a
    ),
    supervisionNotes: bundle.supervisionNotes.map((n) =>
      matchIds.has(n.schoolId) ? { ...n, schoolId: nextId } : n
    ),
    extracurriculars: bundle.extracurriculars.map((ex) =>
      matchIds.has(ex.schoolId) ? { ...ex, schoolId: nextId } : ex
    ),
  };

  return {
    bundle: nextBundle,
    updatedSchool,
    oldSchoolId: existing.id,
    newSchoolId: nextId,
    rekeyed: existing.id !== nextId,
  };
}

export function upsertSchoolByNpsn(
  bundle: SchoolDatasetBundle,
  incoming: Omit<School, 'id'> & { id?: string }
): RekeySchoolResult & { mergedExisting: boolean } {
  const cleanNpsn = (incoming.npsn || incoming.schoolCode || '').trim();
  const npsnKey = normalizeNpsnKey(cleanNpsn);
  const canonicalId = npsnKey
    ? buildCanonicalSchoolIdFromNpsn(cleanNpsn)
    : incoming.id || buildCanonicalSchoolIdFromNpsn(incoming.name);

  const existing = bundle.schools.find(
    (s) =>
      s.id === canonicalId ||
      (npsnKey.length > 0 && normalizeNpsnKey(s.npsn) === npsnKey) ||
      (incoming.id ? s.id === incoming.id : false)
  );

  if (existing) {
    const res = rekeySchoolAcrossDataset(bundle, existing.id, {
      ...incoming,
      npsn: cleanNpsn || existing.npsn,
      schoolCode: (incoming.schoolCode || cleanNpsn || existing.schoolCode).trim(),
      educationLevel:
        incoming.educationLevel ||
        existing.educationLevel ||
        inferEducationLevelFromName(incoming.name || existing.name),
    });
    return { ...res, mergedExisting: true };
  }

  const created: School = {
    ...incoming,
    id: canonicalId,
    npsn: cleanNpsn,
    schoolCode: (incoming.schoolCode || cleanNpsn).trim(),
    educationLevel: incoming.educationLevel || inferEducationLevelFromName(incoming.name),
  };

  return {
    bundle: {
      ...bundle,
      schools: [created, ...bundle.schools],
    },
    updatedSchool: created,
    oldSchoolId: canonicalId,
    newSchoolId: canonicalId,
    rekeyed: false,
    mergedExisting: false,
  };
}

export function normalizeDatasetSchoolKeys(bundle: SchoolDatasetBundle): SchoolDatasetBundle {
  const idMap = new Map<string, { id: string; name: string }>();
  const dedupedSchools: School[] = [];
  const seenCanonical = new Set<string>();

  for (const sch of bundle.schools) {
    const canonicalId = normalizeNpsnKey(sch.npsn)
      ? buildCanonicalSchoolIdFromNpsn(sch.npsn)
      : sch.id;
    const resolvedLevel = sch.educationLevel || inferEducationLevelFromName(sch.name);
    idMap.set(sch.id, { id: canonicalId, name: sch.name });
    idMap.set(canonicalId, { id: canonicalId, name: sch.name });

    if (!seenCanonical.has(canonicalId)) {
      seenCanonical.add(canonicalId);
      dedupedSchools.push({
        ...sch,
        id: canonicalId,
        educationLevel: resolvedLevel,
      });
    }
  }

  // Known legacy seed aliases for smooth localStorage migration
  const legacyAliases: Array<[string, string]> = [
    ['sch-nusantara-01', 'sch-npsn-20219901'],
    ['sch-harapan-02', 'sch-npsn-20403182'],
    ['sch-mentari-03', 'sch-npsn-20532194'],
  ];
  for (const [legacyId, canonicalId] of legacyAliases) {
    if (!idMap.has(legacyId)) {
      const target = dedupedSchools.find((s) => s.id === canonicalId);
      if (target) {
        idMap.set(legacyId, { id: target.id, name: target.name });
      }
    }
  }

  const remapId = (schoolId: string) => idMap.get(schoolId)?.id || schoolId;
  const remapName = (schoolId: string, fallbackName: string) =>
    idMap.get(schoolId)?.name || fallbackName;

  return {
    schools: dedupedSchools,
    users: bundle.users.map((u) =>
      u.schoolId === 'ALL'
        ? u
        : {
            ...u,
            schoolId: remapId(u.schoolId),
            schoolName: remapName(u.schoolId, u.schoolName),
          }
    ),
    classrooms: bundle.classrooms.map((c) => ({
      ...c,
      schoolId: remapId(c.schoolId),
      schoolName: remapName(c.schoolId, c.schoolName),
    })),
    documents: bundle.documents.map((d) => ({ ...d, schoolId: remapId(d.schoolId) })),
    journals: bundle.journals.map((j) => ({ ...j, schoolId: remapId(j.schoolId) })),
    exams: bundle.exams.map((e) => ({
      ...e,
      schoolId: remapId(e.schoolId),
      schoolName: remapName(e.schoolId, e.schoolName),
    })),
    attempts: bundle.attempts.map((a) => ({ ...a, schoolId: remapId(a.schoolId) })),
    supervisionNotes: bundle.supervisionNotes.map((n) => ({ ...n, schoolId: remapId(n.schoolId) })),
    extracurriculars: bundle.extracurriculars.map((ex) => ({
      ...ex,
      schoolId: remapId(ex.schoolId),
    })),
  };
}

export function buildWordExportHtml(
  school: School,
  classroom: Classroom,
  docTitle: string,
  bodyHtml: string,
  teacherInfo?: { name?: string; nip?: string }
): string {
  const logoMarkup = isSafeLogoDataUrl(school.logoUrl)
    ? `<img src="${escapeHtml(school.logoUrl!)}" alt="Logo ${escapeHtml(school.name)}" style="width:68px;height:68px;object-fit:contain;" />`
    : DEFAULT_WORD_LOGO_SVG;

  const formattedDate = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="id">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(docTitle)}</title>
<style>
  body { font-family: 'Calibri', 'Arial', sans-serif; font-size: 11pt; line-height: 1.5; color: #111; margin: 24px; }
  .kop-table { width: 100%; border-collapse: collapse; border-bottom: 3px double #000; margin-bottom: 18px; }
  .kop-table td { vertical-align: middle; padding-bottom: 10px; }
  .kop-logo { width: 82px; text-align: center; }
  .kop-text { text-align: center; padding-right: 40px; }
  .kop-text h3 { margin: 0; font-size: 11pt; text-transform: uppercase; letter-spacing: 0.5px; }
  .kop-text h2 { margin: 2px 0; font-size: 15pt; text-transform: uppercase; }
  .kop-text p { margin: 2px 0; font-size: 9.5pt; color: #333; }
  .meta { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 10.5pt; }
  .meta td { padding: 3px 6px; vertical-align: top; }
  table.grid { width: 100%; border-collapse: collapse; margin: 12px 0; }
  table.grid th, table.grid td { border: 1px solid #333; padding: 6px 8px; text-align: left; }
  table.grid th { background: #e8f0fa; }
  .ttd { width: 100%; margin-top: 38px; border-collapse: collapse; }
  .ttd td { width: 50%; text-align: center; vertical-align: top; line-height: 1.5; }
  .ttd-name { font-weight: bold; text-decoration: underline; }
  img { max-width: 320px; height: auto; margin: 4px 0; }
</style>
</head>
<body>
  <table class="kop-table">
    <tr>
      <td class="kop-logo">${logoMarkup}</td>
      <td class="kop-text">
        <h3>${escapeHtml(school.regencyHeader)}</h3>
        <h2>${escapeHtml(school.name)}</h2>
        <p>${escapeHtml(school.address)} · NPSN: ${escapeHtml(school.npsn)}</p>
      </td>
    </tr>
  </table>
  <h2 style="text-align:center;font-size:13pt;margin-bottom:12px;">${escapeHtml(docTitle)}</h2>
  <table class="meta">
    <tr>
      <td width="22%"><strong>Mata Pelajaran</strong></td>
      <td width="28%">: ${escapeHtml(classroom.subject)}</td>
      <td width="22%"><strong>Tahun Ajaran</strong></td>
      <td width="28%">: ${escapeHtml(classroom.academicYear)}</td>
    </tr>
    <tr>
      <td><strong>Kelas / Fase</strong></td>
      <td>: ${escapeHtml(classroom.activeRombel)} / ${escapeHtml(classroom.fase)}</td>
      <td><strong>Semester</strong></td>
      <td>: ${escapeHtml(classroom.semester)}</td>
    </tr>
  </table>
  <div>${bodyHtml}</div>
  <table class="ttd">
    <tr>
      <td>Mengetahui,<br/>Kepala Sekolah<br/><br/><br/><br/><span class="ttd-name">${escapeHtml(school.principalName || 'Kepala Sekolah')}</span><br/>NIP. ${escapeHtml(school.principalNip || '-')}</td>
      <td>${escapeHtml(formattedDate)}<br/>Guru Mata Pelajaran<br/><br/><br/><br/><span class="ttd-name">${escapeHtml(teacherInfo?.name || '_________________________')}</span>${teacherInfo?.nip ? `<br/>NIP. ${escapeHtml(teacherInfo.nip)}` : ''}</td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Formats a student's QR code payload cleanly for scanning.
 */
export function buildStudentQrPayload(student: Pick<StudentRecord, 'nisn' | 'name' | 'rombel'>): string {
  return `KAPURAERO|${student.nisn.trim()}|${student.name.trim()}|${student.rombel.trim()}`;
}

/**
 * Parses either a KapurAero QR string ("KAPURAERO|NISN|NAME|ROMBEL") or a raw NISN / barcode value.
 */
export function parseStudentQrPayload(raw: string): { nisn: string; name?: string } | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  if (cleaned.toUpperCase().startsWith('KAPURAERO|')) {
    const parts = cleaned.split('|');
    const nisn = (parts[1] || '').trim();
    const name = (parts[2] || '').trim() || undefined;
    if (!nisn) return null;
    return { nisn, name };
  }
  // Fallback: direct NISN / barcode scan
  const digitsOrCode = cleaned.replace(/\s+/g, '');
  if (digitsOrCode.length < 3) return null;
  return { nisn: digitsOrCode };
}

/**
 * Normalizes an Indonesian phone number to digits-only international format (62...) for wa.me links.
 */
export function normalizeWhatsAppPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('62')) {
    return digits;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

export interface ParentWhatsAppOptions {
  schoolName: string;
  teacherName: string;
  subject: string;
  student: StudentRecord;
  averageScore: number;
  kktp: number;
  dateLabel: string;
  includeAttendance: boolean;
  includeAttitude: boolean;
  includeGrades: boolean;
  includeDismissal: boolean;
  dismissalNote?: string;
  extraNote?: string;
}

const ATTENDANCE_LABEL_MAP: Record<StudentRecord['attendance'], string> = {
  H: 'Hadir',
  S: 'Sakit',
  I: 'Izin',
  A: 'Alpa / Tanpa Keterangan',
  BELUM: 'Belum Tercatat',
};

export function buildParentWhatsAppMessage(opts: ParentWhatsAppOptions): string {
  const { student } = opts;
  const parentGreeting = student.parentName?.trim()
    ? `Yth. ${student.parentName.trim()}`
    : `Yth. Bapak/Ibu Wali Murid dari Ananda ${student.name}`;

  const lines: string[] = [
    `Assalamu'alaikum / Selamat siang ${parentGreeting},`,
    `Berikut laporan perkembangan harian Ananda *${student.name}* (${student.rombel} · NISN ${student.nisn}) dari *${opts.schoolName}* pada tanggal ${opts.dateLabel}:`,
    '',
  ];

  if (opts.includeAttendance) {
    const statusText = ATTENDANCE_LABEL_MAP[student.attendance] || 'Belum Tercatat';
    const methodSuffix =
      student.attendance === 'H' && student.checkInTime
        ? ` (Scan QR Pukul ${student.checkInTime} WIB)`
        : '';
    lines.push(`• *Kehadiran*: ${statusText}${methodSuffix}`);
  }

  if (opts.includeAttitude) {
    const pred = student.attitude || 'Baik';
    const detail = student.attitudeNote?.trim() ? ` — ${student.attitudeNote.trim()}` : '';
    lines.push(`• *Sikap & Karakter*: ${pred}${detail}`);
  }

  if (opts.includeGrades) {
    const tuntas = opts.averageScore >= opts.kktp ? 'Tuntas KKTP' : 'Perlu Bimbingan';
    lines.push(
      `• *Perkembangan Nilai (${opts.subject})*: Rata-rata *${opts.averageScore}* (${tuntas}, KKTP ${opts.kktp})`
    );
  }

  if (opts.includeDismissal) {
    const outTime = student.checkOutTime?.trim() || '14:00';
    const dismissalMsg =
      opts.dismissalNote?.trim() ||
      `Ananda telah menyelesaikan kegiatan belajar mengajar dan dipulangkan pada pukul ${outTime} WIB. Mohon pendampingan penjemputan/kepulangan di rumah.`;
    lines.push(`• *Info Kepulangan*: ${dismissalMsg}`);
  }

  if (opts.extraNote?.trim()) {
    lines.push('', `*Catatan Guru*: ${opts.extraNote.trim()}`);
  }

  lines.push('', `Terima kasih atas kerja samanya.`, `Salam hangat,`, `*${opts.teacherName}* (${opts.schoolName})`);
  return lines.join('\n');
}

export function buildWhatsAppUrl(rawPhone: string, message: string): string {
  const phone = normalizeWhatsAppPhone(rawPhone);
  if (phone.length < 9 || phone.length > 16) return '';
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export interface SchoolQualityMetric {
  schoolId: string;
  schoolName: string;
  shortName: string;
  teacherCount: number;
  studentCount: number;
  avgScore: number;
  attendanceRate: number;
  adminReadiness: number;
  kktpPassRate: number;
  cbtCount: number;
}

export function computeEducationQualityMetrics(
  schools: School[],
  users: Array<{ role: string; schoolId: string; status: string }>,
  classrooms: Classroom[],
  documents: AdminDocument[],
  exams: ExamPackage[]
): SchoolQualityMetric[] {
  return schools.map((sch) => {
    const schClasses = classrooms.filter((c) => c.schoolId === sch.id);
    const schStudents = schClasses.flatMap((c) => c.students);
    const teacherCount = users.filter((u) => u.schoolId === sch.id && u.role === 'guru').length;

    let totalScore = 0;
    let passedCount = 0;
    let presentCount = 0;

    for (const cls of schClasses) {
      for (const stu of cls.students) {
        const avg = calculateStudentAverage(stu, cls.tpList);
        totalScore += avg;
        if (avg >= cls.kktp) passedCount += 1;
        if (stu.attendance === 'H') presentCount += 1;
      }
    }

    const avgScore = schStudents.length > 0 ? Math.round(totalScore / schStudents.length) : 0;
    const kktpPassRate =
      schStudents.length > 0 ? Math.round((passedCount / schStudents.length) * 100) : 0;
    const attendanceRate =
      schStudents.length > 0 ? Math.round((presentCount / schStudents.length) * 100) : 0;

    const readinessValues = schClasses.map(
      (c) => calculateSupervisionReadiness(c, documents, exams).percentage
    );
    const adminReadiness =
      readinessValues.length > 0
        ? Math.round(readinessValues.reduce((a, b) => a + b, 0) / readinessValues.length)
        : 0;

    const cbtCount = exams.filter((e) => e.schoolId === sch.id && e.isPublishedCbt).length;

    const words = sch.name.split(/\s+/);
    const shortName = words.length > 2 ? `${words[0]} ${words[1]}` : sch.name;

    return {
      schoolId: sch.id,
      schoolName: sch.name,
      shortName,
      teacherCount,
      studentCount: schStudents.length,
      avgScore,
      attendanceRate,
      adminReadiness,
      kktpPassRate,
      cbtCount,
    };
  });
}

