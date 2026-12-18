import type {
  Classroom,
  ExtracurricularProgram,
  GradeSubmissionRecord,
  GradingPeriodKey,
  UserProfile,
} from '../types';
import { calculateStudentAverage } from './academicLogic';

export interface GradingPeriodSpec {
  key: GradingPeriodKey;
  label: string;
  shortLabel: string;
  semester: 'Ganjil' | 'Genap';
}

export const GRADING_PERIOD_OPTIONS: GradingPeriodSpec[] = [
  {
    key: 'UTS_GANJIL',
    label: 'Tengah Semester Ganjil (STS 1)',
    shortLabel: 'STS Ganjil',
    semester: 'Ganjil',
  },
  {
    key: 'UAS_GANJIL',
    label: 'Akhir Semester Ganjil (SAS / Rapor 1)',
    shortLabel: 'SAS Ganjil',
    semester: 'Ganjil',
  },
  {
    key: 'UTS_GENAP',
    label: 'Tengah Semester Genap (STS 2)',
    shortLabel: 'STS Genap',
    semester: 'Genap',
  },
  {
    key: 'UAS_GENAP',
    label: 'Akhir Semester Genap (SAS / Rapor 2)',
    shortLabel: 'SAS Genap',
    semester: 'Genap',
  },
];

export function getGradingPeriodLabel(period: GradingPeriodKey): string {
  return GRADING_PERIOD_OPTIONS.find((p) => p.key === period)?.label || period;
}

export function getDefaultGradingPeriod(semester?: 'Ganjil' | 'Genap'): GradingPeriodKey {
  return semester === 'Genap' ? 'UAS_GENAP' : 'UAS_GANJIL';
}

export function buildSubmissionKey(period: GradingPeriodKey, rombel: string): string {
  return `${period}::${rombel.trim()}`;
}

export interface GradingProgressSummary {
  studentCount: number;
  gradedCount: number;
  averageScore: number;
  isComplete: boolean;
}

export function computeClassroomRombelGradingProgress(
  classroom: Classroom,
  rombel: string
): GradingProgressSummary {
  const cleanRombel = rombel.trim();
  const matched = classroom.students.filter(
    (s) => (s.rombel || classroom.activeRombel).trim() === cleanRombel
  );
  const targets =
    matched.length > 0 || classroom.teacherType === 'guru_mapel' ? matched : classroom.students;

  if (targets.length === 0) {
    return { studentCount: 0, gradedCount: 0, averageScore: 0, isComplete: false };
  }

  let gradedCount = 0;
  let totalAvg = 0;
  for (const stu of targets) {
    const avg = calculateStudentAverage(stu, classroom.tpList);
    const hasTp = Object.values(stu.scores || {}).some((v) => Number(v) > 0);
    if (Number(stu.sumatif) > 0 || hasTp) {
      gradedCount += 1;
      totalAvg += avg;
    }
  }

  return {
    studentCount: targets.length,
    gradedCount,
    averageScore: gradedCount > 0 ? Math.round(totalAvg / gradedCount) : 0,
    isComplete: gradedCount > 0 && gradedCount === targets.length,
  };
}

export function computeEskulRombelGradingProgress(
  program: ExtracurricularProgram,
  rombel: string
): GradingProgressSummary {
  const cleanRombel = rombel.trim();
  const targets =
    cleanRombel === 'ALL'
      ? program.members
      : program.members.filter((m) => (m.rombel || '').trim() === cleanRombel);

  if (targets.length === 0) {
    return { studentCount: 0, gradedCount: 0, averageScore: 0, isComplete: false };
  }

  let gradedCount = 0;
  for (const m of targets) {
    if (m.grade && (m.note || '').trim().length > 0) {
      gradedCount += 1;
    }
  }

  return {
    studentCount: targets.length,
    gradedCount,
    averageScore: 0,
    isComplete: gradedCount > 0 && gradedCount === targets.length,
  };
}

export function getClassroomSubmissionRecord(
  classroom: Classroom,
  period: GradingPeriodKey,
  rombel: string
): GradeSubmissionRecord | undefined {
  return classroom.gradeSubmissions?.[buildSubmissionKey(period, rombel)];
}

export function getEskulSubmissionRecord(
  program: ExtracurricularProgram,
  period: GradingPeriodKey,
  rombel: string
): GradeSubmissionRecord | undefined {
  const exact = program.gradeSubmissions?.[buildSubmissionKey(period, rombel)];
  if (exact) return exact;
  return program.gradeSubmissions?.[buildSubmissionKey(period, 'ALL')];
}

export function finalizeClassroomGradesForRombel(
  classroom: Classroom,
  rombel: string,
  period: GradingPeriodKey,
  teacher: Pick<UserProfile, 'uid' | 'displayName'>,
  note?: string
): { updatedClassroom: Classroom; record: GradeSubmissionRecord } {
  const cleanRombel = rombel.trim() || classroom.activeRombel;
  const key = buildSubmissionKey(period, cleanRombel);
  const progress = computeClassroomRombelGradingProgress(classroom, cleanRombel);
  const nowIso = new Date().toISOString();

  const record: GradeSubmissionRecord = {
    id: `sub-cls-${classroom.id}-${period}-${cleanRombel.replace(/\s+/g, '')}`,
    period,
    rombel: cleanRombel,
    subjectOrProgram: classroom.subject,
    sourceType: 'guru_mapel',
    teacherUid: teacher.uid,
    teacherName: teacher.displayName,
    status: 'submitted',
    submittedAt: nowIso,
    studentCount: progress.studentCount,
    gradedCount: progress.gradedCount,
    averageScore: progress.averageScore,
    note: note?.trim() || undefined,
  };

  return {
    updatedClassroom: {
      ...classroom,
      gradeSubmissions: {
        ...(classroom.gradeSubmissions || {}),
        [key]: record,
      },
      updatedAt: nowIso.slice(0, 10),
    },
    record,
  };
}

export function reopenClassroomGradesForRombel(
  classroom: Classroom,
  rombel: string,
  period: GradingPeriodKey
): Classroom {
  const cleanRombel = rombel.trim() || classroom.activeRombel;
  const key = buildSubmissionKey(period, cleanRombel);
  const existing = classroom.gradeSubmissions?.[key];
  if (!existing) return classroom;

  return {
    ...classroom,
    gradeSubmissions: {
      ...(classroom.gradeSubmissions || {}),
      [key]: {
        ...existing,
        status: 'draft',
      },
    },
    updatedAt: new Date().toISOString().slice(0, 10),
  };
}

export function finalizeEskulGradesForRombel(
  program: ExtracurricularProgram,
  rombel: string,
  period: GradingPeriodKey,
  coach: Pick<UserProfile, 'uid' | 'displayName'>,
  note?: string
): { updatedProgram: ExtracurricularProgram; record: GradeSubmissionRecord } {
  const cleanRombel = rombel.trim() || 'ALL';
  const key = buildSubmissionKey(period, cleanRombel);
  const progress = computeEskulRombelGradingProgress(program, cleanRombel);
  const nowIso = new Date().toISOString();

  const record: GradeSubmissionRecord = {
    id: `sub-eskul-${program.id}-${period}-${cleanRombel.replace(/\s+/g, '')}`,
    period,
    rombel: cleanRombel,
    subjectOrProgram: program.name,
    sourceType: 'guru_eskul',
    teacherUid: coach.uid,
    teacherName: coach.displayName,
    status: 'submitted',
    submittedAt: nowIso,
    studentCount: progress.studentCount,
    gradedCount: progress.gradedCount,
    note: note?.trim() || undefined,
  };

  return {
    updatedProgram: {
      ...program,
      gradeSubmissions: {
        ...(program.gradeSubmissions || {}),
        [key]: record,
      },
      updatedAt: nowIso.slice(0, 10),
    },
    record,
  };
}

export function reopenEskulGradesForRombel(
  program: ExtracurricularProgram,
  rombel: string,
  period: GradingPeriodKey
): ExtracurricularProgram {
  const cleanRombel = rombel.trim() || 'ALL';
  const key = buildSubmissionKey(period, cleanRombel);
  const existing = program.gradeSubmissions?.[key];
  if (!existing) return program;

  return {
    ...program,
    gradeSubmissions: {
      ...(program.gradeSubmissions || {}),
      [key]: {
        ...existing,
        status: 'draft',
      },
    },
    updatedAt: new Date().toISOString().slice(0, 10),
  };
}

export type SubmissionTrackerStatus = 'submitted' | 'draft' | 'not_started';

export interface SubmissionTrackerItem {
  id: string;
  sourceType: 'guru_mapel' | 'guru_eskul';
  label: string;
  teacherName: string;
  rombel: string;
  status: SubmissionTrackerStatus;
  submittedAt?: string;
  studentCount: number;
  gradedCount: number;
  averageScore?: number;
  reminderMessage: string;
}

export interface WaliKelasSubmissionTracker {
  rombel: string;
  period: GradingPeriodKey;
  periodLabel: string;
  items: SubmissionTrackerItem[];
  submittedCount: number;
  pendingCount: number;
  totalExpected: number;
  completionPercent: number;
}

export function buildSubmissionReminderText(params: {
  teacherName: string;
  subjectOrProgram: string;
  rombel: string;
  periodLabel: string;
  schoolName: string;
  sourceType: 'guru_mapel' | 'guru_eskul';
}): string {
  const roleLabel = params.sourceType === 'guru_eskul' ? 'Pembina Eskul' : 'Bapak/Ibu Guru Mapel';
  return `Yth. ${params.teacherName} (${roleLabel} ${params.subjectOrProgram}), mohon bantuan untuk melakukan Finalisasi / Kirim Nilai ${params.subjectOrProgram} Kelas ${params.rombel} untuk periode ${params.periodLabel} di KapurAero (${params.schoolName}) agar dapat segera kami tarik ke Leger Nilai & Rapor Wali Kelas. Terima kasih.`;
}

/**
 * Builds the Wali Kelas monitoring checklist of all Guru Mapel and Guru Eskul grade submissions
 * expected for the Wali Kelas's active rombel in the same school (NPSN Key).
 */
export function buildWaliKelasSubmissionTracker(
  waliClassroom: Classroom,
  schoolClassrooms: Classroom[],
  schoolExtracurriculars: ExtracurricularProgram[],
  period: GradingPeriodKey,
  targetRombel?: string
): WaliKelasSubmissionTracker {
  const rombel = (targetRombel && targetRombel !== 'ALL' ? targetRombel : waliClassroom.activeRombel).trim();
  const periodLabel = getGradingPeriodLabel(period);
  const waliStudentNisns = new Set(
    waliClassroom.students
      .filter((s) => (s.rombel || waliClassroom.activeRombel).trim() === rombel)
      .map((s) => s.nisn.trim())
      .filter(Boolean)
  );
  const waliHandledSubjects = new Set(
    (waliClassroom.subjects && waliClassroom.subjects.length > 0
      ? waliClassroom.subjects
      : [waliClassroom.subject]
    ).map((s) => s.trim().toLowerCase())
  );

  const items: SubmissionTrackerItem[] = [];

  // 1. Scan all specialist Guru Mapel classrooms in the same school (exclude Wali Kelas & Eskul shell classrooms)
  const sameSchoolMapel = schoolClassrooms.filter(
    (c) =>
      c.schoolId === waliClassroom.schoolId &&
      c.id !== waliClassroom.id &&
      c.teacherType !== 'guru_kelas' &&
      c.teacherType !== 'guru_eskul'
  );

  for (const cls of sameSchoolMapel) {
    // Skip if Wali Kelas already explicitly checked & handles this subject themselves
    if (
      waliClassroom.teacherType === 'guru_kelas' &&
      waliHandledSubjects.has(cls.subject.trim().toLowerCase())
    ) {
      continue;
    }

    const subRec = getClassroomSubmissionRecord(cls, period, rombel);
    const hasRombelStudents = cls.students.some(
      (s) =>
        (s.rombel || cls.activeRombel).trim() === rombel ||
        (s.nisn && waliStudentNisns.has(s.nisn.trim()))
    );
    const servesRombel =
      hasRombelStudents ||
      cls.rombelList.some((r) => r.trim() === rombel) ||
      Boolean(subRec);

    if (!servesRombel) continue;

    const progress = computeClassroomRombelGradingProgress(cls, rombel);
    const status: SubmissionTrackerStatus =
      subRec?.status === 'submitted'
        ? 'submitted'
        : progress.gradedCount > 0
          ? 'draft'
          : 'not_started';

    const teacherName = subRec?.teacherName || `Guru Mapel ${cls.subject}`;

    items.push({
      id: `trk-mapel-${cls.id}`,
      sourceType: 'guru_mapel',
      label: cls.subject,
      teacherName,
      rombel,
      status,
      submittedAt: subRec?.submittedAt,
      studentCount: subRec?.studentCount || progress.studentCount || waliStudentNisns.size,
      gradedCount: subRec?.gradedCount ?? progress.gradedCount,
      averageScore: subRec?.averageScore ?? progress.averageScore,
      reminderMessage: buildSubmissionReminderText({
        teacherName,
        subjectOrProgram: cls.subject,
        rombel,
        periodLabel,
        schoolName: waliClassroom.schoolName,
        sourceType: 'guru_mapel',
      }),
    });
  }

  // 2. Scan all same-school Extracurricular programs that have students from this rombel
  const sameSchoolEskul = schoolExtracurriculars.filter(
    (p) => p.schoolId === waliClassroom.schoolId
  );

  for (const prog of sameSchoolEskul) {
    const classMembers = prog.members.filter(
      (m) =>
        (m.rombel || '').trim() === rombel ||
        (m.studentNisn && waliStudentNisns.has(m.studentNisn.trim()))
    );
    const subRec = getEskulSubmissionRecord(prog, period, rombel);
    if (classMembers.length === 0 && !subRec) continue;

    const gradedCount = classMembers.filter((m) => m.grade && (m.note || '').trim().length > 0).length;
    const status: SubmissionTrackerStatus =
      subRec?.status === 'submitted'
        ? 'submitted'
        : gradedCount > 0
          ? 'draft'
          : 'not_started';

    const teacherName = subRec?.teacherName || prog.coachName || `Pembina ${prog.name}`;

    items.push({
      id: `trk-eskul-${prog.id}`,
      sourceType: 'guru_eskul',
      label: `Eskul ${prog.name}`,
      teacherName,
      rombel,
      status,
      submittedAt: subRec?.submittedAt,
      studentCount: classMembers.length || subRec?.studentCount || 0,
      gradedCount: subRec?.status === 'submitted' ? (subRec.gradedCount || classMembers.length) : gradedCount,
      reminderMessage: buildSubmissionReminderText({
        teacherName,
        subjectOrProgram: `Eskul ${prog.name}`,
        rombel,
        periodLabel,
        schoolName: waliClassroom.schoolName,
        sourceType: 'guru_eskul',
      }),
    });
  }

  // Sort: pending/not_started first so Wali Kelas immediately sees what's missing, then submitted
  const order: Record<SubmissionTrackerStatus, number> = {
    not_started: 0,
    draft: 1,
    submitted: 2,
  };
  items.sort((a, b) => order[a.status] - order[b.status] || a.label.localeCompare(b.label));

  const submittedCount = items.filter((i) => i.status === 'submitted').length;
  const totalExpected = items.length;
  const pendingCount = totalExpected - submittedCount;
  const completionPercent =
    totalExpected > 0 ? Math.round((submittedCount / totalExpected) * 100) : 100;

  return {
    rombel,
    period,
    periodLabel,
    items,
    submittedCount,
    pendingCount,
    totalExpected,
    completionPercent,
  };
}

export interface SchoolSubmissionSummary {
  period: GradingPeriodKey;
  periodLabel: string;
  submittedCount: number;
  pendingCount: number;
  totalTracked: number;
  completionPercent: number;
  pendingItems: Array<{
    id: string;
    sourceType: 'guru_mapel' | 'guru_eskul';
    label: string;
    rombel: string;
    teacherName: string;
    status: SubmissionTrackerStatus;
  }>;
}

/**
 * School-wide grade finalization summary for Kepala Sekolah monitoring.
 */
export function buildSchoolSubmissionSummary(
  schoolClassrooms: Classroom[],
  schoolExtracurriculars: ExtracurricularProgram[],
  period: GradingPeriodKey
): SchoolSubmissionSummary {
  const periodLabel = getGradingPeriodLabel(period);
  let submittedCount = 0;
  let totalTracked = 0;
  const pendingItems: SchoolSubmissionSummary['pendingItems'] = [];

  for (const cls of schoolClassrooms) {
    if (cls.teacherType === 'guru_kelas' || cls.teacherType === 'guru_eskul') continue;
    const rombels = cls.rombelList.length > 0 ? cls.rombelList : [cls.activeRombel];
    for (const rombel of rombels) {
      const hasStudents = cls.students.some((s) => (s.rombel || cls.activeRombel) === rombel);
      const subRec = getClassroomSubmissionRecord(cls, period, rombel);
      if (!hasStudents && !subRec) continue;
      totalTracked += 1;
      if (subRec?.status === 'submitted') {
        submittedCount += 1;
      } else {
        const progress = computeClassroomRombelGradingProgress(cls, rombel);
        pendingItems.push({
          id: `sch-mapel-${cls.id}-${rombel}`,
          sourceType: 'guru_mapel',
          label: cls.subject,
          rombel,
          teacherName: subRec?.teacherName || `Guru ${cls.subject}`,
          status: progress.gradedCount > 0 ? 'draft' : 'not_started',
        });
      }
    }
  }

  for (const prog of schoolExtracurriculars) {
    if (prog.members.length === 0) continue;
    totalTracked += 1;
    const anySubmitted = Object.values(prog.gradeSubmissions || {}).some(
      (r) => r.period === period && r.status === 'submitted'
    );
    if (anySubmitted) {
      submittedCount += 1;
    } else {
      pendingItems.push({
        id: `sch-eskul-${prog.id}`,
        sourceType: 'guru_eskul',
        label: `Eskul ${prog.name}`,
        rombel: Array.from(new Set(prog.members.map((m) => m.rombel))).join(', ') || 'Lintas Kelas',
        teacherName: prog.coachName,
        status: prog.members.some((m) => m.grade) ? 'draft' : 'not_started',
      });
    }
  }

  const pendingCount = totalTracked - submittedCount;
  const completionPercent =
    totalTracked > 0 ? Math.round((submittedCount / totalTracked) * 100) : 100;

  return {
    period,
    periodLabel,
    submittedCount,
    pendingCount,
    totalTracked,
    completionPercent,
    pendingItems,
  };
}
