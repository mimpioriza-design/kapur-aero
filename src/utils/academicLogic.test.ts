import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWordExportHtml,
  calculatePromesStats,
  calculateStudentAverage,
  calculateSupervisionReadiness,
  generateCbtCode,
  generateParallelRombels,
  generateReportDescription,
  gradeCbtSubmission,
} from './academicLogic';
import type { AdminDocument, Classroom, ExamPackage, QuestionItem, School, StudentRecord, TpItem } from '../types';

const sampleTps: TpItem[] = [
  { id: 'tp1', code: '7.1', title: 'Operasi bilangan bulat', jp: 12, summary: 'Menghitung operasi bilangan bulat.' },
  { id: 'tp2', code: '7.2', title: 'Pecahan dan desimal', jp: 10, summary: 'Mengubah pecahan ke desimal.' },
  { id: 'tp3', code: '7.3', title: 'Rasio dan proporsi', jp: 8, summary: 'Menyelesaikan perbandingan senilai.' },
];

test('calculateStudentAverage computes mean across TP scores and sumatif', () => {
  const student: StudentRecord = {
    id: 's1',
    name: 'Andi Pratama',
    nisn: '001',
    rombel: 'VII A',
    scores: { tp1: 80, tp2: 90, tp3: 70 },
    sumatif: 80,
    attendance: 'H',
  };
  assert.equal(calculateStudentAverage(student, sampleTps), 80);
});

test('generateReportDescription flags guidance when lowest TP is below KKTP', () => {
  const student: StudentRecord = {
    id: 's2',
    name: 'Bunga Lestari',
    nisn: '002',
    rombel: 'VII A',
    scores: { tp1: 92, tp2: 84, tp3: 68 },
    sumatif: 76,
    attendance: 'H',
  };
  const desc = generateReportDescription(student, sampleTps, 75);
  assert.match(desc, /Bunga Lestari/);
  assert.match(desc, /sangat baik/i);
  assert.match(desc, /perlu bimbingan/i);
  assert.match(desc, /rasio dan proporsi/i);
});

test('gradeCbtSubmission accurately scores PG and essay questions', () => {
  const questions: QuestionItem[] = [
    {
      id: 'q1',
      number: 1,
      tpCode: '7.1',
      type: 'pg',
      cognitiveLevel: 'C2',
      indicator: 'Menghitung operasi bilangan bulat',
      stem: 'Hasil dari -5 + 12 adalah...',
      options: ['A. 5', 'B. 7', 'C. -7', 'D. 17'],
      correctAnswer: 'B',
      explanation: '-5 + 12 = 7',
      points: 50,
    },
    {
      id: 'q2',
      number: 2,
      tpCode: '7.2',
      type: 'pg',
      cognitiveLevel: 'C3',
      indicator: 'Menghitung sisi miring',
      stem: 'Sisi miring segitiga 6 cm dan 8 cm adalah...',
      options: ['A. 9 cm', 'B. 10 cm', 'C. 12 cm', 'D. 14 cm'],
      correctAnswer: 'B',
      explanation: 'sqrt(36 + 64) = 10',
      points: 50,
    },
  ];

  const halfCorrect = gradeCbtSubmission(questions, { q1: 'B', q2: 'A' });
  assert.equal(halfCorrect.score, 50);
  assert.equal(halfCorrect.correctCount, 1);

  const fullCorrect = gradeCbtSubmission(questions, { q1: 'b', q2: 'B' });
  assert.equal(fullCorrect.score, 100);
  assert.equal(fullCorrect.correctCount, 2);
});

test('generateParallelRombels builds clean sequential rombel names', () => {
  assert.deepEqual(generateParallelRombels('VII', 'D'), ['VII A', 'VII B', 'VII C', 'VII D']);
  assert.deepEqual(generateParallelRombels('X', 'B'), ['X A', 'X B']);
});

test('calculatePromesStats aggregates JP and unique active weeks', () => {
  const stats = calculatePromesStats(sampleTps, {
    tp1: [1, 2, 3],
    tp2: [4, 5, 6],
    tp3: [],
  });
  assert.equal(stats.totalJp, 30);
  assert.equal(stats.allocatedWeeks, 6);
  assert.equal(stats.scheduledTpCount, 2);
});

test('calculateSupervisionReadiness evaluates completeness accurately', () => {
  const classroom: Classroom = {
    id: 'c1',
    ownerId: 'u1',
    schoolId: 'sch1',
    schoolName: 'SMP Nusantara',
    gradeLevel: 'VII',
    fase: 'Fase D',
    rombelList: ['VII A'],
    activeRombel: 'VII A',
    subject: 'Matematika',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    kktp: 75,
    cpText: 'Peserta didik memahami bilangan.',
    tpList: sampleTps,
    promesGrid: { tp1: [1, 2] },
    students: [
      { id: 's1', name: 'Andi', nisn: '1', rombel: 'VII A', scores: { tp1: 85 }, sumatif: 85, attendance: 'H' },
    ],
  };

  const docs: AdminDocument[] = [
    {
      id: 'd1',
      ownerId: 'u1',
      schoolId: 'sch1',
      classroomId: 'c1',
      docType: 'prota',
      title: 'Prota',
      tpCode: 'ALL',
      content: 'Program tahunan lengkap semester ganjil dan genap.',
      status: 'ready',
      updatedAt: '2026-10-01',
    },
  ];
  const exams: ExamPackage[] = [];

  const readiness = calculateSupervisionReadiness(classroom, docs, exams);
  assert.equal(readiness.totalCount, 7);
  assert.equal(readiness.completedCount, 4); // ATP (via tpList>=2), Prota, Promes, Nilai
});

test('generateCbtCode and buildWordExportHtml produce safe formatted output', () => {
  assert.equal(generateCbtCode('Matematika', 'VII', '428'), 'MAT-VII428');
  const school: School = {
    id: 'sch1',
    name: 'SMP Contoh Nusantara',
    npsn: '20219901',
    schoolCode: 'SMP-202601',
    regencyHeader: 'PEMERINTAH KABUPATEN NUSANTARA',
    address: 'Jl. Pendidikan No. 10',
    principalName: 'Drs. Hendra Wijaya',
    principalNip: '197001011998021001',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    status: 'active',
  };
  const classroom: Classroom = {
    id: 'c1',
    ownerId: 'u1',
    schoolId: 'sch1',
    schoolName: school.name,
    gradeLevel: 'VII',
    fase: 'Fase D',
    rombelList: ['VII A'],
    activeRombel: 'VII A',
    subject: 'Matematika',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    kktp: 75,
    cpText: 'CP',
    tpList: sampleTps,
    promesGrid: {},
    students: [],
  };

  const html = buildWordExportHtml(school, classroom, 'MODUL AJAR <VII A>', '<p>Konten</p>');
  assert.match(html, /SMP Contoh Nusantara/);
  assert.match(html, /MODUL AJAR &lt;VII A&gt;/);
  assert.match(html, /Drs\. Hendra Wijaya/);
});

import {
  buildParentWhatsAppMessage,
  buildStudentQrPayload,
  buildWhatsAppUrl,
  computeEducationQualityMetrics,
  normalizeWhatsAppPhone,
  parseStudentQrPayload,
} from './academicLogic';

test('QR payload builder and parser support structured KapurAero codes and raw NISN', () => {
  const payload = buildStudentQrPayload({ nisn: '0118923401', name: 'Andi Pratama', rombel: 'VII A' });
  assert.equal(payload, 'KAPURAERO|0118923401|Andi Pratama|VII A');
  assert.deepEqual(parseStudentQrPayload(payload), { nisn: '0118923401', name: 'Andi Pratama' });
  assert.deepEqual(parseStudentQrPayload('0118923402'), { nisn: '0118923402' });
  assert.equal(parseStudentQrPayload(''), null);
});

test('WhatsApp phone normalization, parent message composer, and safe wa.me URL builder work accurately', () => {
  assert.equal(normalizeWhatsAppPhone('0812-3456-7890'), '6281234567890');
  assert.equal(normalizeWhatsAppPhone('+62 812 9988 7766'), '6281299887766');

  const student: StudentRecord = {
    id: 's1',
    name: 'Andi Pratama',
    nisn: '0118923401',
    rombel: 'VII A',
    scores: { tp1: 90 },
    sumatif: 88,
    attendance: 'H',
    attendanceMethod: 'qr',
    checkInTime: '06:54',
    checkOutTime: '14:05',
    attitude: 'Sangat Baik',
    attitudeNote: 'Aktif berdiskusi',
    parentName: 'Bapak Agus',
    parentPhone: '081234560101',
  };

  const msg = buildParentWhatsAppMessage({
    schoolName: 'SMP Contoh Nusantara 1',
    teacherName: 'Rina Kartika, S.Pd.',
    subject: 'Matematika',
    student,
    averageScore: 89,
    kktp: 75,
    dateLabel: '15 Des 2026',
    includeAttendance: true,
    includeAttitude: true,
    includeGrades: true,
    includeDismissal: true,
  });

  assert.match(msg, /Bapak Agus/);
  assert.match(msg, /Scan QR Pukul 06:54 WIB/);
  assert.match(msg, /Sangat Baik/);
  assert.match(msg, /Rata-rata \*89\*/);
  assert.match(msg, /14:05 WIB/);

  const waUrl = buildWhatsAppUrl('081234560101', msg);
  assert.ok(waUrl.startsWith('https://wa.me/6281234560101?text='));
  assert.equal(buildWhatsAppUrl('123', msg), '');
});

test('computeEducationQualityMetrics aggregates school scores, attendance, and readiness', () => {
  const schools: School[] = [
    {
      id: 'sch1',
      name: 'SMP Contoh Nusantara 1',
      npsn: '20219901',
      schoolCode: 'SMP-202601',
      regencyHeader: 'DINAS',
      address: 'Jl. A',
      principalName: 'Hendra',
      principalNip: '123',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      status: 'active',
    },
  ];
  const classrooms: Classroom[] = [
    {
      id: 'c1',
      ownerId: 'g1',
      schoolId: 'sch1',
      schoolName: 'SMP Contoh Nusantara 1',
      gradeLevel: 'VII',
      fase: 'Fase D',
      rombelList: ['VII A'],
      activeRombel: 'VII A',
      subject: 'Matematika',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      kktp: 75,
      cpText: 'CP',
      tpList: sampleTps,
      promesGrid: { tp1: [1] },
      students: [
        { id: 's1', name: 'Andi', nisn: '1', rombel: 'VII A', scores: { tp1: 90, tp2: 90, tp3: 90 }, sumatif: 90, attendance: 'H' },
        { id: 's2', name: 'Bunga', nisn: '2', rombel: 'VII A', scores: { tp1: 60, tp2: 60, tp3: 60 }, sumatif: 60, attendance: 'S' },
      ],
    },
  ];
  const metrics = computeEducationQualityMetrics(
    schools,
    [{ role: 'guru', schoolId: 'sch1', status: 'active' }],
    classrooms,
    [],
    []
  );
  assert.equal(metrics.length, 1);
  assert.equal(metrics[0].avgScore, 75);
  assert.equal(metrics[0].attendanceRate, 50);
  assert.equal(metrics[0].kktpPassRate, 50);
  assert.equal(metrics[0].teacherCount, 1);
});

import { isSafeLogoDataUrl, resolveOrCreateSchoolByCode } from './academicLogic';

test('resolveOrCreateSchoolByCode groups users by NPSN and auto-provisions new school codes', () => {
  const existing: School[] = [
    {
      id: 'sch-smp-nusantara',
      name: 'SMP Contoh Nusantara 1',
      npsn: '20219901',
      schoolCode: 'SMP-202601',
      regencyHeader: 'DINAS',
      address: 'Jl. A',
      principalName: 'Hendra',
      principalNip: '123',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      status: 'active',
    },
  ];

  // Existing NPSN match
  const matched = resolveOrCreateSchoolByCode(existing, '20219901');
  assert.equal(matched.isNew, false);
  assert.equal(matched.school.id, 'sch-smp-nusantara');

  // New user-entered NPSN 20201699 -> auto-created deterministically
  const createdFirst = resolveOrCreateSchoolByCode(
    existing,
    '20201699',
    undefined,
    'SMA Harapan Bangsa'
  );
  assert.equal(createdFirst.isNew, true);
  assert.equal(createdFirst.school.id, 'sch-npsn-20201699');
  assert.equal(createdFirst.school.npsn, '20201699');
  assert.equal(createdFirst.school.name, 'SMA Harapan Bangsa');

  // Second user entering 20201699 joins the exact same school
  const joinedSecond = resolveOrCreateSchoolByCode([...existing, createdFirst.school], '20201699');
  assert.equal(joinedSecond.isNew, false);
  assert.equal(joinedSecond.school.id, createdFirst.school.id);
});

test('buildWordExportHtml includes school logo, Kop Surat, and official Kepala Sekolah + NIP signature block', () => {
  assert.equal(isSafeLogoDataUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeLogoDataUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeLogoDataUrl('javascript:alert(1)'), false);

  const school: School = {
    id: 'sch-logo',
    name: 'SMPN 1 Nusantara',
    npsn: '20201699',
    schoolCode: '20201699',
    regencyHeader: 'PEMERINTAH KABUPATEN NUSANTARA',
    address: 'Jl. Merdeka No. 1',
    principalName: 'Dr. Budi Santoso, M.Pd.',
    principalNip: '197001011998021001',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    status: 'active',
    logoUrl: 'data:image/png;base64,iVBORw0KGgo=',
  };
  const classroom: Classroom = {
    id: 'c1',
    ownerId: 'u1',
    schoolId: school.id,
    schoolName: school.name,
    gradeLevel: 'VII',
    fase: 'Fase D',
    rombelList: ['VII A'],
    activeRombel: 'VII A',
    subject: 'Matematika',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    kktp: 75,
    cpText: 'CP',
    tpList: sampleTps,
    promesGrid: {},
    students: [],
  };

  const html = buildWordExportHtml(school, classroom, 'SURAT TUGAS', '<p>Isi</p>');
  assert.match(html, /data:image\/png;base64,iVBORw0KGgo=/);
  assert.match(html, /Mengetahui,/);
  assert.match(html, /Kepala Sekolah/);
  assert.match(html, /Dr\. Budi Santoso, M\.Pd\./);
  assert.match(html, /NIP\. 197001011998021001/);

  // Fallback default crest SVG when no logoUrl
  const htmlDefault = buildWordExportHtml(
    { ...school, logoUrl: undefined },
    classroom,
    'SURAT TUGAS',
    '<p>Isi</p>'
  );
  assert.match(htmlDefault, /<svg/);
});

import {
  buildAttendanceLegerModel,
  buildAttendanceLegerWordHtml,
  buildClassGradeListWordHtml,
  buildStudentAllSubjectsReport,
  buildStudentReportCardWordHtml,
  computeClassGradeSummary,
  getGradePredicate,
  normalizeExcelDateString,
  parseStudentImportRows,
  sanitizeSpreadsheetCell,
} from './studentExcelAndLeger';
import {
  executeGeminiWithRetryAndFallback,
  formatFriendlyGeminiError,
  isRetryableGeminiError,
} from './geminiRetry';

test('parseStudentImportRows maps all 9 required Indonesian fields, normalizes Excel serial dates, and merges by NISN', () => {
  assert.equal(normalizeExcelDateString(41408), '2013-05-14');
  assert.equal(normalizeExcelDateString('21/09/2013'), '2013-09-21');
  assert.equal(sanitizeSpreadsheetCell('=CMD()'), "'=CMD()");

  const existing: StudentRecord[] = [
    {
      id: 'stu-existing',
      name: 'Andi Lama',
      nisn: '0118923401',
      rombel: 'VII A',
      scores: { tp1: 80 },
      sumatif: 80,
      attendance: 'H',
    },
  ];

  const rows = [
    {
      NISN: '0118923401',
      'No Induk': '2601',
      'Nama Siswa': 'Andi Pratama',
      'L/P': 'L',
      'Tempat Lahir': 'Bandung',
      'Tanggal Lahir': '12/04/2013',
      Alamat: 'Jl. Melati No. 12',
      'Nama Ayah': 'Agus Pratama',
      'Nama Ibu': 'Siti Aminah',
      'No WA': '081234560101',
      'Kelas/Rombel': 'VII A',
    },
    {
      NISN: '0118923502',
      'No Induk': '2607',
      'Nama Siswa': 'Nadia Putri',
      'L/P': 'P',
      'Tempat Lahir': 'Yogyakarta',
      'Tanggal Lahir': 41538, // 2013-09-21
      Alamat: 'Perum Taman Sari',
      'Nama Ayah': 'Budi Santoso',
      'Nama Ibu': 'Rina Wulandari',
      'No WA': '085612349876',
    },
    {
      NISN: '',
      'Nama Siswa': '',
    },
  ];

  const result = parseStudentImportRows(rows, existing, 'VII A', ['tp1', 'tp2']);
  assert.equal(result.updatedCount, 1);
  assert.equal(result.addedCount, 1);
  assert.equal(result.skippedCount, 1);
  assert.equal(result.mergedStudents.length, 2);

  const andi = result.mergedStudents.find((s) => s.nisn === '0118923401')!;
  assert.equal(andi.name, 'Andi Pratama');
  assert.equal(andi.birthPlace, 'Bandung');
  assert.equal(andi.birthDate, '2013-04-12');
  assert.equal(andi.address, 'Jl. Melati No. 12');
  assert.equal(andi.fatherName, 'Agus Pratama');
  assert.equal(andi.motherName, 'Siti Aminah');
  assert.equal(andi.parentPhone, '6281234560101');

  const nadia = result.mergedStudents.find((s) => s.nisn === '0118923502')!;
  assert.equal(nadia.gender, 'P');
  assert.equal(nadia.birthDate, '2013-09-21');
  assert.equal(nadia.rombel, 'VII A');
});

test('buildAttendanceLegerModel supports Guru Mapel and Wali Kelas across Bulanan, Tengah Semester, 1 Semester, and 1 Tahun', () => {
  const students: StudentRecord[] = [
    { id: 's1', name: 'Andi', nisn: '101', indukNumber: '2601', gender: 'L', rombel: 'VII A', scores: {}, sumatif: 0, attendance: 'H' },
    { id: 's2', name: 'Bunga', nisn: '102', indukNumber: '2602', gender: 'P', rombel: 'VII A', scores: {}, sumatif: 0, attendance: 'S' },
  ];
  const log = {
    '2026-07-14': { s1: 'H' as const, s2: 'S' as const },
    '2026-08-04': { s1: 'H' as const, s2: 'H' as const },
    '2026-10-06': { s1: 'H' as const, s2: 'I' as const },
    '2027-02-02': { s1: 'H' as const, s2: 'A' as const },
  };

  const monthlyWali = buildAttendanceLegerModel({
    students,
    attendanceLog: log,
    mode: 'wali_kelas',
    period: 'bulanan',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    selectedMonthKey: '2026-07',
  });
  assert.equal(monthlyWali.months.length, 1);
  assert.equal(monthlyWali.rows[0].dailyCells[14], '•');
  assert.equal(monthlyWali.rows[1].dailyCells[14], 'S');

  const midSem = buildAttendanceLegerModel({
    students,
    attendanceLog: log,
    mode: 'guru_mapel',
    period: 'tengah_semester',
    academicYear: '2026/2027',
    semester: 'Ganjil',
  });
  assert.equal(midSem.months.length, 3); // Jul, Agt, Sep

  const fullSem = buildAttendanceLegerModel({
    students,
    attendanceLog: log,
    mode: 'guru_mapel',
    period: 'satu_semester',
    academicYear: '2026/2027',
    semester: 'Ganjil',
  });
  assert.equal(fullSem.months.length, 6);
  assert.equal(fullSem.rows[0].totals.H, 3);
  assert.equal(fullSem.rows[1].totals.S, 1);
  assert.equal(fullSem.rows[1].totals.I, 1);

  const fullYear = buildAttendanceLegerModel({
    students,
    attendanceLog: log,
    mode: 'wali_kelas',
    period: 'satu_tahun',
    academicYear: '2026/2027',
    semester: 'Ganjil',
  });
  assert.equal(fullYear.months.length, 12);
  assert.equal(fullYear.rows[1].totals.A, 1);
});

test('buildAttendanceLegerWordHtml and buildClassGradeListWordHtml include official Kop Surat, signatures, and summary metrics', () => {
  const school: School = {
    id: 'sch1',
    name: 'SMP Contoh Nusantara 1',
    npsn: '20219901',
    schoolCode: 'SMP-202601',
    regencyHeader: 'PEMERINTAH KABUPATEN NUSANTARA',
    address: 'Jl. Pendidikan No. 14',
    principalName: 'Drs. Hendra Wijaya, M.Pd.',
    principalNip: '19700412 199512 1 002',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    status: 'active',
  };
  const students: StudentRecord[] = [
    { id: 's1', name: 'Andi Pratama', nisn: '0118923401', gender: 'L', rombel: 'VII A', scores: { tp1: 92, tp2: 90, tp3: 88 }, sumatif: 90, attendance: 'H' },
    { id: 's2', name: 'Bunga Lestari', nisn: '0118923402', gender: 'P', rombel: 'VII A', scores: { tp1: 70, tp2: 72, tp3: 68 }, sumatif: 70, attendance: 'S' },
  ];
  const classroom: Classroom = {
    id: 'c1',
    ownerId: 'g1',
    schoolId: 'sch1',
    schoolName: school.name,
    gradeLevel: 'VII',
    fase: 'Fase D',
    rombelList: ['VII A'],
    activeRombel: 'VII A',
    subject: 'Matematika',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    kktp: 75,
    cpText: 'CP',
    tpList: sampleTps,
    promesGrid: {},
    students,
  };

  assert.equal(getGradePredicate(92, 75).code, 'A');
  assert.equal(getGradePredicate(70, 75).code, 'D');
  const gradeStats = computeClassGradeSummary(students, sampleTps, 75);
  assert.equal(gradeStats.highestScore, 90);
  assert.equal(gradeStats.lowestScore, 70);
  assert.equal(gradeStats.passedCount, 1);
  assert.equal(gradeStats.passRate, 50);

  const legerModel = buildAttendanceLegerModel({
    students,
    attendanceLog: { '2026-07-14': { s1: 'H', s2: 'S' } },
    mode: 'guru_mapel',
    period: 'satu_semester',
    academicYear: '2026/2027',
    semester: 'Ganjil',
  });
  const legerHtml = buildAttendanceLegerWordHtml(
    school,
    classroom,
    { name: 'Rina Kartika, S.Pd.', nip: '19880521 201402 2 003' },
    legerModel
  );
  assert.match(legerHtml, /size: A4 landscape/);
  assert.match(legerHtml, /MINGGU KE/);
  assert.match(legerHtml, /Drs\. Hendra Wijaya, M\.Pd\./);

  const gradeHtml = buildClassGradeListWordHtml(
    school,
    classroom,
    { name: 'Rina Kartika, S.Pd.', nip: '19880521 201402 2 003' },
    students,
    'VII A'
  );
  assert.match(gradeHtml, /DAFTAR NILAI SISWA PER KELAS/);
  assert.match(gradeHtml, /Andi Pratama/);
  assert.match(gradeHtml, /Tuntas/);
  assert.match(gradeHtml, /Belum Tuntas/);
  assert.match(gradeHtml, /NIP\. 19700412 199512 1 002/);
});

test('executeGeminiWithRetryAndFallback recovers from 503 high demand by falling back to gemini-3.5-flash-lite', async () => {
  const highDemandErr = Object.assign(
    new Error('503 gemini-4-hydrogen is currently experiencing high demand, spikes in demand are usually temporary.'),
    { status: 503 }
  );
  assert.equal(isRetryableGeminiError(highDemandErr), true);

  const friendly = formatFriendlyGeminiError(highDemandErr);
  assert.equal(friendly.status, 503);
  assert.match(friendly.message, /lonjakan permintaan/i);

  const modelsCalled: string[] = [];
  const res = await executeGeminiWithRetryAndFallback(
    async (model) => {
      modelsCalled.push(model);
      if (model === 'gemini-4-hydrogen') {
        throw highDemandErr;
      }
      return { output_text: 'Dokumen ATP siap cetak' };
    },
    { retryDelaysMs: [0], sleep: async () => {} }
  );

  assert.equal(res.modelUsed, 'gemini-3.5-flash-lite');
  assert.equal(res.usedFallback, true);
  assert.equal(res.result.output_text, 'Dokumen ATP siap cetak');
  assert.deepEqual(modelsCalled, ['gemini-4-hydrogen', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite']);

  // Non-retryable 400 error should abort immediately without extra retries
  let badAttempts = 0;
  await assert.rejects(
    executeGeminiWithRetryAndFallback(
      async () => {
        badAttempts += 1;
        throw Object.assign(new Error('400 Invalid argument'), { status: 400 });
      },
      { retryDelaysMs: [0], sleep: async () => {} }
    )
  );
  assert.equal(badAttempts, 1);
});

test('buildStudentAllSubjectsReport merges multi-classroom subjects and extraSubjectScores for Wali Kelas print', () => {
  const school: School = {
    id: 'sch-1',
    name: 'SMP Contoh Nusantara 1',
    npsn: '20219901',
    schoolCode: 'SMP-202601',
    regencyHeader: 'DINAS PENDIDIKAN',
    address: 'Jl. Pendidikan No. 14',
    principalName: 'Drs. Hendra Wijaya, M.Pd.',
    principalNip: '19700412 199512 1 002',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    status: 'active',
  };

  const student: StudentRecord = {
    id: 'stu-1',
    name: 'Andi Pratama',
    nisn: '0118923401',
    indukNumber: '2601',
    gender: 'L',
    birthPlace: 'Bandung',
    birthDate: '2013-04-12',
    rombel: 'VII A',
    scores: { tp1: 88, tp2: 88, tp3: 88 },
    sumatif: 88,
    attendance: 'H',
    attitude: 'Sangat Baik',
    parentName: 'Bapak Agus Pratama',
    extraSubjectScores: {
      Matematika: { score: 60, kktp: 75 }, // duplicate should be ignored in favor of live classroom
      'Bahasa Indonesia': { score: 90, kktp: 75 },
      Informatika: { score: 94, kktp: 75 },
    },
  };

  const mathClassroom: Classroom = {
    id: 'cls-mtk',
    ownerId: 'g1',
    schoolId: school.id,
    schoolName: school.name,
    gradeLevel: 'VII',
    fase: 'Fase D',
    rombelList: ['VII A'],
    activeRombel: 'VII A',
    subject: 'Matematika',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    kktp: 75,
    cpText: 'CP',
    tpList: sampleTps,
    promesGrid: {},
    students: [student],
    attendanceLog: {
      '2026-07-14': { 'stu-1': 'H' },
      '2026-07-21': { 'stu-1': 'H' },
      '2026-07-28': { 'stu-1': 'S' },
    },
  };

  const ipaClassroom: Classroom = {
    ...mathClassroom,
    id: 'cls-ipa',
    subject: 'IPA',
    students: [
      {
        ...student,
        id: 'stu-ipa-1',
        scores: { tp1: 80, tp2: 80, tp3: 80 },
        sumatif: 80,
      },
    ],
  };

  const report = buildStudentAllSubjectsReport(student, mathClassroom, [mathClassroom, ipaClassroom]);
  assert.equal(report.subjects.length, 4);
  assert.deepEqual(
    report.subjects.map((s) => s.subject),
    ['Matematika', 'IPA', 'Bahasa Indonesia', 'Informatika']
  );
  assert.equal(report.subjects[0].score, 88); // live classroom wins over extra duplicate
  assert.equal(report.subjects[1].score, 80); // pulled from ipaClassroom by NISN
  assert.equal(report.totalScore, 88 + 80 + 90 + 94);
  assert.equal(report.averageScore, 88);
  assert.equal(report.passedCount, 4);
  assert.deepEqual(report.attendanceSummary, { H: 2, S: 1, I: 0, A: 0 });

  const wordHtml = buildStudentReportCardWordHtml(
    school,
    mathClassroom,
    { name: 'Rina Kartika, S.Pd.', nip: '19880521 201402 2 003' },
    [report],
    'VII A'
  );
  assert.match(wordHtml, /LAPORAN DAFTAR NILAI SISWA \(SEMUA MATA PELAJARAN\)/);
  assert.match(wordHtml, /Andi Pratama/);
  assert.match(wordHtml, /Bahasa Indonesia/);
  assert.match(wordHtml, /Informatika/);
  assert.match(wordHtml, /Orang Tua \/ Wali/);
  assert.match(wordHtml, /Wali Kelas VII A/);
  assert.match(wordHtml, /Drs\. Hendra Wijaya, M\.Pd\./);
});

import {
  applyGradeAndTeacherMode,
  getHomeroomSubjectsByFase,
  getOfficialCpPreset,
  resolveFaseFromGradeLevel,
  switchClassroomSubjectWorkspace,
} from './kurikulum2026';
import { buildExtracurricularWordHtml } from './studentExcelAndLeger';
import { SEED_EXTRACURRICULARS } from '../data/seedData';

test('Permendikdasmen 13/2025 Fase A-F resolver & SD homeroom subject lists match official rules', () => {
  assert.equal(resolveFaseFromGradeLevel('I'), 'Fase A');
  assert.equal(resolveFaseFromGradeLevel('II'), 'Fase A');
  assert.equal(resolveFaseFromGradeLevel('IV'), 'Fase B');
  assert.equal(resolveFaseFromGradeLevel('VI'), 'Fase C');
  assert.equal(resolveFaseFromGradeLevel('VIII'), 'Fase D');
  assert.equal(resolveFaseFromGradeLevel('X'), 'Fase E');
  assert.equal(resolveFaseFromGradeLevel('XII'), 'Fase F');

  // Fase A (Kelas 1-2 SD): NO IPAS
  const faseASubjects = getHomeroomSubjectsByFase('Fase A');
  assert.ok(faseASubjects.includes('Matematika'));
  assert.ok(faseASubjects.includes('Pendidikan Pancasila'));
  assert.ok(!faseASubjects.includes('IPAS'));

  // Fase B (Kelas 3-4 SD): includes IPAS & Bahasa Inggris
  const faseBSubjects = getHomeroomSubjectsByFase('Fase B');
  assert.ok(faseBSubjects.includes('IPAS'));
  assert.ok(faseBSubjects.includes('Bahasa Inggris'));

  // Fase C (Kelas 5-6 SD): adds Koding & KA
  const faseCSubjects = getHomeroomSubjectsByFase('Fase C');
  assert.ok(faseCSubjects.includes('IPAS'));
  assert.ok(faseCSubjects.some((s) => /Koding/i.test(s)));

  const cpIpasB = getOfficialCpPreset('IPAS', 'Fase B', 'IV');
  assert.match(cpIpasB.cpText, /BSKAP 046\/H\/KR\/2025/);
  assert.ok(cpIpasB.tpList.length >= 2);
});

test('Guru Kelas SD Multi-Mapel switcher preserves per-subject CP/TP/scores while sharing student roster & attendance', () => {
  const baseClass: Classroom = {
    id: 'cls-sd-test',
    ownerId: 'u-sd',
    schoolId: 'sch-sd',
    schoolName: 'SDN Mentari 04',
    gradeLevel: 'IV',
    fase: 'Fase B',
    rombelList: ['IV A'],
    activeRombel: 'IV A',
    subject: 'Matematika',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    kktp: 75,
    cpText: 'CP Matematika',
    tpList: [
      { id: 'tp-m1', code: '4.1', title: 'Pecahan', jp: 8, summary: 'Pecahan senilai' },
    ],
    promesGrid: { 'tp-m1': [1, 2] },
    students: [
      {
        id: 'stu-sd-1',
        name: 'Bima',
        nisn: '0151112223',
        rombel: 'IV A',
        scores: { 'tp-m1': 90 },
        sumatif: 92,
        attendance: 'H',
      },
    ],
    attendanceLog: { '2026-08-01': { 'stu-sd-1': 'H' } },
  };

  const sdClass = applyGradeAndTeacherMode(baseClass, 'IV', 'guru_kelas');
  assert.equal(sdClass.teacherType, 'guru_kelas');
  assert.ok(sdClass.subjects && sdClass.subjects.includes('IPAS'));

  const onIpas = switchClassroomSubjectWorkspace(sdClass, 'IPAS');
  assert.equal(onIpas.subject, 'IPAS');
  assert.equal(onIpas.students.length, 1);
  assert.deepEqual(onIpas.attendanceLog, baseClass.attendanceLog);
  assert.match(onIpas.cpText, /IPAS|makhluk hidup|energi/i);

  const ipasTpId = onIpas.tpList[0].id;
  const withIpasScore: Classroom = {
    ...onIpas,
    students: onIpas.students.map((s) => ({
      ...s,
      scores: { [ipasTpId]: 84 },
      sumatif: 86,
    })),
  };

  const backToMath = switchClassroomSubjectWorkspace(withIpasScore, 'Matematika');
  assert.equal(backToMath.subject, 'Matematika');
  assert.equal(backToMath.students[0].sumatif, 92);
  assert.ok(backToMath.subjectWorkspaces?.IPAS);
  assert.equal(backToMath.subjectWorkspaces?.IPAS.studentScores['stu-sd-1']?.sumatif, 86);
});

test('School supports >5 Extracurriculars and auto-merges student Eskul + SD Multi-Mapel into Wali Kelas Report Card', () => {
  assert.ok(
    SEED_EXTRACURRICULARS.length > 5,
    `Expected > 5 seeded extracurriculars, got ${SEED_EXTRACURRICULARS.length}`
  );

  const school: School = {
    id: 'sch-npsn-20219901',
    name: 'SMP Contoh Nusantara 1',
    npsn: '20219901',
    schoolCode: 'SMP-202601',
    educationLevel: 'SMP',
    regencyHeader: 'DINAS PENDIDIKAN',
    address: 'Jl. Pendidikan No. 14',
    principalName: 'Drs. Hendra Wijaya, M.Pd.',
    principalNip: '19700412 199512 1 002',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    status: 'active',
  };

  const andi: StudentRecord = {
    id: 'stu-01',
    name: 'Andi Pratama',
    nisn: '0118923401',
    rombel: 'VII A',
    scores: { tp1: 90, tp2: 88, tp3: 86 },
    sumatif: 90,
    attendance: 'H',
  };

  const classroom: Classroom = {
    id: 'cls-1',
    ownerId: 'u1',
    schoolId: school.id,
    schoolName: school.name,
    gradeLevel: 'VII',
    fase: 'Fase D',
    rombelList: ['VII A'],
    activeRombel: 'VII A',
    subject: 'Matematika',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    kktp: 75,
    cpText: 'CP',
    tpList: sampleTps,
    promesGrid: {},
    students: [andi],
  };

  const report = buildStudentAllSubjectsReport(
    andi,
    classroom,
    [classroom],
    SEED_EXTRACURRICULARS
  );
  assert.ok(report.extracurriculars.length >= 2);
  assert.ok(report.extracurriculars.some((e) => e.name === 'Pramuka'));

  const raporWord = buildStudentReportCardWordHtml(
    school,
    classroom,
    { name: 'Rina Kartika, S.Pd.', nip: '19880521 201402 2 003' },
    [report],
    'VII A'
  );
  assert.match(raporWord, /KEGIATAN EKSTRAKURIKULER/);
  assert.match(raporWord, /Pramuka/);

  const eskulWord = buildExtracurricularWordHtml(school, SEED_EXTRACURRICULARS[0]);
  assert.match(eskulWord, /DAFTAR HADIR, PROGRAM &amp; NILAI EKSTRAKURIKULER/);
  assert.match(eskulWord, /Pramuka/);
  assert.match(eskulWord, /Drs\. Hendra Wijaya, M\.Pd\./);
});

import {
  inferJabatanFromProfile,
  JABATAN_KEY_OPTIONS,
  resolveJabatanMapping,
} from './kurikulum2026';
import {
  buildWaliKelasLegerModel,
  buildWaliKelasLegerWordHtml,
  parseEskulGradeImportRows,
  parseSubjectGradeImportRows,
  pullExternalGradesIntoClassroom,
} from './studentExcelAndLeger';

test('Standardized 5-item Jabatan Key-Indicator list maps cleanly to role and teacherType', () => {
  assert.deepEqual(
    JABATAN_KEY_OPTIONS.map((o) => o.jabatan),
    ['Kepala Sekolah', 'Wali Kelas', 'Guru Mapel', 'Guru Eskul', 'Siswa']
  );

  assert.equal(resolveJabatanMapping('Kepala Sekolah').role, 'kepala_sekolah');
  assert.equal(resolveJabatanMapping('Kepala Sekolah').teacherType, undefined);
  assert.deepEqual(resolveJabatanMapping('Wali Kelas'), { role: 'guru', teacherType: 'guru_kelas' });
  assert.deepEqual(resolveJabatanMapping('Guru Mapel'), { role: 'guru', teacherType: 'guru_mapel' });
  assert.deepEqual(resolveJabatanMapping('Guru Eskul'), { role: 'guru', teacherType: 'guru_eskul' });
  assert.equal(resolveJabatanMapping('Siswa').role, 'siswa');
  assert.equal(resolveJabatanMapping('Siswa').teacherType, undefined);

  assert.equal(inferJabatanFromProfile('guru', 'guru_kelas'), 'Wali Kelas');
  assert.equal(inferJabatanFromProfile('guru', 'guru_eskul'), 'Guru Eskul');
  assert.equal(inferJabatanFromProfile('guru', 'guru_mapel'), 'Guru Mapel');
  assert.equal(inferJabatanFromProfile('kepala_sekolah'), 'Kepala Sekolah');
  assert.equal(inferJabatanFromProfile('siswa'), 'Siswa');
});

test('parseSubjectGradeImportRows parses Image 1 grouped TP header format accurately', () => {
  const sheetRows: unknown[][] = [
    ['FORMAT IMPORT NILAI RAPOR SENI BUDAYA, KELAS 6 B'],
    [],
    ['NO', 'NISN', 'NAMA SISWA', 'NILAI RAPOR', 'TINGKAT KETERCAPAIAN TP', '', '', 'VALIDASI'],
    ['', '', '', '', 'TP.611', 'TP.612', 'TP.613', 'NILAI'],
    [1, '3130641382', 'JIHART FIRDAUS SYAFI ARHAB', 88, 86, 90, 88, 'VALID'],
    [2, '3148123050', 'KAFFA ZAIDAN SHABIR', '', 80, 84, 82, 'VALID'],
  ];

  const tps: TpItem[] = [
    { id: 'tp-611', code: '611', title: 'TP 611', jp: 4, summary: '' },
    { id: 'tp-612', code: '612', title: 'TP 612', jp: 4, summary: '' },
    { id: 'tp-613', code: '613', title: 'TP 613', jp: 4, summary: '' },
  ];

  const parsed = parseSubjectGradeImportRows(sheetRows, tps);
  assert.equal(parsed.detectedSubject, 'SENI BUDAYA');
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].nisn, '3130641382');
  assert.equal(parsed.rows[0].nilaiRapor, 88);
  assert.equal(parsed.rows[0].tpScores['tp-611'], 86);
  assert.equal(parsed.rows[1].nilaiRapor, 82); // auto-averaged from TP.611..613 when NILAI RAPOR blank
});

test('parseEskulGradeImportRows parses Image 2 Ekstrakurikuler format accurately', () => {
  const sheetRows: unknown[][] = [
    ['FORMAT IMPORT NILAI EKSTRA KURIKULER KELAS 3 C'],
    [],
    ['NO', 'NAMA SISWA', 'NISN', 'NIS', 'NAMA EKSKUL', 'NILAI', 'DESKRIPSI'],
    [1, 'ARSILA ROMEESA FARZANA', '3177241118', '262703121', 'Pramuka', 'A', 'Sangat aktif mengikuti latihan regu.'],
    [2, 'BIMA SAPUTRA', '3177241119', '262703122', 'Futsal', 'Baik', 'Sportif dan disiplin berlatih.'],
  ];

  const parsed = parseEskulGradeImportRows(sheetRows);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, 'ARSILA ROMEESA FARZANA');
  assert.equal(parsed[0].nisn, '3177241118');
  assert.equal(parsed[0].nis, '262703121');
  assert.equal(parsed[0].eskulName, 'Pramuka');
  assert.equal(parsed[0].grade, 'Sangat Baik');
  assert.equal(parsed[1].grade, 'Baik');
});

test('pullExternalGradesIntoClassroom and buildWaliKelasLegerModel sync Guru Mapel & Eskul into ranked Leger', () => {
  const school: School = {
    id: 'sch-npsn-20219901',
    name: 'SMP Contoh Nusantara 1',
    npsn: '20219901',
    schoolCode: 'SMP-202601',
    educationLevel: 'SMP',
    regencyHeader: 'DINAS PENDIDIKAN',
    address: 'Jl. Pendidikan No. 14',
    principalName: 'Drs. Hendra Wijaya, M.Pd.',
    principalNip: '19700412 199512 1 002',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    status: 'active',
  };

  const waliCls: Classroom = {
    id: 'cls-wali',
    ownerId: 'wali-1',
    schoolId: school.id,
    schoolName: school.name,
    gradeLevel: 'VII',
    fase: 'Fase D',
    rombelList: ['VII A'],
    activeRombel: 'VII A',
    subject: 'Matematika',
    teacherType: 'guru_kelas',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    kktp: 75,
    cpText: 'CP',
    tpList: sampleTps,
    promesGrid: {},
    students: [
      { id: 's1', name: 'Andi Pratama', nisn: '0118923401', rombel: 'VII A', scores: { tp1: 80, tp2: 80, tp3: 80 }, sumatif: 80, attendance: 'H' },
      { id: 's2', name: 'Candra Wibowo', nisn: '0118923403', rombel: 'VII A', scores: { tp1: 94, tp2: 94, tp3: 94 }, sumatif: 94, attendance: 'H' },
    ],
  };

  const seniBudayaCls: Classroom = {
    ...waliCls,
    id: 'cls-sb',
    ownerId: 'mapel-sb',
    subject: 'Seni Budaya',
    teacherType: 'guru_mapel',
    students: [
      { id: 'sb1', name: 'Andi Pratama', nisn: '0118923401', rombel: 'VII A', scores: { tp1: 90, tp2: 90, tp3: 90 }, sumatif: 90, attendance: 'H' },
      { id: 'sb2', name: 'Candra Wibowo', nisn: '0118923403', rombel: 'VII A', scores: { tp1: 96, tp2: 96, tp3: 96 }, sumatif: 96, attendance: 'H' },
    ],
  };

  const pulled = pullExternalGradesIntoClassroom(
    waliCls,
    [waliCls, seniBudayaCls],
    SEED_EXTRACURRICULARS
  );
  assert.equal(pulled.pulledSubjectsCount, 1);
  assert.deepEqual(pulled.pulledSubjectsList, ['Seni Budaya']);
  assert.ok(pulled.pulledEskulCount >= 2);
  assert.equal(pulled.updatedClassroom.students[0].extraSubjectScores?.['Seni Budaya']?.score, 90);

  const leger = buildWaliKelasLegerModel(
    pulled.updatedClassroom,
    [pulled.updatedClassroom, seniBudayaCls],
    SEED_EXTRACURRICULARS,
    pulled.updatedClassroom.students
  );
  assert.deepEqual(leger.subjectColumns, ['Matematika', 'Seni Budaya']);
  assert.equal(leger.rows[0].student.name, 'Andi Pratama');
  assert.equal(leger.rows[0].averageScore, 85);
  assert.equal(leger.rows[0].rank, 2);
  assert.equal(leger.rows[1].student.name, 'Candra Wibowo');
  assert.equal(leger.rows[1].averageScore, 95);
  assert.equal(leger.rows[1].rank, 1);
  assert.ok(leger.rows[0].extracurriculars.some((e) => e.name === 'Pramuka'));

  const legerHtml = buildWaliKelasLegerWordHtml(
    school,
    pulled.updatedClassroom,
    { name: 'Siti Wali, S.Pd.', nip: '19890101 201502 2 001' },
    leger,
    'VII A'
  );
  assert.match(legerHtml, /LEGER NILAI WALI KELAS/);
  assert.match(legerHtml, /Seni Budaya/);
  assert.match(legerHtml, /Pramuka/);
  assert.match(legerHtml, /Drs\. Hendra Wijaya, M\.Pd\./);
});

import {
  buildSchoolMasterStudentRoster,
  propagateWaliKelasBiodataToSchool,
  syncStudentsFromSchoolMaster,
} from './studentExcelAndLeger';
import type { ExtracurricularProgram } from '../types';

test('Master Data Siswa Wali Kelas auto-syncs to Guru Mapel and propagates edits to Guru Mapel & Guru Eskul without overwriting grades', () => {
  const waliCls: Classroom = {
    id: 'cls-wali-master',
    ownerId: 'u-wali',
    schoolId: 'sch-master',
    schoolName: 'SDN Master 1',
    gradeLevel: 'VI',
    fase: 'Fase C',
    rombelList: ['VI A', 'VI B'],
    activeRombel: 'VI A',
    subject: 'Matematika',
    teacherType: 'guru_kelas',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    kktp: 75,
    cpText: 'CP',
    tpList: sampleTps,
    promesGrid: {},
    students: [
      {
        id: 'w-s1',
        name: 'Alya Putri Maharani',
        nisn: '3130001111',
        indukNumber: '2601',
        gender: 'P',
        birthPlace: 'Bandung',
        birthDate: '2014-05-10',
        address: 'Jl. Melati 1',
        fatherName: 'Budi',
        motherName: 'Sari',
        parentPhone: '628111111111',
        rombel: 'VI A',
        scores: { tp1: 92 },
        sumatif: 92,
        attendance: 'H',
      },
      {
        id: 'w-s2',
        name: 'Dimas Prakoso',
        nisn: '3130002222',
        indukNumber: '2602',
        gender: 'L',
        rombel: 'VI B',
        scores: { tp1: 80 },
        sumatif: 80,
        attendance: 'H',
      },
    ],
  };

  // Guru Mapel classroom has outdated biodata for Alya (with existing PJOK score 89) and is missing Dimas
  const mapelCls: Classroom = {
    ...waliCls,
    id: 'cls-mapel-pjok',
    ownerId: 'u-pjok',
    subject: 'PJOK',
    teacherType: 'guru_mapel',
    rombelList: ['VI A'],
    activeRombel: 'VI A',
    students: [
      {
        id: 'm-s1',
        name: 'Alya Lama',
        nisn: '3130001111',
        rombel: 'VI A',
        scores: { tp1: 89, tp2: 89, tp3: 89 },
        sumatif: 89,
        attendance: 'H',
      },
    ],
  };

  // 1. Master roster strictly prioritizes Wali Kelas biodata
  const master = buildSchoolMasterStudentRoster([mapelCls, waliCls]);
  assert.equal(master.students.length, 2);
  assert.deepEqual(master.rombelList, ['VI A', 'VI B']);
  const alyaMaster = master.students.find((s) => s.nisn === '3130001111')!;
  assert.equal(alyaMaster.name, 'Alya Putri Maharani');
  assert.equal(alyaMaster.sourceIsWaliKelas, true);

  // 2. Sync ALL rombels into Guru Mapel: pulls Dimas (VI B) & updates Alya biodata while preserving PJOK score 89
  const synced = syncStudentsFromSchoolMaster(mapelCls, [waliCls, mapelCls], ['ALL']);
  assert.equal(synced.addedCount, 1);
  assert.equal(synced.updatedCount, 1);
  assert.equal(synced.updatedClassroom.students.length, 2);
  const alyaInMapel = synced.updatedClassroom.students.find((s) => s.nisn === '3130001111')!;
  assert.equal(alyaInMapel.name, 'Alya Putri Maharani');
  assert.equal(alyaInMapel.parentPhone, '628111111111');
  assert.equal(alyaInMapel.sumatif, 89); // PJOK grade preserved!

  // 3. Wali Kelas edits Alya's name + adds a brand-new student in VI A -> auto-propagates to Mapel & Eskul
  const updatedWali: Classroom = {
    ...waliCls,
    students: [
      { ...waliCls.students[0], name: 'Alya P. Maharani (Revisi)', parentPhone: '628999999999' },
      waliCls.students[1],
      {
        id: 'w-s3',
        name: 'Rafi Akbar',
        nisn: '3130003333',
        indukNumber: '2603',
        gender: 'L',
        rombel: 'VI A',
        scores: {},
        sumatif: 0,
        attendance: 'BELUM',
      },
    ],
  };

  const eskulList: ExtracurricularProgram[] = [
    {
      id: 'eskul-pramuka-test',
      schoolId: 'sch-master',
      name: 'Pramuka',
      category: 'Olahraga',
      coachUid: 'u-eskul',
      coachName: 'Pembina',
      schedule: 'Jumat',
      location: 'Lapangan',
      description: 'Pramuka',
      members: [
        {
          id: 'em-1',
          studentNisn: '3130001111',
          studentNis: '2601',
          studentName: 'Alya Lama',
          rombel: 'VI A',
          grade: 'Sangat Baik',
          attendanceCount: 12,
          note: 'Aktif sekali',
          updatedAt: '2026-10-01',
        },
      ],
      updatedAt: '2026-10-01',
    },
  ];

  const propagated = propagateWaliKelasBiodataToSchool(
    updatedWali,
    [updatedWali, synced.updatedClassroom],
    eskulList
  );

  const propagatedMapel = propagated.classrooms.find((c) => c.id === 'cls-mapel-pjok')!;
  assert.equal(propagatedMapel.students.length, 3);
  const alyaAfterProp = propagatedMapel.students.find((s) => s.nisn === '3130001111')!;
  assert.equal(alyaAfterProp.name, 'Alya P. Maharani (Revisi)');
  assert.equal(alyaAfterProp.parentPhone, '628999999999');
  assert.equal(alyaAfterProp.sumatif, 89); // still preserved!
  assert.ok(propagatedMapel.students.some((s) => s.nisn === '3130003333' && s.name === 'Rafi Akbar'));

  const propagatedEskul = propagated.extracurriculars[0];
  assert.equal(propagatedEskul.members[0].studentName, 'Alya P. Maharani (Revisi)');
  assert.equal(propagatedEskul.members[0].grade, 'Sangat Baik'); // Eskul grade preserved!
});

import {
  buildCanonicalSchoolIdFromNpsn,
  normalizeDatasetSchoolKeys,
  rekeySchoolAcrossDataset,
  upsertSchoolByNpsn,
  type SchoolDatasetBundle,
} from './academicLogic';
import {
  getDefaultGradeForEducationLevel,
  getGradeLevelsByEducationLevel,
  getGradeOptionsByEducationLevel,
  inferEducationLevelFromName,
} from './kurikulum2026';

test('EducationLevel (SD/SMP/SMA/SMK) filters downstream grade levels and defaults accurately', () => {
  assert.equal(inferEducationLevelFromName('SDN 04 Surabaya'), 'SD');
  assert.equal(inferEducationLevelFromName('SMP Negeri 1 Nusantara'), 'SMP');
  assert.equal(inferEducationLevelFromName('SMAN 2 Bandung'), 'SMA');
  assert.equal(inferEducationLevelFromName('SMK Teknologi 1'), 'SMK');

  assert.deepEqual(getGradeLevelsByEducationLevel('SD'), ['I', 'II', 'III', 'IV', 'V', 'VI']);
  assert.deepEqual(getGradeLevelsByEducationLevel('SMP'), ['VII', 'VIII', 'IX']);
  assert.deepEqual(getGradeLevelsByEducationLevel('SMA'), ['X', 'XI', 'XII']);
  assert.deepEqual(getGradeLevelsByEducationLevel('SMK'), ['X', 'XI', 'XII']);

  const smpOpts = getGradeOptionsByEducationLevel('SMP');
  assert.equal(smpOpts.length, 3);
  assert.deepEqual(
    smpOpts.map((o) => o.gradeLevel),
    ['VII', 'VIII', 'IX']
  );

  assert.deepEqual(getDefaultGradeForEducationLevel('SD'), {
    gradeLevel: 'IV',
    fase: 'Fase B',
    defaultTeacherType: 'guru_kelas',
  });
  assert.deepEqual(getDefaultGradeForEducationLevel('SMP'), {
    gradeLevel: 'VII',
    fase: 'Fase D',
    defaultTeacherType: 'guru_mapel',
  });
  assert.deepEqual(getDefaultGradeForEducationLevel('SMA'), {
    gradeLevel: 'X',
    fase: 'Fase E',
    defaultTeacherType: 'guru_mapel',
  });
});

test('NPSN canonical ID Key aligns all 8 school collections on rekey, prevents duplicates on upsert, and migrates legacy IDs', () => {
  assert.equal(buildCanonicalSchoolIdFromNpsn(' 2020-1699 '), 'sch-npsn-20201699');

  const created = resolveOrCreateSchoolByCode([], '20201699', undefined, 'SDN 1 Sukamaju', 'SD');
  assert.equal(created.isNew, true);
  assert.equal(created.school.id, 'sch-npsn-20201699');
  assert.equal(created.school.educationLevel, 'SD');

  const bundle: SchoolDatasetBundle = {
    schools: [
      {
        id: 'sch-legacy-99',
        name: 'SDN 1 Sukamaju',
        npsn: '20201699',
        schoolCode: '20201699',
        educationLevel: 'SD',
        regencyHeader: 'DINAS PENDIDIKAN',
        address: 'Jl. Merdeka',
        principalName: 'Kepala Sekolah',
        principalNip: '1975',
        academicYear: '2026/2027',
        semester: 'Ganjil',
        status: 'active',
      },
    ],
    users: [
      {
        uid: 'adm-1',
        username: 'admin',
        displayName: 'Admin',
        email: 'admin@app.id',
        role: 'admin',
        schoolId: 'ALL',
        schoolName: '',
        nipOrNisn: 'ADM',
        subject: 'Admin',
        status: 'active',
      },
      {
        uid: 'ks-1',
        username: 'kepsek',
        displayName: 'Kepsek',
        email: 'ks@sd.id',
        role: 'kepala_sekolah',
        schoolId: 'sch-legacy-99',
        schoolName: 'SDN 1 Sukamaju',
        nipOrNisn: '1975',
        subject: 'Kepala Sekolah',
        status: 'active',
      },
    ],
    classrooms: [
      {
        id: 'cls-1',
        ownerId: 'guru-1',
        schoolId: 'sch-legacy-99',
        schoolName: 'SDN 1 Sukamaju',
        gradeLevel: 'IV',
        fase: 'Fase B',
        rombelList: ['IV A'],
        activeRombel: 'IV A',
        subject: 'Matematika',
        academicYear: '2026/2027',
        semester: 'Ganjil',
        kktp: 75,
        cpText: 'CP',
        tpList: [],
        promesGrid: {},
        students: [],
      },
    ],
    documents: [
      {
        id: 'd1',
        ownerId: 'guru-1',
        schoolId: 'sch-legacy-99',
        classroomId: 'cls-1',
        docType: 'atp',
        title: 'ATP',
        tpCode: 'ALL',
        content: 'ATP',
        updatedAt: '2026-10-01',
        status: 'ready',
      },
    ],
    journals: [
      {
        id: 'j1',
        ownerId: 'guru-1',
        schoolId: 'sch-legacy-99',
        classroomId: 'cls-1',
        rombel: 'IV A',
        date: '2026-10-01',
        topic: 'T',
        activity: 'A',
        notes: 'N',
        hadirCount: 1,
        izinCount: 0,
        sakitCount: 0,
        alpaCount: 0,
      },
    ],
    exams: [
      {
        id: 'e1',
        ownerId: 'guru-1',
        ownerName: 'Guru',
        schoolId: 'sch-legacy-99',
        schoolName: 'SDN 1 Sukamaju',
        classroomId: 'cls-1',
        title: 'STS',
        examType: 'STS',
        subject: 'Matematika',
        gradeLevel: 'IV',
        cbtCode: 'MTK-101',
        durationMinutes: 30,
        isPublishedCbt: true,
        shuffleQuestions: false,
        questions: [],
        updatedAt: '2026-10-01',
      },
    ],
    attempts: [
      {
        id: 'a1',
        studentUid: 's1',
        studentName: 'Budi',
        studentClass: 'IV A',
        examId: 'e1',
        examTitle: 'STS',
        examOwnerId: 'guru-1',
        schoolId: 'sch-legacy-99',
        cbtCode: 'MTK-101',
        answers: {},
        score: 90,
        correctCount: 9,
        totalQuestions: 10,
        submittedAt: '2026-10-01',
        status: 'submitted',
      },
    ],
    supervisionNotes: [
      {
        id: 'sup1',
        schoolId: 'sch-legacy-99',
        teacherUid: 'guru-1',
        teacherName: 'Guru',
        reviewerName: 'Kepsek',
        status: 'Disetujui',
        note: 'Bagus',
        updatedAt: '2026-10-01',
      },
    ],
    extracurriculars: [
      {
        id: 'ex1',
        schoolId: 'sch-legacy-99',
        name: 'Pramuka',
        category: 'Kepramukaan',
        coachUid: 'g2',
        coachName: 'Pembina',
        schedule: 'Sabtu',
        location: 'Lapangan',
        description: 'Pramuka',
        members: [],
        updatedAt: '2026-10-01',
      },
    ],
  };

  // 1. Rekey via Kepala Sekolah / Admin NPSN edit cascades across every collection
  const rekeyed = rekeySchoolAcrossDataset(bundle, 'sch-legacy-99', {
    npsn: '20209999',
    name: 'SDN 1 Sukamaju Baru',
    educationLevel: 'SD',
  });
  assert.equal(rekeyed.newSchoolId, 'sch-npsn-20209999');
  assert.equal(rekeyed.rekeyed, true);
  assert.equal(rekeyed.bundle.schools.length, 1);
  assert.equal(rekeyed.bundle.users.find((u) => u.uid === 'adm-1')?.schoolId, 'ALL');
  assert.equal(rekeyed.bundle.users.find((u) => u.uid === 'ks-1')?.schoolId, 'sch-npsn-20209999');
  assert.equal(rekeyed.bundle.classrooms[0].schoolId, 'sch-npsn-20209999');
  assert.equal(rekeyed.bundle.documents[0].schoolId, 'sch-npsn-20209999');
  assert.equal(rekeyed.bundle.journals[0].schoolId, 'sch-npsn-20209999');
  assert.equal(rekeyed.bundle.exams[0].schoolId, 'sch-npsn-20209999');
  assert.equal(rekeyed.bundle.attempts[0].schoolId, 'sch-npsn-20209999');
  assert.equal(rekeyed.bundle.supervisionNotes[0].schoolId, 'sch-npsn-20209999');
  assert.equal(rekeyed.bundle.extracurriculars[0].schoolId, 'sch-npsn-20209999');

  // 2. Upserting another school with the SAME NPSN merges instead of creating split-brain duplicate
  const upserted = upsertSchoolByNpsn(rekeyed.bundle, {
    ...rekeyed.updatedSchool,
    id: 'sch-random-duplicate',
    name: 'SDN 1 Sukamaju Terpadu',
  });
  assert.equal(upserted.mergedExisting, true);
  assert.equal(upserted.bundle.schools.length, 1);
  assert.equal(upserted.bundle.schools[0].id, 'sch-npsn-20209999');
  assert.equal(upserted.bundle.schools[0].name, 'SDN 1 Sukamaju Terpadu');

  // 3. normalizeDatasetSchoolKeys migrates cached legacy localStorage bundle cleanly
  const migrated = normalizeDatasetSchoolKeys(bundle);
  assert.equal(migrated.schools[0].id, 'sch-npsn-20201699');
  assert.equal(migrated.classrooms[0].schoolId, 'sch-npsn-20201699');
  assert.equal(migrated.extracurriculars[0].schoolId, 'sch-npsn-20201699');
});

import {
  getWaliKelasSubjectCatalog,
  toggleClassroomHandledSubject,
} from './kurikulum2026';
import { selectSchoolRombelForClassroom } from './studentExcelAndLeger';

test('getWaliKelasSubjectCatalog and toggleClassroomHandledSubject manage Wali Kelas checked subjects safely', () => {
  const catalogA = getWaliKelasSubjectCatalog('SD', 'Fase A', [
    'Pendidikan Pancasila',
    'Bahasa Indonesia',
    'Matematika',
    'Bahasa Sunda',
  ]);
  // Includes homeroom Fase A subjects + specialist PAI/PJOK + custom Bahasa Sunda
  assert.ok(catalogA.some((c) => c.name === 'Matematika' && c.defaultChecked));
  assert.ok(
    catalogA.some(
      (c) => c.name === 'Pendidikan Agama & Budi Pekerti' && !c.defaultChecked && c.typicallySpecialist
    )
  );
  assert.ok(
    catalogA.some((c) => c.name === 'PJOK (Olahraga)' && !c.defaultChecked && c.typicallySpecialist)
  );
  assert.ok(catalogA.some((c) => c.name === 'Bahasa Sunda'));

  const baseClassroom: Classroom = {
    id: 'cls-wali-1a',
    ownerId: 'wali-1',
    schoolId: 'sch-npsn-20201699',
    schoolName: 'SDN Kedung Waringin 02',
    gradeLevel: 'I',
    fase: 'Fase A',
    teacherType: 'guru_kelas',
    rombelList: ['I A'],
    activeRombel: 'I A',
    subject: 'Pendidikan Pancasila',
    subjects: ['Pendidikan Pancasila', 'Bahasa Indonesia', 'Matematika'],
    academicYear: '2026/2027',
    semester: 'Ganjil',
    kktp: 75,
    cpText: 'CP Pancasila',
    tpList: [{ id: 'tp1', code: '1.1', title: 'Aturan', jp: 8, summary: 'Aturan' }],
    promesGrid: { tp1: [1, 2] },
    students: [
      {
        id: 's1',
        name: 'Bima',
        nisn: '015111',
        rombel: 'I A',
        scores: { tp1: 88 },
        sumatif: 90,
        attendance: 'H',
      },
    ],
  };

  // Checking PJOK adds it without disrupting currently open subject
  const withPjok = toggleClassroomHandledSubject(baseClassroom, 'PJOK (Olahraga)');
  assert.equal(withPjok.subject, 'Pendidikan Pancasila');
  assert.ok(withPjok.subjects?.includes('PJOK (Olahraga)'));
  assert.equal(withPjok.subjects?.length, 4);

  // Unchecking the currently active subject switches active workspace cleanly to the next checked subject
  const withoutPancasila = toggleClassroomHandledSubject(withPjok, 'Pendidikan Pancasila');
  assert.equal(withoutPancasila.subject, 'Bahasa Indonesia');
  assert.ok(!withoutPancasila.subjects?.includes('Pendidikan Pancasila'));
  assert.equal(withoutPancasila.subjects?.length, 3);
  // Snapshot of Pancasila scores was preserved in subjectWorkspaces
  assert.equal(
    withoutPancasila.subjectWorkspaces?.['Pendidikan Pancasila']?.studentScores['s1']?.sumatif,
    90
  );

  // Guard: cannot uncheck the very last remaining subject
  const singleSubj: Classroom = {
    ...baseClassroom,
    subject: 'Matematika',
    subjects: ['Matematika'],
  };
  const guarded = toggleClassroomHandledSubject(singleSubj, 'Matematika');
  assert.deepEqual(guarded.subjects, ['Matematika']);
  assert.equal(guarded.subject, 'Matematika');
});

test('selectSchoolRombelForClassroom auto-syncs selected class students from Master Wali Kelas while preserving other class grades', () => {
  const wali1A: Classroom = {
    id: 'cls-wali-1a',
    ownerId: 'wali-1a',
    schoolId: 'sch-npsn-20201699',
    schoolName: 'SDN Kedung Waringin 02',
    gradeLevel: 'I',
    fase: 'Fase A',
    teacherType: 'guru_kelas',
    rombelList: ['I A'],
    activeRombel: 'I A',
    subject: 'Matematika',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    kktp: 75,
    cpText: 'CP',
    tpList: [{ id: 'tp1', code: '1.1', title: 'TP', jp: 8, summary: 'TP' }],
    promesGrid: {},
    students: [
      {
        id: 'w1',
        name: 'Alya Putri',
        nisn: '0150001',
        rombel: 'I A',
        scores: { tp1: 90 },
        sumatif: 90,
        attendance: 'H',
      },
    ],
  };

  const wali2A: Classroom = {
    ...wali1A,
    id: 'cls-wali-2a',
    ownerId: 'wali-2a',
    gradeLevel: 'II',
    rombelList: ['II A'],
    activeRombel: 'II A',
    students: [
      {
        id: 'w2',
        name: 'Dimas Pratama',
        nisn: '0140002',
        rombel: 'II A',
        scores: { tp1: 82 },
        sumatif: 84,
        attendance: 'H',
      },
    ],
  };

  const guruPjok: Classroom = {
    ...wali1A,
    id: 'cls-pjok',
    ownerId: 'guru-pjok',
    teacherType: 'guru_mapel',
    subject: 'PJOK (Olahraga)',
    rombelList: ['I A'],
    activeRombel: 'I A',
    students: [
      {
        id: 'pj1',
        name: 'Alya Putri',
        nisn: '0150001',
        rombel: 'I A',
        scores: { tp1: 95 },
        sumatif: 96,
        attendance: 'H',
      },
    ],
  };

  // Guru PJOK picks Kelas II A from dropdown -> pulls Dimas Pratama while keeping Alya's PJOK score (96) intact
  const switched = selectSchoolRombelForClassroom(guruPjok, [wali1A, wali2A, guruPjok], 'II A');
  assert.equal(switched.updatedClassroom.activeRombel, 'II A');
  assert.equal(switched.addedCount, 1);
  assert.ok(switched.updatedClassroom.rombelList.includes('II A'));
  assert.equal(switched.updatedClassroom.students.length, 2);
  const alyaAfter = switched.updatedClassroom.students.find((s) => s.nisn === '0150001');
  const dimasAfter = switched.updatedClassroom.students.find((s) => s.nisn === '0140002');
  assert.equal(alyaAfter?.sumatif, 96);
  assert.equal(dimasAfter?.rombel, 'II A');
});

import {
  buildSchoolSubmissionSummary,
  buildWaliKelasSubmissionTracker,
  finalizeClassroomGradesForRombel,
  finalizeEskulGradesForRombel,
  reopenClassroomGradesForRombel,
  reopenEskulGradesForRombel,
} from './gradeSubmission';

test('gradeSubmission finalizes, locks, reopens, and tracks pending Guru Mapel & Eskul submissions for Wali Kelas and Principal', () => {
  const waliCls: Classroom = {
    id: 'cls-wali-7a',
    ownerId: 'wali-7a',
    schoolId: 'sch-npsn-20219901',
    schoolName: 'SMP Contoh Nusantara 1',
    gradeLevel: 'VII',
    fase: 'Fase D',
    teacherType: 'guru_kelas',
    rombelList: ['VII A'],
    activeRombel: 'VII A',
    subject: 'Bahasa Indonesia',
    subjects: ['Bahasa Indonesia'],
    academicYear: '2026/2027',
    semester: 'Ganjil',
    kktp: 75,
    cpText: 'CP',
    tpList: [{ id: 'tp1', code: '7.1', title: 'TP 1', jp: 8, summary: 'TP' }],
    promesGrid: {},
    students: [
      {
        id: 's1',
        name: 'Andi Pratama',
        nisn: '0118923401',
        rombel: 'VII A',
        scores: { tp1: 86 },
        sumatif: 88,
        attendance: 'H',
      },
    ],
  };

  const mapelMtk: Classroom = {
    ...waliCls,
    id: 'cls-mtk',
    ownerId: 'guru-mtk',
    teacherType: 'guru_mapel',
    subject: 'Matematika',
    subjects: ['Matematika'],
    students: [
      {
        id: 'm1',
        name: 'Andi Pratama',
        nisn: '0118923401',
        rombel: 'VII A',
        scores: { tp1: 90 },
        sumatif: 92,
        attendance: 'H',
      },
    ],
  };

  const mapelPjok: Classroom = {
    ...waliCls,
    id: 'cls-pjok',
    ownerId: 'guru-pjok',
    teacherType: 'guru_mapel',
    subject: 'PJOK (Olahraga)',
    subjects: ['PJOK (Olahraga)'],
    students: [
      {
        id: 'p1',
        name: 'Andi Pratama',
        nisn: '0118923401',
        rombel: 'VII A',
        scores: { tp1: 0 },
        sumatif: 0,
        attendance: 'H',
      },
    ],
  };

  const eskulPramuka = {
    id: 'eskul-pramuka',
    schoolId: 'sch-npsn-20219901',
    name: 'Pramuka',
    category: 'Kepramukaan' as const,
    coachUid: 'coach-1',
    coachName: 'Dimas Saputra, S.Pd.',
    schedule: 'Sabtu',
    location: 'Lapangan',
    description: 'Pramuka',
    members: [
      {
        id: 'em1',
        studentNisn: '0118923401',
        studentName: 'Andi Pratama',
        rombel: 'VII A',
        grade: 'Sangat Baik' as const,
        attendanceCount: 10,
        note: 'Aktif sekali',
        updatedAt: '2026-12-01',
      },
    ],
    updatedAt: '2026-12-01',
  };

  // Before finalization: Matematika is draft, PJOK is not_started, Pramuka is draft
  const beforeTracker = buildWaliKelasSubmissionTracker(
    waliCls,
    [waliCls, mapelMtk, mapelPjok],
    [eskulPramuka],
    'UAS_GANJIL'
  );
  assert.equal(beforeTracker.totalExpected, 3);
  assert.equal(beforeTracker.submittedCount, 0);
  assert.equal(beforeTracker.pendingCount, 3);
  assert.equal(beforeTracker.items[0].status, 'not_started'); // sorted pending first
  assert.match(beforeTracker.items[0].reminderMessage, /PJOK/);

  // Finalize Matematika & Pramuka
  const { updatedClassroom: finalizedMtk } = finalizeClassroomGradesForRombel(
    mapelMtk,
    'VII A',
    'UAS_GANJIL',
    { uid: 'guru-mtk', displayName: 'Rina Kartika, S.Pd.' }
  );
  const { updatedProgram: finalizedPramuka } = finalizeEskulGradesForRombel(
    eskulPramuka,
    'VII A',
    'UAS_GANJIL',
    { uid: 'coach-1', displayName: 'Dimas Saputra, S.Pd.' }
  );

  const afterTracker = buildWaliKelasSubmissionTracker(
    waliCls,
    [waliCls, finalizedMtk, mapelPjok],
    [finalizedPramuka],
    'UAS_GANJIL'
  );
  assert.equal(afterTracker.submittedCount, 2);
  assert.equal(afterTracker.pendingCount, 1);
  assert.equal(afterTracker.completionPercent, 67);
  assert.equal(afterTracker.items[0].label, 'PJOK (Olahraga)');

  // School-wide Principal summary matches 2/3 submitted
  const principalSummary = buildSchoolSubmissionSummary(
    [waliCls, finalizedMtk, mapelPjok],
    [finalizedPramuka],
    'UAS_GANJIL'
  );
  assert.equal(principalSummary.submittedCount, 2);
  assert.equal(principalSummary.pendingCount, 1);
  assert.equal(principalSummary.totalTracked, 3);

  // Reopen Matematika & Pramuka transitions back to draft
  const reopenedMtk = reopenClassroomGradesForRombel(finalizedMtk, 'VII A', 'UAS_GANJIL');
  const reopenedPramuka = reopenEskulGradesForRombel(finalizedPramuka, 'VII A', 'UAS_GANJIL');
  const reopenedTracker = buildWaliKelasSubmissionTracker(
    waliCls,
    [waliCls, reopenedMtk, mapelPjok],
    [reopenedPramuka],
    'UAS_GANJIL'
  );
  assert.equal(reopenedTracker.submittedCount, 0);
  assert.equal(reopenedTracker.pendingCount, 3);
});

import {
  mergeRecordsById,
  mergeSchoolsSafely,
  stripHeavyBase64ForLocalStorage,
  stripUndefinedDeep,
} from './persistenceLogic';

test('persistenceLogic merges records safely, preserves edited schools over seed defaults, strips undefined for Firestore, and compacts oversized base64 images', () => {
  const localSchools: School[] = [
    {
      id: 'sch-npsn-20219901',
      name: 'SMP Nusantara Edited Custom',
      npsn: '20219901',
      schoolCode: 'SMP-202601',
      educationLevel: 'SMP',
      regencyHeader: 'DINAS PENDIDIKAN CUSTOM',
      address: 'Jl. Custom No. 99',
      principalName: 'Kepsek Custom',
      principalNip: '1970',
      logoUrl: 'data:image/png;base64,SHORTLOGO',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      status: 'active',
    },
  ];

  const seedDefaults: School[] = [
    {
      id: 'sch-npsn-20219901',
      name: 'SMP Contoh Nusantara 1',
      npsn: '20219901',
      schoolCode: 'SMP-202601',
      regencyHeader: 'DEFAULT',
      address: 'DEFAULT',
      principalName: 'DEFAULT',
      principalNip: '-',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      status: 'active',
    },
    {
      id: 'sch-npsn-20299999',
      name: 'SDN Baru',
      npsn: '20299999',
      schoolCode: '20299999',
      educationLevel: 'SD',
      regencyHeader: 'DINAS',
      address: 'Jl. Baru',
      principalName: 'Kepala SD',
      principalNip: '1980',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      status: 'active',
    },
  ];

  // Unauthenticated status refresh (preferIncoming: false) MUST NOT overwrite edited local school
  const safeRefresh = mergeSchoolsSafely(localSchools, seedDefaults, { preferIncoming: false });
  assert.equal(safeRefresh.length, 2);
  const preserved = safeRefresh.find((s) => s.id === 'sch-npsn-20219901')!;
  assert.equal(preserved.name, 'SMP Nusantara Edited Custom');
  assert.equal(preserved.logoUrl, 'data:image/png;base64,SHORTLOGO');

  // Authenticated remote sync (preferIncoming: true) updates fields while keeping existing logoUrl if remote lacks it
  const syncedAuth = mergeSchoolsSafely(localSchools, seedDefaults, { preferIncoming: true });
  const syncedSchool = syncedAuth.find((s) => s.id === 'sch-npsn-20219901')!;
  assert.equal(syncedSchool.name, 'SMP Contoh Nusantara 1');
  assert.equal(syncedSchool.logoUrl, 'data:image/png;base64,SHORTLOGO');

  // mergeRecordsById merges remote updates without deleting local-only unsynced records
  const merged = mergeRecordsById(
    [
      { id: 'c1', title: 'Local Old' },
      { id: 'c-local-only', title: 'Unsynced Draft' },
    ],
    [{ id: 'c1', title: 'Remote Updated' }],
    { preferRemote: true }
  );
  assert.equal(merged.length, 2);
  assert.equal(merged.find((x) => x.id === 'c1')?.title, 'Remote Updated');
  assert.equal(merged.find((x) => x.id === 'c-local-only')?.title, 'Unsynced Draft');

  // stripUndefinedDeep removes nested undefined properties for Firestore
  const cleaned = stripUndefinedDeep({
    a: 1,
    b: undefined,
    nested: { c: 'ok', d: undefined },
    arr: [{ x: 1, y: undefined }],
  });
  assert.equal('b' in cleaned, false);
  assert.equal('d' in cleaned.nested, false);
  assert.equal('y' in cleaned.arr[0], false);

  // stripHeavyBase64ForLocalStorage removes only >16KB data:image/ URLs while preserving normal data
  const hugeImg = `data:image/png;base64,${'A'.repeat(20000)}`;
  const compacted = stripHeavyBase64ForLocalStorage({
    studentName: 'Budi',
    smallLogo: 'data:image/png;base64,SMALL',
    bigPhoto: hugeImg,
  });
  assert.equal(compacted.studentName, 'Budi');
  assert.equal(compacted.smallLogo, 'data:image/png;base64,SMALL');
  assert.equal(compacted.bigPhoto, '');
});

import { resolveAuthoritativeGoogleProfile } from './persistenceLogic';

test('resolveAuthoritativeGoogleProfile prioritizes Firestore cloudProfile for non-admin users and prevents admin self-escalation', () => {
  const defaultSchool: School = {
    id: 'sch-npsn-20219901',
    name: 'SMP Contoh Nusantara 1',
    npsn: '20219901',
    schoolCode: 'SMP-202601',
    educationLevel: 'SMP',
    regencyHeader: 'DINAS',
    address: 'Jl. Contoh',
    principalName: 'Kepsek',
    principalNip: '-',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    status: 'active',
  };

  // 1. Returning non-admin Principal from SDN Kedung Waringin after server restart (server fell back to default guru/SMP)
  const returningPrincipal = resolveAuthoritativeGoogleProfile({
    fbUser: { uid: 'uid-kepsek-1', email: 'kepsek.sdn02@gmail.com', displayName: 'Hj. Rina' },
    cloudProfile: {
      uid: 'uid-kepsek-1',
      username: 'kepsek.sdn02',
      displayName: 'Hj. Rina, M.Pd.',
      email: 'kepsek.sdn02@gmail.com',
      role: 'kepala_sekolah',
      schoolId: 'sch-npsn-20201699',
      schoolName: 'SD NEGERI KEDUNG WARINGIN 02',
      nipOrNisn: '19750101',
      subject: 'Kepala Sekolah',
      status: 'active',
    },
    serverProfile: {
      uid: 'uid-kepsek-1',
      username: 'kepsek.sdn02',
      displayName: 'Hj. Rina',
      email: 'kepsek.sdn02@gmail.com',
      role: 'guru',
      schoolId: 'sch-npsn-20219901',
      schoolName: 'SMP Contoh Nusantara 1',
      nipOrNisn: '-',
      subject: 'Guru Mata Pelajaran',
      status: 'active',
    },
    preferredRole: 'guru',
    defaultSchool,
    bootstrappedAdminEmail: 'mimpioriza@gmail.com',
  });
  assert.equal(returningPrincipal.profile.role, 'kepala_sekolah');
  assert.equal(returningPrincipal.profile.schoolId, 'sch-npsn-20201699');
  assert.equal(returningPrincipal.profile.schoolName, 'SD NEGERI KEDUNG WARINGIN 02');
  assert.equal(returningPrincipal.shouldPersistToCloud, false);

  // 2. First-time non-admin user clicking Google Login while Admin chip is selected MUST NOT escalate to admin
  const firstTimeAttemptAdmin = resolveAuthoritativeGoogleProfile({
    fbUser: { uid: 'uid-guru-new', email: 'guru.baru@sekolah.sch.id', displayName: 'Pak Andi' },
    cloudProfile: null,
    serverProfile: null,
    preferredRole: 'admin',
    defaultSchool,
    bootstrappedAdminEmail: 'mimpioriza@gmail.com',
  });
  assert.equal(firstTimeAttemptAdmin.profile.role, 'guru');
  assert.equal(firstTimeAttemptAdmin.profile.schoolId, 'sch-npsn-20219901');
  assert.equal(firstTimeAttemptAdmin.shouldPersistToCloud, true);

  // 3. First-time non-admin Principal selecting Kepala Sekolah role persists directly to Firestore
  const firstTimePrincipal = resolveAuthoritativeGoogleProfile({
    fbUser: { uid: 'uid-ks-new', email: 'ks.baru@sekolah.sch.id', displayName: 'Ibu Dewi' },
    cloudProfile: null,
    serverProfile: null,
    preferredRole: 'kepala_sekolah',
    defaultSchool,
    bootstrappedAdminEmail: 'mimpioriza@gmail.com',
  });
  assert.equal(firstTimePrincipal.profile.role, 'kepala_sekolah');
  assert.equal(firstTimePrincipal.shouldPersistToCloud, true);

  // 4. Bootstrapped Admin email always resolves to admin / ALL
  const bootAdmin = resolveAuthoritativeGoogleProfile({
    fbUser: { uid: 'uid-admin', email: 'MIMPIORIZA@gmail.com', displayName: 'Admin Utama' },
    cloudProfile: null,
    serverProfile: null,
    preferredRole: 'guru',
    defaultSchool,
    bootstrappedAdminEmail: 'mimpioriza@gmail.com',
  });
  assert.equal(bootAdmin.profile.role, 'admin');
  assert.equal(bootAdmin.profile.schoolId, 'ALL');
  assert.equal(bootAdmin.shouldPersistToCloud, true);
});

import { formatFirebaseAuthError } from './persistenceLogic';

test('resolveAuthoritativeGoogleProfile applies registrationPreset for Vercel/cloud signup and formatFirebaseAuthError guides unauthorized domains', () => {
  const defaultSchool: School = {
    id: 'sch-npsn-20219901',
    name: 'SMP Contoh Nusantara 1',
    npsn: '20219901',
    schoolCode: 'SMP-202601',
    educationLevel: 'SMP',
    regencyHeader: 'DINAS',
    address: 'Jl. Contoh',
    principalName: 'Kepsek',
    principalNip: '-',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    status: 'active',
  };

  // New Wali Kelas registering via Google Cloud on Vercel with custom NPSN school
  const cloudSignup = resolveAuthoritativeGoogleProfile({
    fbUser: { uid: 'uid-wali-vercel', email: 'rahman.sdn02@gmail.com', displayName: 'Rahman' },
    cloudProfile: null,
    serverProfile: null,
    registrationPreset: {
      role: 'guru',
      teacherType: 'guru_kelas',
      schoolId: 'sch-npsn-20201699',
      schoolName: 'SD NEGERI KEDUNG WARINGIN 02',
      displayName: 'Rahman, S.Pd.',
      nipOrNisn: '19890101',
      subject: 'Wali Kelas — Kelas VI B',
    },
    defaultSchool,
    bootstrappedAdminEmail: 'mimpioriza@gmail.com',
  });
  assert.equal(cloudSignup.profile.role, 'guru');
  assert.equal(cloudSignup.profile.teacherType, 'guru_kelas');
  assert.equal(cloudSignup.profile.schoolId, 'sch-npsn-20201699');
  assert.equal(cloudSignup.profile.schoolName, 'SD NEGERI KEDUNG WARINGIN 02');
  assert.equal(cloudSignup.profile.displayName, 'Rahman, S.Pd.');
  assert.equal(cloudSignup.shouldPersistToCloud, true);

  // Unauthorized domain error produces clear Indonesian guidance including hostname
  const domainMsg = formatFirebaseAuthError(
    new Error('Firebase: Error (auth/unauthorized-domain).'),
    'kapuraero-school.vercel.app'
  );
  assert.match(domainMsg, /kapuraero-school\.vercel\.app/);
  assert.match(domainMsg, /Authorized domains/);

  const closedMsg = formatFirebaseAuthError(new Error('Firebase: Error (auth/popup-closed-by-user).'));
  assert.match(closedMsg, /ditutup/);
});

import type { UserProfile } from '../types';
import { findSchoolByNpsnOrCode, resolveAuthoritativeCloudUsers } from './persistenceLogic';

test('findSchoolByNpsnOrCode matches registered schools by NPSN, formatted NPSN, schoolCode, or canonical ID', () => {
  const catalog: School[] = [
    {
      id: 'sch-npsn-20201699',
      name: 'SD NEGERI KEDUNG WARINGIN 02',
      npsn: '20201699',
      schoolCode: '20201699',
      educationLevel: 'SD',
      regencyHeader: 'DINAS PENDIDIKAN',
      address: 'Jl. Kedung Waringin',
      principalName: 'Kepsek',
      principalNip: '-',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      status: 'active',
    },
    {
      id: 'sch-npsn-20219901',
      name: 'SMP Contoh Nusantara 1',
      npsn: '20219901',
      schoolCode: 'SMP-202601',
      educationLevel: 'SMP',
      regencyHeader: 'DINAS PENDIDIKAN',
      address: 'Jl. Pendidikan',
      principalName: 'Kepsek',
      principalNip: '-',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      status: 'active',
    },
  ];

  assert.equal(findSchoolByNpsnOrCode(catalog, '20201699')?.id, 'sch-npsn-20201699');
  assert.equal(findSchoolByNpsnOrCode(catalog, ' 2020-1699 ')?.id, 'sch-npsn-20201699');
  assert.equal(findSchoolByNpsnOrCode(catalog, 'sch-npsn-20201699')?.id, 'sch-npsn-20201699');
  assert.equal(findSchoolByNpsnOrCode(catalog, 'smp-202601')?.id, 'sch-npsn-20219901');
  assert.equal(findSchoolByNpsnOrCode(catalog, '20299999'), null);
  assert.equal(findSchoolByNpsnOrCode(catalog, '   '), null);
});

test('resolveAuthoritativeCloudUsers keeps Firestore users and current admin without resurrecting deleted accounts', () => {
  const adminProfile: UserProfile = {
    uid: 'uid-admin-cloud',
    username: 'mimpioriza',
    displayName: 'Admin Utama',
    email: 'mimpioriza@gmail.com',
    role: 'admin',
    schoolId: 'ALL',
    schoolName: '',
    nipOrNisn: 'ADM',
    subject: 'Admin',
    status: 'active',
  };
  const guruRemaining: UserProfile = {
    uid: 'uid-guru-1',
    username: 'guru_a',
    displayName: 'Guru A',
    email: 'gurua@sd.id',
    role: 'guru',
    schoolId: 'sch-npsn-20201699',
    schoolName: 'SD NEGERI KEDUNG WARINGIN 02',
    nipOrNisn: '123',
    subject: 'Wali Kelas',
    status: 'active',
  };

  // Deleted user 'uid-deleted' is absent from cloudUsers -> stays absent
  const resolved = resolveAuthoritativeCloudUsers([guruRemaining], adminProfile);
  assert.equal(resolved.length, 2);
  assert.equal(resolved.some((u) => u.uid === 'uid-admin-cloud'), true);
  assert.equal(resolved.some((u) => u.uid === 'uid-guru-1'), true);
  assert.equal(resolved.some((u) => u.uid === 'uid-deleted'), false);

  // When adminProfile is already in cloudUsers, do not duplicate it
  const deduped = resolveAuthoritativeCloudUsers([guruRemaining, adminProfile], adminProfile);
  assert.equal(deduped.length, 2);
});



