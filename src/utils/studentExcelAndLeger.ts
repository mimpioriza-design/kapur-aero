import * as XLSX from 'xlsx';
import type {
  AttendanceStatus,
  Classroom,
  ExtracurricularProgram,
  School,
  StudentRecord,
  TpItem,
} from '../types';
import {
  calculateStudentAverage,
  escapeHtml,
  isSafeLogoDataUrl,
  normalizeWhatsAppPhone,
} from './academicLogic';

export type LegerMode = 'guru_mapel' | 'wali_kelas';
export type LegerPeriod = 'bulanan' | 'tengah_semester' | 'satu_semester' | 'satu_tahun';

const DEFAULT_WORD_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 80 80">
  <path d="M40 6 L68 16 V40 C68 57 55 68 40 74 C25 68 12 57 12 40 V16 Z" fill="#1e293b" stroke="#4d7c0f" stroke-width="3"/>
  <path d="M24 38 C30 35 36 36 40 40 C44 36 50 35 56 38 V52 C50 49 44 50 40 54 C36 50 30 49 24 52 Z" fill="#ffffff"/>
  <polygon points="40,18 42.5,24 49,24.5 44,28.5 45.5,35 40,31.5 34.5,35 36,28.5 31,24.5 37.5,24" fill="#a3e635"/>
</svg>`;

const INDONESIAN_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agust',
  'Sep',
  'Okt',
  'Nop',
  'Des',
];

const INDONESIAN_MONTHS_FULL = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

/**
 * Prevents spreadsheet formula injection (CSV/Excel cells starting with =, +, -, @, tab, CR).
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  const str = value == null ? '' : String(value).trim();
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Normalizes an Excel date serial number, DD/MM/YYYY, DD-MM-YYYY, or YYYY-MM-DD into YYYY-MM-DD.
 */
export function normalizeExcelDateString(raw: unknown): string {
  if (raw == null || raw === '') return '';
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 15000 && raw < 70000) {
    // Excel epoch (1899-12-30 UTC)
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(raw) * 86400000;
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

  const dmyMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }
  return str;
}

export interface StudentImportResult {
  mergedStudents: StudentRecord[];
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
}

/**
 * Pure parser: converts raw spreadsheet row objects into normalized StudentRecord entries
 * and merges them cleanly with existing students (matching by NISN).
 */
export function parseStudentImportRows(
  rows: Array<Record<string, unknown>>,
  existingStudents: StudentRecord[],
  defaultRombel: string,
  tpIds: string[]
): StudentImportResult {
  const byNisn = new Map<string, StudentRecord>();
  const ordered: StudentRecord[] = existingStudents.map((s) => {
    const copy = { ...s };
    if (copy.nisn.trim()) byNisn.set(copy.nisn.trim(), copy);
    return copy;
  });

  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  const pick = (row: Record<string, unknown>, keys: string[]): unknown => {
    const normalizedMap = new Map<string, unknown>();
    for (const [k, v] of Object.entries(row)) {
      normalizedMap.set(k.toLowerCase().replace(/[^a-z0-9]/g, ''), v);
    }
    for (const key of keys) {
      const target = key.toLowerCase().replace(/[^a-z0-9]/g, '');
      const val = normalizedMap.get(target);
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return val;
      }
    }
    return '';
  };

  rows.forEach((row, idx) => {
    const rawName = String(
      pick(row, ['namasiswa', 'nama', 'namalengkap', 'studentname', 'name']) || ''
    ).trim();
    if (rawName.length < 2) {
      skippedCount += 1;
      return;
    }

    const rawNisn = String(pick(row, ['nisn', 'nomorinduksiswanasional']) || '')
      .replace(/\s+/g, '')
      .trim();
    const nisn = rawNisn || `IMP${Date.now().toString().slice(-5)}${String(idx + 1).padStart(2, '0')}`;

    const rawInduk = String(pick(row, ['noinduk', 'induk', 'nis', 'indk']) || '').trim();
    const rawGender = String(pick(row, ['lp', 'jeniskelamin', 'jk', 'gender', 'kelamin']) || '')
      .trim()
      .toUpperCase();
    const gender: 'L' | 'P' | undefined =
      rawGender.startsWith('P') || rawGender === 'W' || rawGender === 'F'
        ? 'P'
        : rawGender.startsWith('L') || rawGender === 'M'
          ? 'L'
          : undefined;

    const birthPlace = String(pick(row, ['tempatlahir', 'tmplahir', 'birthplace']) || '').trim();
    const birthDate = normalizeExcelDateString(
      pick(row, ['tanggallahir', 'tgllahir', 'birthdate', 'dob'])
    );
    const address = String(pick(row, ['alamat', 'alamatrumah', 'address']) || '').trim();
    const fatherName = String(pick(row, ['namaayah', 'ayah', 'fathername']) || '').trim();
    const motherName = String(pick(row, ['namaibu', 'ibu', 'mothername']) || '').trim();
    const rawWa = String(
      pick(row, ['nowa', 'whatsapp', 'nowawali', 'nohp', 'telepon', 'parentphone', 'hp']) || ''
    ).trim();
    const parentPhone = rawWa ? normalizeWhatsAppPhone(rawWa) : '';
    const rombel =
      String(pick(row, ['kelasrombel', 'rombel', 'kelas']) || '').trim() || defaultRombel;
    const parentName = fatherName
      ? `Bapak ${fatherName}`
      : motherName
        ? `Ibu ${motherName}`
        : `Wali Murid ${rawName}`;

    const existing = byNisn.get(nisn);
    if (existing) {
      existing.name = rawName;
      if (rawInduk) existing.indukNumber = rawInduk;
      if (gender) existing.gender = gender;
      if (birthPlace) existing.birthPlace = birthPlace;
      if (birthDate) existing.birthDate = birthDate;
      if (address) existing.address = address;
      if (fatherName) existing.fatherName = fatherName;
      if (motherName) existing.motherName = motherName;
      if (parentPhone) existing.parentPhone = parentPhone;
      if (rombel) existing.rombel = rombel;
      if (fatherName || motherName) existing.parentName = parentName;
      updatedCount += 1;
    } else {
      const created: StudentRecord = {
        id: `stu-imp-${Date.now()}-${idx}`,
        name: rawName,
        nisn,
        indukNumber: rawInduk || String(ordered.length + 1).padStart(4, '0'),
        gender: gender || 'L',
        birthPlace,
        birthDate,
        address,
        fatherName,
        motherName,
        rombel,
        scores: Object.fromEntries(tpIds.map((id) => [id, 0])),
        sumatif: 0,
        attendance: 'BELUM',
        attendanceMethod: 'belum',
        attitude: 'Baik',
        parentName,
        parentPhone,
      };
      byNisn.set(nisn, created);
      ordered.push(created);
      addedCount += 1;
    }
  });

  return {
    mergedStudents: ordered,
    addedCount,
    updatedCount,
    skippedCount,
  };
}

export const STUDENT_TEMPLATE_COLUMNS = [
  'NISN',
  'No Induk',
  'Nama Siswa',
  'L/P',
  'Tempat Lahir',
  'Tanggal Lahir',
  'Alamat',
  'Nama Ayah',
  'Nama Ibu',
  'No WA',
  'Kelas/Rombel',
] as const;

export function buildStudentTemplateWorkbook(defaultRombel = 'VII A'): XLSX.WorkBook {
  const sampleRows = [
    {
      NISN: '0118923501',
      'No Induk': '2606',
      'Nama Siswa': 'Fajar Ramadhan',
      'L/P': 'L',
      'Tempat Lahir': 'Bandung',
      'Tanggal Lahir': '2013-05-14',
      Alamat: 'Jl. Merdeka No. 18, Kec. Cendekia',
      'Nama Ayah': 'Hendra Wijaya',
      'Nama Ibu': 'Siti Nurhaliza',
      'No WA': '081234567890',
      'Kelas/Rombel': defaultRombel,
    },
    {
      NISN: '0118923502',
      'No Induk': '2607',
      'Nama Siswa': 'Nadia Putri Azzahra',
      'L/P': 'P',
      'Tempat Lahir': 'Yogyakarta',
      'Tanggal Lahir': '2013-09-21',
      Alamat: 'Perum Taman Sari Blok C2',
      'Nama Ayah': 'Budi Santoso',
      'Nama Ibu': 'Rina Wulandari',
      'No WA': '085612349876',
      'Kelas/Rombel': defaultRombel,
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows, {
    header: [...STUDENT_TEMPLATE_COLUMNS],
  });
  ws['!cols'] = [
    { wch: 15 },
    { wch: 11 },
    { wch: 24 },
    { wch: 6 },
    { wch: 16 },
    { wch: 15 },
    { wch: 34 },
    { wch: 20 },
    { wch: 20 },
    { wch: 16 },
    { wch: 13 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template_Siswa');
  return wb;
}

export function downloadStudentTemplateExcel(classroom: Classroom): void {
  const wb = buildStudentTemplateWorkbook(classroom.activeRombel);
  const slug = classroom.activeRombel.replace(/[^a-zA-Z0-9]+/g, '_');
  XLSX.writeFile(wb, `Template_Import_Siswa_${slug}.xlsx`);
}

export function downloadStudentDatabaseExcel(school: School, classroom: Classroom): void {
  const rows = classroom.students.map((s, idx) => ({
    No: idx + 1,
    NISN: sanitizeSpreadsheetCell(s.nisn),
    'No Induk': sanitizeSpreadsheetCell(s.indukNumber || ''),
    'Nama Siswa': sanitizeSpreadsheetCell(s.name),
    'L/P': sanitizeSpreadsheetCell(s.gender || 'L'),
    'Tempat Lahir': sanitizeSpreadsheetCell(s.birthPlace || ''),
    'Tanggal Lahir': sanitizeSpreadsheetCell(s.birthDate || ''),
    Alamat: sanitizeSpreadsheetCell(s.address || ''),
    'Nama Ayah': sanitizeSpreadsheetCell(s.fatherName || ''),
    'Nama Ibu': sanitizeSpreadsheetCell(s.motherName || ''),
    'No WA': sanitizeSpreadsheetCell(s.parentPhone || ''),
    'Kelas/Rombel': sanitizeSpreadsheetCell(s.rombel || classroom.activeRombel),
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 15 },
    { wch: 11 },
    { wch: 24 },
    { wch: 6 },
    { wch: 16 },
    { wch: 14 },
    { wch: 32 },
    { wch: 20 },
    { wch: 20 },
    { wch: 16 },
    { wch: 13 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Database_Siswa');
  const slug = `${school.name}_${classroom.activeRombel}`.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 48);
  XLSX.writeFile(wb, `Database_Siswa_${slug}.xlsx`);
}

export async function parseStudentExcelFile(file: File): Promise<Array<Record<string, unknown>>> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const ws = wb.Sheets[firstSheet];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
}

// ============================================================================
// ATTENDANCE LEGER MODEL (Guru Mapel Mingguan & Wali Kelas Harian/Bulanan/Semester/Tahunan)
// ============================================================================

export interface LegerMonthSpec {
  year: number;
  monthIndex: number; // 0..11
  shortLabel: string; // e.g. "Jul-26"
  fullLabel: string; // e.g. "Juli 2026"
  daysInMonth: number;
}

export interface LegerStudentRow {
  order: number;
  student: StudentRecord;
  /** Map of `${year}-${monthIndex}-w${1..5}` -> AttendanceStatus | '' (for Guru Mapel weekly view) */
  weeklyCells: Record<string, string>;
  /** Map of day number `1..31` -> AttendanceStatus | '' (for Wali Kelas Bulanan view) */
  dailyCells: Record<number, string>;
  /** Map of `${year}-${monthIndex}` -> { H, S, I, A } (for Wali Kelas multi-month view) */
  monthlySummary: Record<string, { H: number; S: number; I: number; A: number }>;
  totals: {
    H: number;
    S: number;
    I: number;
    A: number;
    recorded: number;
    attendancePct: number;
  };
}

export interface AttendanceLegerModel {
  mode: LegerMode;
  period: LegerPeriod;
  periodLabel: string;
  semesterLabel: string;
  academicYear: string;
  months: LegerMonthSpec[];
  rows: LegerStudentRow[];
  classSummary: {
    totalStudents: number;
    maleCount: number;
    femaleCount: number;
    avgAttendancePct: number;
    totalH: number;
    totalS: number;
    totalI: number;
    totalA: number;
  };
}

function parseAcademicStartYear(academicYear: string): number {
  const match = (academicYear || '').match(/(20\d{2})/);
  return match ? Number(match[1]) : new Date().getFullYear();
}

export function resolveLegerMonths(
  period: LegerPeriod,
  academicYear: string,
  semester: 'Ganjil' | 'Genap',
  selectedMonthKey?: string // "YYYY-MM"
): LegerMonthSpec[] {
  const startYear = parseAcademicStartYear(academicYear);
  const makeSpec = (year: number, monthIndex: number): LegerMonthSpec => {
    const yy = String(year).slice(-2);
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    return {
      year,
      monthIndex,
      shortLabel: `${INDONESIAN_MONTHS_SHORT[monthIndex]}-${yy}`,
      fullLabel: `${INDONESIAN_MONTHS_FULL[monthIndex]} ${year}`,
      daysInMonth,
    };
  };

  if (period === 'bulanan') {
    if (selectedMonthKey && /^\d{4}-\d{2}$/.test(selectedMonthKey)) {
      const [yStr, mStr] = selectedMonthKey.split('-');
      const mIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
      return [makeSpec(Number(yStr), mIdx)];
    }
    const defaultMonth = semester === 'Ganjil' ? 9 : 2; // Oktober or Maret
    const defaultYear = semester === 'Ganjil' ? startYear : startYear + 1;
    return [makeSpec(defaultYear, defaultMonth)];
  }

  if (period === 'tengah_semester') {
    if (semester === 'Ganjil') {
      return [makeSpec(startYear, 6), makeSpec(startYear, 7), makeSpec(startYear, 8)]; // Jul, Agt, Sep
    }
    return [makeSpec(startYear + 1, 0), makeSpec(startYear + 1, 1), makeSpec(startYear + 1, 2)]; // Jan, Feb, Mar
  }

  if (period === 'satu_semester') {
    if (semester === 'Ganjil') {
      return [6, 7, 8, 9, 10, 11].map((m) => makeSpec(startYear, m)); // Jul..Des
    }
    return [0, 1, 2, 3, 4, 5].map((m) => makeSpec(startYear + 1, m)); // Jan..Jun
  }

  // satu_tahun (12 months: Jul startYear .. Jun startYear+1)
  return [
    ...[6, 7, 8, 9, 10, 11].map((m) => makeSpec(startYear, m)),
    ...[0, 1, 2, 3, 4, 5].map((m) => makeSpec(startYear + 1, m)),
  ];
}

export function buildAttendanceLegerModel(params: {
  students: StudentRecord[];
  attendanceLog?: Record<string, Record<string, AttendanceStatus>>;
  mode: LegerMode;
  period: LegerPeriod;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  selectedMonthKey?: string;
}): AttendanceLegerModel {
  const { students, attendanceLog = {}, mode, period, academicYear, semester, selectedMonthKey } = params;
  const months = resolveLegerMonths(period, academicYear, semester, selectedMonthKey);
  const monthKeySet = new Set(months.map((m) => `${m.year}-${m.monthIndex}`));

  const periodLabelMap: Record<LegerPeriod, string> = {
    bulanan: `BULANAN (${months[0]?.fullLabel.toUpperCase() || ''})`,
    tengah_semester: `TENGAH SEMESTER (${months[0]?.shortLabel} s.d. ${months[months.length - 1]?.shortLabel})`,
    satu_semester: `SATU SEMESTER (${semester.toUpperCase()})`,
    satu_tahun: `SATU TAHUN PELAJARAN (${academicYear})`,
  };

  // Pre-parse attendanceLog dates that belong to the selected months
  const datedEntries: Array<{
    year: number;
    monthIndex: number;
    day: number;
    weekOfMonth: number; // 1..5
    records: Record<string, AttendanceStatus>;
  }> = [];

  for (const [dateStr, records] of Object.entries(attendanceLog)) {
    const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) continue;
    const year = Number(match[1]);
    const monthIndex = Number(match[2]) - 1;
    const day = Number(match[3]);
    if (!monthKeySet.has(`${year}-${monthIndex}`)) continue;
    const weekOfMonth = Math.min(5, Math.floor((day - 1) / 7) + 1);
    datedEntries.push({ year, monthIndex, day, weekOfMonth, records });
  }
  datedEntries.sort((a, b) => a.year - b.year || a.monthIndex - b.monthIndex || a.day - b.day);

  let totalH = 0;
  let totalS = 0;
  let totalI = 0;
  let totalA = 0;

  const rows: LegerStudentRow[] = students.map((student, idx) => {
    const weeklyCells: Record<string, string> = {};
    const dailyCells: Record<number, string> = {};
    const monthlySummary: Record<string, { H: number; S: number; I: number; A: number }> = {};

    for (const m of months) {
      monthlySummary[`${m.year}-${m.monthIndex}`] = { H: 0, S: 0, I: 0, A: 0 };
    }

    let h = 0;
    let s = 0;
    let i = 0;
    let a = 0;

    for (const entry of datedEntries) {
      const status = entry.records[student.id];
      if (!status || status === 'BELUM') continue;
      const mKey = `${entry.year}-${entry.monthIndex}`;
      const wKey = `${mKey}-w${entry.weekOfMonth}`;

      // Keep latest status in that week (prioritize non-H notice if any)
      if (!weeklyCells[wKey] || status !== 'H') {
        weeklyCells[wKey] = status === 'H' ? '✓' : status;
      }

      if (months.length === 1) {
        dailyCells[entry.day] = status === 'H' ? '•' : status;
      }

      const bucket = monthlySummary[mKey];
      if (bucket) {
        if (status === 'H') bucket.H += 1;
        else if (status === 'S') bucket.S += 1;
        else if (status === 'I') bucket.I += 1;
        else if (status === 'A') bucket.A += 1;
      }

      if (status === 'H') h += 1;
      else if (status === 'S') s += 1;
      else if (status === 'I') i += 1;
      else if (status === 'A') a += 1;
    }

    const recorded = h + s + i + a;
    const attendancePct = recorded > 0 ? Math.round((h / recorded) * 100) : 0;

    totalH += h;
    totalS += s;
    totalI += i;
    totalA += a;

    return {
      order: idx + 1,
      student,
      weeklyCells,
      dailyCells,
      monthlySummary,
      totals: { H: h, S: s, I: i, A: a, recorded, attendancePct },
    };
  });

  const maleCount = students.filter((s) => (s.gender || 'L') === 'L').length;
  const femaleCount = students.filter((s) => s.gender === 'P').length;
  const totalRecorded = totalH + totalS + totalI + totalA;
  const avgAttendancePct = totalRecorded > 0 ? Math.round((totalH / totalRecorded) * 100) : 0;

  return {
    mode,
    period,
    periodLabel: periodLabelMap[period],
    semesterLabel: semester === 'Ganjil' ? 'SEMESTER I (GANJIL)' : 'SEMESTER II (GENAP)',
    academicYear,
    months,
    rows,
    classSummary: {
      totalStudents: students.length,
      maleCount,
      femaleCount,
      avgAttendancePct,
      totalH,
      totalS,
      totalI,
      totalA,
    },
  };
}

export function buildAttendanceLegerWordHtml(
  school: School,
  classroom: Classroom,
  teacherInfo: { name: string; nip?: string },
  model: AttendanceLegerModel
): string {
  const logoMarkup = isSafeLogoDataUrl(school.logoUrl)
    ? `<img src="${escapeHtml(school.logoUrl!)}" alt="Logo" style="width:58px;height:58px;object-fit:contain;" />`
    : DEFAULT_WORD_LOGO_SVG;

  const formattedDate = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const isDailyWali = model.mode === 'wali_kelas' && model.period === 'bulanan' && model.months.length === 1;
  const isMonthlySummaryWali = model.mode === 'wali_kelas' && model.period !== 'bulanan';

  const titleLine =
    model.mode === 'guru_mapel'
      ? `DAFTAR HADIR (ABSENSI) SISWA ${classroom.subject.toUpperCase()}`
      : `LEGER KEHADIRAN SISWA WALI KELAS ${classroom.activeRombel.toUpperCase()}`;

  const signerRightRole = model.mode === 'wali_kelas' ? 'Wali Kelas' : 'Guru Mata Pelajaran';

  let headerRowsHtml = '';
  let bodyRowsHtml = '';

  if (isDailyWali) {
    const m = model.months[0];
    const days = Array.from({ length: m.daysInMonth }, (_, i) => i + 1);
    headerRowsHtml = `
      <tr>
        <th colspan="2">NOMOR</th>
        <th rowspan="2" style="min-width:140px;">NAMA SISWA</th>
        <th rowspan="2">L/P</th>
        <th colspan="${days.length}">TANGGAL (${escapeHtml(m.fullLabel.toUpperCase())})</th>
        <th colspan="5">REKAP</th>
      </tr>
      <tr>
        <th>URT</th>
        <th>INDK</th>
        ${days.map((d) => `<th>${d}</th>`).join('')}
        <th>H</th><th>S</th><th>I</th><th>A</th><th>%</th>
      </tr>`;

    bodyRowsHtml = model.rows
      .map(
        (r) => `<tr>
          <td class="c">${r.order}</td>
          <td class="c">${escapeHtml(r.student.indukNumber || r.student.nisn.slice(-4))}</td>
          <td>${escapeHtml(r.student.name)}</td>
          <td class="c">${escapeHtml(r.student.gender || 'L')}</td>
          ${days.map((d) => `<td class="c">${escapeHtml(r.dailyCells[d] || '')}</td>`).join('')}
          <td class="c">${r.totals.H}</td>
          <td class="c">${r.totals.S}</td>
          <td class="c">${r.totals.I}</td>
          <td class="c">${r.totals.A}</td>
          <td class="c">${r.totals.attendancePct}%</td>
        </tr>`
      )
      .join('');
  } else if (isMonthlySummaryWali) {
    headerRowsHtml = `
      <tr>
        <th colspan="2">NOMOR</th>
        <th rowspan="3" style="min-width:140px;">NAMA SISWA</th>
        <th rowspan="3">L/P</th>
        <th colspan="${model.months.length * 4}">REKAP KEHADIRAN PER BULAN</th>
        <th colspan="5" rowspan="2">TOTAL AKUMULASI</th>
      </tr>
      <tr>
        <th rowspan="2">URT</th>
        <th rowspan="2">INDK</th>
        ${model.months.map((m) => `<th colspan="4">${escapeHtml(m.shortLabel)}</th>`).join('')}
      </tr>
      <tr>
        ${model.months.map(() => `<th>H</th><th>S</th><th>I</th><th>A</th>`).join('')}
        <th>H</th><th>S</th><th>I</th><th>A</th><th>%</th>
      </tr>`;

    bodyRowsHtml = model.rows
      .map((r) => {
        const monthCells = model.months
          .map((m) => {
            const s = r.monthlySummary[`${m.year}-${m.monthIndex}`] || { H: 0, S: 0, I: 0, A: 0 };
            return `<td class="c">${s.H || ''}</td><td class="c">${s.S || ''}</td><td class="c">${s.I || ''}</td><td class="c">${s.A || ''}</td>`;
          })
          .join('');
        return `<tr>
          <td class="c">${r.order}</td>
          <td class="c">${escapeHtml(r.student.indukNumber || r.student.nisn.slice(-4))}</td>
          <td>${escapeHtml(r.student.name)}</td>
          <td class="c">${escapeHtml(r.student.gender || 'L')}</td>
          ${monthCells}
          <td class="c">${r.totals.H}</td>
          <td class="c">${r.totals.S}</td>
          <td class="c">${r.totals.I}</td>
          <td class="c">${r.totals.A}</td>
          <td class="c">${r.totals.attendancePct}%</td>
        </tr>`;
      })
      .join('');
  } else {
    // Guru Mapel / Guru Kelas — matches attached reference image exactly: BULAN -> Month -> MINGGU KE -> 1 2 3 4 5
    const weeks = [1, 2, 3, 4, 5];
    headerRowsHtml = `
      <tr>
        <th colspan="2">NOMOR</th>
        <th rowspan="4" style="min-width:145px;">NAMA</th>
        <th rowspan="4">L/P</th>
        <th colspan="${model.months.length * 5}">BULAN</th>
        <th colspan="5" rowspan="3">REKAP</th>
      </tr>
      <tr>
        <th rowspan="3">URT</th>
        <th rowspan="3">INDK</th>
        ${model.months.map((m) => `<th colspan="5">${escapeHtml(m.shortLabel)}</th>`).join('')}
      </tr>
      <tr>
        ${model.months.map(() => `<th colspan="5">MINGGU KE</th>`).join('')}
      </tr>
      <tr>
        ${model.months.map(() => weeks.map((w) => `<th>${w}</th>`).join('')).join('')}
        <th>H</th><th>S</th><th>I</th><th>A</th><th>%</th>
      </tr>`;

    bodyRowsHtml = model.rows
      .map((r) => {
        const weekCols = model.months
          .map((m) =>
            weeks
              .map((w) => `<td class="c">${escapeHtml(r.weeklyCells[`${m.year}-${m.monthIndex}-w${w}`] || '')}</td>`)
              .join('')
          )
          .join('');
        return `<tr>
          <td class="c">${r.order}</td>
          <td class="c">${escapeHtml(r.student.indukNumber || r.student.nisn.slice(-4))}</td>
          <td>${escapeHtml(r.student.name)}</td>
          <td class="c">${escapeHtml(r.student.gender || 'L')}</td>
          ${weekCols}
          <td class="c">${r.totals.H}</td>
          <td class="c">${r.totals.S}</td>
          <td class="c">${r.totals.I}</td>
          <td class="c">${r.totals.A}</td>
          <td class="c">${r.totals.attendancePct}%</td>
        </tr>`;
      })
      .join('');
  }

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="id">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(titleLine)}</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  body { font-family: 'Calibri', 'Arial', sans-serif; font-size: 9pt; color: #111; margin: 12px; }
  .kop { width: 100%; border-collapse: collapse; border-bottom: 3px double #000; margin-bottom: 10px; }
  .kop td { vertical-align: middle; padding-bottom: 6px; }
  .kop-logo { width: 70px; text-align: center; }
  .kop-txt { text-align: center; padding-right: 40px; }
  .kop-txt h3 { margin: 0; font-size: 10pt; text-transform: uppercase; }
  .kop-txt h2 { margin: 2px 0; font-size: 13pt; text-transform: uppercase; }
  .kop-txt p { margin: 1px 0; font-size: 8.5pt; color: #333; }
  .doc-title { text-align: center; margin: 8px 0 10px; }
  .doc-title h2 { margin: 0; font-size: 11.5pt; text-transform: uppercase; }
  .doc-title p { margin: 2px 0; font-size: 9.5pt; font-weight: bold; }
  table.leger { width: 100%; border-collapse: collapse; font-size: 8pt; }
  table.leger th, table.leger td { border: 1px solid #222; padding: 3px 4px; }
  table.leger th { background: #eef4ec; text-align: center; font-weight: bold; }
  table.leger td.c { text-align: center; }
  .legend { margin-top: 8px; font-size: 8.5pt; }
  .ttd { width: 100%; margin-top: 26px; border-collapse: collapse; font-size: 9.5pt; }
  .ttd td { width: 50%; text-align: center; vertical-align: top; }
  .ttd-name { font-weight: bold; text-decoration: underline; }
</style>
</head>
<body>
  <table class="kop">
    <tr>
      <td class="kop-logo">${logoMarkup}</td>
      <td class="kop-txt">
        <h3>${escapeHtml(school.regencyHeader)}</h3>
        <h2>${escapeHtml(school.name)}</h2>
        <p>${escapeHtml(school.address)} · NPSN: ${escapeHtml(school.npsn)}</p>
      </td>
    </tr>
  </table>
  <div class="doc-title">
    <h2>${escapeHtml(titleLine)}</h2>
    <p>KELAS ${escapeHtml(classroom.activeRombel.toUpperCase())} · ${escapeHtml(model.semesterLabel)} · TAHUN PELAJARAN ${escapeHtml(model.academicYear)} · ${escapeHtml(model.periodLabel)}</p>
  </div>
  <table class="leger">
    <thead>${headerRowsHtml}</thead>
    <tbody>${bodyRowsHtml}</tbody>
  </table>
  <p class="legend"><strong>Keterangan:</strong> ✓ / • = Hadir (H) &nbsp;|&nbsp; S = Sakit &nbsp;|&nbsp; I = Izin &nbsp;|&nbsp; A = Alpa/Absen &nbsp;|&nbsp; Total Siswa: ${model.classSummary.totalStudents} (L: ${model.classSummary.maleCount}, P: ${model.classSummary.femaleCount}) · Rata-rata Kehadiran: ${model.classSummary.avgAttendancePct}%</p>
  <table class="ttd">
    <tr>
      <td>Mengetahui,<br/>Kepala Sekolah<br/><br/><br/><br/><span class="ttd-name">${escapeHtml(school.principalName || 'Kepala Sekolah')}</span><br/>NIP. ${escapeHtml(school.principalNip || '-')}</td>
      <td>${escapeHtml(formattedDate)}<br/>${escapeHtml(signerRightRole)}<br/><br/><br/><br/><span class="ttd-name">${escapeHtml(teacherInfo.name || '______________________')}</span><br/>NIP. ${escapeHtml(teacherInfo.nip || '-')}</td>
    </tr>
  </table>
</body>
</html>`;
}

export function downloadAttendanceLegerExcel(
  school: School,
  classroom: Classroom,
  model: AttendanceLegerModel
): void {
  const isDailyWali = model.mode === 'wali_kelas' && model.period === 'bulanan' && model.months.length === 1;
  const isMonthlySummaryWali = model.mode === 'wali_kelas' && model.period !== 'bulanan';

  const sheetRows: Array<Record<string, string | number>> = model.rows.map((r) => {
    const base: Record<string, string | number> = {
      URT: r.order,
      INDK: sanitizeSpreadsheetCell(r.student.indukNumber || r.student.nisn),
      NISN: sanitizeSpreadsheetCell(r.student.nisn),
      'Nama Siswa': sanitizeSpreadsheetCell(r.student.name),
      'L/P': sanitizeSpreadsheetCell(r.student.gender || 'L'),
    };

    if (isDailyWali) {
      const m = model.months[0];
      for (let d = 1; d <= m.daysInMonth; d++) {
        base[`Tgl ${d}`] = r.dailyCells[d] || '';
      }
    } else if (isMonthlySummaryWali) {
      for (const m of model.months) {
        const s = r.monthlySummary[`${m.year}-${m.monthIndex}`] || { H: 0, S: 0, I: 0, A: 0 };
        base[`${m.shortLabel} H`] = s.H;
        base[`${m.shortLabel} S`] = s.S;
        base[`${m.shortLabel} I`] = s.I;
        base[`${m.shortLabel} A`] = s.A;
      }
    } else {
      for (const m of model.months) {
        for (let w = 1; w <= 5; w++) {
          base[`${m.shortLabel} M${w}`] = r.weeklyCells[`${m.year}-${m.monthIndex}-w${w}`] || '';
        }
      }
    }

    base['Total H'] = r.totals.H;
    base['Total S'] = r.totals.S;
    base['Total I'] = r.totals.I;
    base['Total A'] = r.totals.A;
    base['Kehadiran (%)'] = `${r.totals.attendancePct}%`;
    return base;
  });

  const ws = XLSX.utils.json_to_sheet(sheetRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Leger_Absensi');
  const slug = `${school.name}_${classroom.activeRombel}_${model.mode}_${model.period}`
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .slice(0, 56);
  XLSX.writeFile(wb, `Leger_Absensi_${slug}.xlsx`);
}

// ============================================================================
// PRINTABLE CLASS GRADE LIST (FORMAT DAFTAR NILAI SISWA PER KELAS)
// ============================================================================

export function getGradePredicate(score: number, kktp = 75): { code: 'A' | 'B' | 'C' | 'D'; label: string } {
  if (score >= 90) return { code: 'A', label: 'Sangat Baik' };
  if (score >= 80) return { code: 'B', label: 'Baik' };
  if (score >= kktp) return { code: 'C', label: 'Cukup (Tuntas)' };
  return { code: 'D', label: 'Perlu Bimbingan' };
}

export interface ClassGradeSummary {
  totalStudents: number;
  classAverage: number;
  highestScore: number;
  lowestScore: number;
  passedCount: number;
  passRate: number;
}

export function computeClassGradeSummary(
  students: StudentRecord[],
  tpList: TpItem[],
  kktp: number
): ClassGradeSummary {
  if (students.length === 0) {
    return {
      totalStudents: 0,
      classAverage: 0,
      highestScore: 0,
      lowestScore: 0,
      passedCount: 0,
      passRate: 0,
    };
  }
  const avgs = students.map((s) => calculateStudentAverage(s, tpList));
  const total = avgs.reduce((acc, v) => acc + v, 0);
  const passedCount = avgs.filter((v) => v >= kktp).length;
  return {
    totalStudents: students.length,
    classAverage: Math.round((total / students.length) * 10) / 10,
    highestScore: Math.max(...avgs),
    lowestScore: Math.min(...avgs),
    passedCount,
    passRate: Math.round((passedCount / students.length) * 100),
  };
}

export function buildClassGradeListWordHtml(
  school: School,
  classroom: Classroom,
  teacherInfo: { name: string; nip?: string },
  filteredStudents: StudentRecord[],
  rombelLabel: string
): string {
  const logoMarkup = isSafeLogoDataUrl(school.logoUrl)
    ? `<img src="${escapeHtml(school.logoUrl!)}" alt="Logo" style="width:62px;height:62px;object-fit:contain;" />`
    : DEFAULT_WORD_LOGO_SVG;

  const formattedDate = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const stats = computeClassGradeSummary(filteredStudents, classroom.tpList, classroom.kktp);

  const tpHeaders = classroom.tpList.map((tp) => `<th>TP ${escapeHtml(tp.code)}</th>`).join('');
  const rowsHtml = filteredStudents
    .map((s, idx) => {
      const avg = calculateStudentAverage(s, classroom.tpList);
      const pred = getGradePredicate(avg, classroom.kktp);
      const status = avg >= classroom.kktp ? 'Tuntas' : 'Belum Tuntas';
      const tpCells = classroom.tpList
        .map((tp) => `<td class="c">${typeof s.scores[tp.id] === 'number' ? s.scores[tp.id] : '-'}</td>`)
        .join('');
      return `<tr>
        <td class="c">${idx + 1}</td>
        <td class="c">${escapeHtml(s.nisn)}</td>
        <td>${escapeHtml(s.name)}</td>
        <td class="c">${escapeHtml(s.gender || 'L')}</td>
        ${tpCells}
        <td class="c">${s.sumatif ?? '-'}</td>
        <td class="c"><strong>${avg}</strong></td>
        <td class="c"><strong>${pred.code}</strong></td>
        <td class="c">${status}</td>
      </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="id">
<head>
<meta charset="utf-8" />
<title>Daftar Nilai Siswa Kelas ${escapeHtml(rombelLabel)}</title>
<style>
  @page { size: A4 portrait; margin: 14mm; }
  body { font-family: 'Calibri', 'Arial', sans-serif; font-size: 10pt; color: #111; margin: 16px; }
  .kop { width: 100%; border-collapse: collapse; border-bottom: 3px double #000; margin-bottom: 14px; }
  .kop td { vertical-align: middle; padding-bottom: 8px; }
  .kop-logo { width: 76px; text-align: center; }
  .kop-txt { text-align: center; padding-right: 40px; }
  .kop-txt h3 { margin: 0; font-size: 10.5pt; text-transform: uppercase; }
  .kop-txt h2 { margin: 2px 0; font-size: 14pt; text-transform: uppercase; }
  .kop-txt p { margin: 1px 0; font-size: 9pt; color: #333; }
  .title { text-align: center; margin-bottom: 12px; }
  .title h2 { margin: 0; font-size: 12.5pt; text-transform: uppercase; }
  .meta { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 9.5pt; }
  .meta td { padding: 2px 6px; }
  table.nilai { width: 100%; border-collapse: collapse; font-size: 9pt; }
  table.nilai th, table.nilai td { border: 1px solid #222; padding: 5px 6px; }
  table.nilai th { background: #eef4ec; text-align: center; }
  table.nilai td.c { text-align: center; }
  .summary { margin-top: 10px; font-size: 9.5pt; }
  .ttd { width: 100%; margin-top: 30px; border-collapse: collapse; font-size: 10pt; }
  .ttd td { width: 50%; text-align: center; vertical-align: top; }
  .ttd-name { font-weight: bold; text-decoration: underline; }
</style>
</head>
<body>
  <table class="kop">
    <tr>
      <td class="kop-logo">${logoMarkup}</td>
      <td class="kop-txt">
        <h3>${escapeHtml(school.regencyHeader)}</h3>
        <h2>${escapeHtml(school.name)}</h2>
        <p>${escapeHtml(school.address)} · NPSN: ${escapeHtml(school.npsn)}</p>
      </td>
    </tr>
  </table>
  <div class="title">
    <h2>DAFTAR NILAI SISWA PER KELAS</h2>
  </div>
  <table class="meta">
    <tr>
      <td width="20%"><strong>Mata Pelajaran</strong></td>
      <td width="30%">: ${escapeHtml(classroom.subject)}</td>
      <td width="20%"><strong>Tahun Pelajaran</strong></td>
      <td width="30%">: ${escapeHtml(classroom.academicYear)}</td>
    </tr>
    <tr>
      <td><strong>Kelas / Rombel</strong></td>
      <td>: ${escapeHtml(rombelLabel)} (${escapeHtml(classroom.fase)})</td>
      <td><strong>Semester / KKTP</strong></td>
      <td>: ${escapeHtml(classroom.semester)} / KKTP ${classroom.kktp}</td>
    </tr>
  </table>
  <table class="nilai">
    <thead>
      <tr>
        <th>No</th>
        <th>NISN</th>
        <th>Nama Siswa</th>
        <th>L/P</th>
        ${tpHeaders}
        <th>Sumatif</th>
        <th>Nilai Akhir</th>
        <th>Predikat</th>
        <th>Keterangan</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <p class="summary"><strong>Ringkasan Kelas:</strong> Rata-rata: ${stats.classAverage} &nbsp;|&nbsp; Tertinggi: ${stats.highestScore} &nbsp;|&nbsp; Terendah: ${stats.lowestScore} &nbsp;|&nbsp; Ketuntasan KKTP (${classroom.kktp}): ${stats.passedCount}/${stats.totalStudents} siswa (${stats.passRate}%)</p>
  <table class="ttd">
    <tr>
      <td>Mengetahui,<br/>Kepala Sekolah<br/><br/><br/><br/><span class="ttd-name">${escapeHtml(school.principalName || 'Kepala Sekolah')}</span><br/>NIP. ${escapeHtml(school.principalNip || '-')}</td>
      <td>${escapeHtml(formattedDate)}<br/>Guru Mata Pelajaran<br/><br/><br/><br/><span class="ttd-name">${escapeHtml(teacherInfo.name || '______________________')}</span><br/>NIP. ${escapeHtml(teacherInfo.nip || '-')}</td>
    </tr>
  </table>
</body>
</html>`;
}

export function downloadClassGradeListExcel(
  school: School,
  classroom: Classroom,
  filteredStudents: StudentRecord[],
  rombelLabel: string
): void {
  const rows = filteredStudents.map((s, idx) => {
    const avg = calculateStudentAverage(s, classroom.tpList);
    const pred = getGradePredicate(avg, classroom.kktp);
    const entry: Record<string, string | number> = {
      No: idx + 1,
      NISN: sanitizeSpreadsheetCell(s.nisn),
      'Nama Siswa': sanitizeSpreadsheetCell(s.name),
      'L/P': sanitizeSpreadsheetCell(s.gender || 'L'),
      'Kelas/Rombel': sanitizeSpreadsheetCell(s.rombel || rombelLabel),
    };
    classroom.tpList.forEach((tp) => {
      entry[`TP ${tp.code}`] = typeof s.scores[tp.id] === 'number' ? s.scores[tp.id] : 0;
    });
    entry['Sumatif'] = s.sumatif ?? 0;
    entry['Nilai Akhir'] = avg;
    entry['Predikat'] = pred.code;
    entry['Keterangan'] = avg >= classroom.kktp ? 'Tuntas' : 'Belum Tuntas';
    return entry;
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Daftar_Nilai');
  const slug = `${school.name}_${classroom.subject}_${rombelLabel}`
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .slice(0, 52);
  XLSX.writeFile(wb, `Daftar_Nilai_${slug}.xlsx`);
}

// ============================================================================
// WALI KELAS: PRINTABLE PER-STUDENT ALL-SUBJECTS GRADE REPORT (RAPOR / TRANSKRIP)
// ============================================================================

export interface StudentSubjectGradeRow {
  subject: string;
  kktp: number;
  score: number;
  predicate: 'A' | 'B' | 'C' | 'D';
  predicateLabel: string;
  passed: boolean;
  note: string;
  source: 'classroom' | 'wali_kelas';
}

export interface StudentExtracurricularRow {
  programId: string;
  name: string;
  category: string;
  grade: string;
  attendanceCount: number;
  note: string;
}

export interface StudentAllSubjectsReport {
  student: StudentRecord;
  subjects: StudentSubjectGradeRow[];
  extracurriculars: StudentExtracurricularRow[];
  totalScore: number;
  averageScore: number;
  passedCount: number;
  attendanceSummary: {
    H: number;
    S: number;
    I: number;
    A: number;
  };
}

function buildDefaultSubjectNote(subject: string, score: number, kktp: number): string {
  if (score >= 90) {
    return `Menunjukkan penguasaan sangat baik pada kompetensi mata pelajaran ${subject}.`;
  }
  if (score >= 80) {
    return `Menguasai kompetensi utama mata pelajaran ${subject} dengan baik.`;
  }
  if (score >= kktp) {
    return `Telah mencapai ketuntasan minimal (KKTP ${kktp}) pada mata pelajaran ${subject}.`;
  }
  return `Memerlukan pendampingan dan latihan tambahan untuk mencapai KKTP (${kktp}) pada ${subject}.`;
}

/**
 * Pure aggregator for Wali Kelas (SD 1-6 Multi-Mapel & SMP/SMA):
 * 1. Active subject + all saved multi-subject workspaces inside currentClassroom (Guru Kelas SD 1-6).
 * 2. Specialist Guru Mapel classrooms in the same school (e.g. PAI/Agama, PJOK/Olahraga) matched by NISN or name.
 * 3. Additional subjects recorded in student.extraSubjectScores.
 * 4. All school Extracurricular programs where the student is enrolled.
 */
export function buildStudentAllSubjectsReport(
  student: StudentRecord,
  currentClassroom: Classroom,
  schoolClassrooms: Classroom[] = [],
  schoolExtracurriculars: ExtracurricularProgram[] = []
): StudentAllSubjectsReport {
  const seenSubjects = new Set<string>();
  const subjects: StudentSubjectGradeRow[] = [];

  const targetNisn = student.nisn.trim();
  const targetName = student.name.trim().toLowerCase();

  // 1a. Active subject in currentClassroom
  const activeKey = currentClassroom.subject.trim().toLowerCase();
  if (activeKey) {
    const score = calculateStudentAverage(student, currentClassroom.tpList);
    const kktp = currentClassroom.kktp || 75;
    const pred = getGradePredicate(score, kktp);
    seenSubjects.add(activeKey);
    subjects.push({
      subject: currentClassroom.subject,
      kktp,
      score,
      predicate: pred.code,
      predicateLabel: pred.label,
      passed: score >= kktp,
      note:
        student.customDescription?.trim() ||
        buildDefaultSubjectNote(currentClassroom.subject, score, kktp),
      source: 'classroom',
    });
  }

  // 1b. Other subjects stored in currentClassroom.subjectWorkspaces (Guru Kelas SD Multi-Mapel)
  if (currentClassroom.subjectWorkspaces) {
    for (const ws of Object.values(currentClassroom.subjectWorkspaces)) {
      const cleanSubj = (ws.subject || '').trim();
      const key = cleanSubj.toLowerCase();
      if (!cleanSubj || seenSubjects.has(key)) continue;
      const saved = ws.studentScores?.[student.id];
      const tempStudent: StudentRecord = {
        ...student,
        scores: saved?.scores || {},
        sumatif: saved?.sumatif ?? 0,
      };
      const score = calculateStudentAverage(tempStudent, ws.tpList || []);
      const kktp = ws.kktp || currentClassroom.kktp || 75;
      const pred = getGradePredicate(score, kktp);
      seenSubjects.add(key);
      subjects.push({
        subject: cleanSubj,
        kktp,
        score,
        predicate: pred.code,
        predicateLabel: pred.label,
        passed: score >= kktp,
        note: saved?.customDescription?.trim() || buildDefaultSubjectNote(cleanSubj, score, kktp),
        source: 'classroom',
      });
    }
  }

  // 2. Other classrooms in the same school (e.g., Guru Mapel PAI/Agama, PJOK/Olahraga, etc.)
  const otherClassrooms = schoolClassrooms.filter(
    (c) => c.id !== currentClassroom.id && c.schoolId === currentClassroom.schoolId
  );

  for (const cls of otherClassrooms) {
    const subjKey = cls.subject.trim().toLowerCase();
    if (!subjKey || seenSubjects.has(subjKey)) continue;

    const matched = cls.students.find(
      (s) =>
        (targetNisn && s.nisn.trim() === targetNisn) ||
        s.name.trim().toLowerCase() === targetName
    );
    if (!matched) continue;

    const score = calculateStudentAverage(matched, cls.tpList);
    const kktp = cls.kktp || 75;
    const pred = getGradePredicate(score, kktp);
    seenSubjects.add(subjKey);
    subjects.push({
      subject: cls.subject,
      kktp,
      score,
      predicate: pred.code,
      predicateLabel: pred.label,
      passed: score >= kktp,
      note: matched.customDescription?.trim() || buildDefaultSubjectNote(cls.subject, score, kktp),
      source: 'classroom',
    });
  }

  // 3. Additional subjects recorded directly by Wali Kelas
  const extraMap = student.extraSubjectScores || {};
  for (const [subjName, entry] of Object.entries(extraMap)) {
    const cleanName = subjName.trim();
    const subjKey = cleanName.toLowerCase();
    if (!cleanName || seenSubjects.has(subjKey)) continue;
    const score = Math.max(0, Math.min(100, Math.round(Number(entry?.score) || 0)));
    const kktp = entry?.kktp ?? currentClassroom.kktp ?? 75;
    const pred = getGradePredicate(score, kktp);
    seenSubjects.add(subjKey);
    subjects.push({
      subject: cleanName,
      kktp,
      score,
      predicate: pred.code,
      predicateLabel: pred.label,
      passed: score >= kktp,
      note: entry?.note?.trim() || buildDefaultSubjectNote(cleanName, score, kktp),
      source: 'wali_kelas',
    });
  }

  // 4. School Extracurricular activities where this student is enrolled + imported/pulled eskul grades
  const extracurriculars: StudentExtracurricularRow[] = [];
  const seenEskul = new Set<string>();
  for (const prog of schoolExtracurriculars) {
    if (prog.schoolId !== currentClassroom.schoolId) continue;
    const member = prog.members.find(
      (m) =>
        (targetNisn && m.studentNisn.trim() === targetNisn) ||
        m.studentName.trim().toLowerCase() === targetName
    );
    if (!member) continue;
    seenEskul.add(prog.name.trim().toLowerCase());
    extracurriculars.push({
      programId: prog.id,
      name: prog.name,
      category: prog.category,
      grade: member.grade,
      attendanceCount: member.attendanceCount,
      note: member.note || `Mengikuti kegiatan ekstrakurikuler ${prog.name} dengan predikat ${member.grade}.`,
    });
  }
  for (const imp of student.importedExtracurriculars || []) {
    const cleanName = imp.name.trim();
    const key = cleanName.toLowerCase();
    if (!cleanName || seenEskul.has(key)) continue;
    seenEskul.add(key);
    extracurriculars.push({
      programId: `imp-${key}`,
      name: cleanName,
      category: 'Ekstrakurikuler',
      grade: imp.grade || 'Baik',
      attendanceCount: 0,
      note: imp.note || `Mengikuti kegiatan ekstrakurikuler ${cleanName} dengan predikat ${imp.grade || 'Baik'}.`,
    });
  }

  const totalScore = subjects.reduce((acc, item) => acc + item.score, 0);
  const averageScore =
    subjects.length > 0 ? Math.round((totalScore / subjects.length) * 10) / 10 : 0;
  const passedCount = subjects.filter((s) => s.passed).length;

  // Compute attendance totals from classroom.attendanceLog (or fallback to current attendance status)
  let H = 0;
  let S = 0;
  let I = 0;
  let A = 0;
  const log = currentClassroom.attendanceLog || {};
  for (const dayRec of Object.values(log)) {
    const st = dayRec[student.id];
    if (st === 'H') H += 1;
    else if (st === 'S') S += 1;
    else if (st === 'I') I += 1;
    else if (st === 'A') A += 1;
  }
  if (H + S + I + A === 0 && student.attendance && student.attendance !== 'BELUM') {
    if (student.attendance === 'H') H = 1;
    else if (student.attendance === 'S') S = 1;
    else if (student.attendance === 'I') I = 1;
    else if (student.attendance === 'A') A = 1;
  }

  return {
    student,
    subjects,
    extracurriculars,
    totalScore,
    averageScore,
    passedCount,
    attendanceSummary: { H, S, I, A },
  };
}

export function buildStudentReportCardWordHtml(
  school: School,
  classroom: Classroom,
  teacherInfo: { name: string; nip?: string },
  reports: StudentAllSubjectsReport[],
  rombelLabel: string
): string {
  const logoMarkup = isSafeLogoDataUrl(school.logoUrl)
    ? `<img src="${escapeHtml(school.logoUrl!)}" alt="Logo" style="width:60px;height:60px;object-fit:contain;" />`
    : DEFAULT_WORD_LOGO_SVG;

  const formattedDate = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const pagesHtml = reports
    .map((report, pageIdx) => {
      const stu = report.student;
      const ttl = [stu.birthPlace, stu.birthDate].filter(Boolean).join(', ') || '-';
      const rowsHtml = report.subjects
        .map(
          (row, idx) => `<tr>
            <td class="c">${idx + 1}</td>
            <td><strong>${escapeHtml(row.subject)}</strong></td>
            <td class="c">${row.kktp}</td>
            <td class="c"><strong>${row.score}</strong></td>
            <td class="c"><strong>${row.predicate}</strong></td>
            <td>${escapeHtml(row.note)}</td>
          </tr>`
        )
        .join('');

      const breakStyle = pageIdx < reports.length - 1 ? 'page-break-after: always;' : '';
      return `<div class="page" style="${breakStyle}">
        <table class="kop">
          <tr>
            <td class="kop-logo">${logoMarkup}</td>
            <td class="kop-txt">
              <h3>${escapeHtml(school.regencyHeader)}</h3>
              <h2>${escapeHtml(school.name)}</h2>
              <p>${escapeHtml(school.address)} · NPSN: ${escapeHtml(school.npsn)}</p>
            </td>
          </tr>
        </table>
        <div class="title">
          <h2>LAPORAN DAFTAR NILAI SISWA (SEMUA MATA PELAJARAN)</h2>
          <p>SEMESTER ${escapeHtml(classroom.semester.toUpperCase())} · TAHUN PELAJARAN ${escapeHtml(classroom.academicYear)}</p>
        </div>
        <table class="meta">
          <tr>
            <td width="20%"><strong>Nama Peserta Didik</strong></td>
            <td width="32%">: ${escapeHtml(stu.name)}</td>
            <td width="20%"><strong>Kelas / Rombel</strong></td>
            <td width="28%">: ${escapeHtml(stu.rombel || rombelLabel)} (${escapeHtml(classroom.fase)})</td>
          </tr>
          <tr>
            <td><strong>NISN / No. Induk</strong></td>
            <td>: ${escapeHtml(stu.nisn)} / ${escapeHtml(stu.indukNumber || '-')}</td>
            <td><strong>Semester</strong></td>
            <td>: ${escapeHtml(classroom.semester)}</td>
          </tr>
          <tr>
            <td><strong>Tempat, Tgl Lahir</strong></td>
            <td>: ${escapeHtml(ttl)}</td>
            <td><strong>Tahun Pelajaran</strong></td>
            <td>: ${escapeHtml(classroom.academicYear)}</td>
          </tr>
        </table>
        <table class="nilai">
          <thead>
            <tr>
              <th width="5%">No</th>
              <th width="27%">Mata Pelajaran</th>
              <th width="8%">KKTP</th>
              <th width="10%">Nilai Akhir</th>
              <th width="9%">Predikat</th>
              <th width="41%">Capaian Kompetensi / Keterangan</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
            <tr class="total-row">
              <td colspan="3" style="text-align:right;"><strong>Jumlah Nilai (${report.subjects.length} Mapel)</strong></td>
              <td class="c"><strong>${report.totalScore}</strong></td>
              <td colspan="2"><strong>Rata-rata: ${report.averageScore}</strong> (Tuntas: ${report.passedCount}/${report.subjects.length} Mapel)</td>
            </tr>
          </tbody>
        </table>
        ${
          report.extracurriculars.length > 0
            ? `<p style="margin:10px 0 4px;font-weight:bold;font-size:9pt;">KEGIATAN EKSTRAKURIKULER</p>
        <table class="nilai">
          <thead>
            <tr>
              <th width="5%">No</th>
              <th width="27%">Kegiatan Ekstrakurikuler</th>
              <th width="16%">Predikat</th>
              <th width="52%">Keterangan</th>
            </tr>
          </thead>
          <tbody>
            ${report.extracurriculars
              .map(
                (ex, idx) => `<tr>
                  <td class="c">${idx + 1}</td>
                  <td><strong>${escapeHtml(ex.name)}</strong> (${escapeHtml(ex.category)})</td>
                  <td class="c"><strong>${escapeHtml(ex.grade)}</strong></td>
                  <td>${escapeHtml(ex.note)}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`
            : ''
        }
        <table class="sub-box">
          <tr>
            <td width="45%">
              <strong>Rekapitulasi Kehadiran:</strong><br/>
              Hadir: ${report.attendanceSummary.H} hari &nbsp;|&nbsp; Sakit: ${report.attendanceSummary.S} hari<br/>
              Izin: ${report.attendanceSummary.I} hari &nbsp;|&nbsp; Tanpa Keterangan (Alpa): ${report.attendanceSummary.A} hari
            </td>
            <td width="55%">
              <strong>Sikap &amp; Catatan Wali Kelas (${escapeHtml(stu.attitude || 'Baik')}):</strong><br/>
              ${escapeHtml(stu.attitudeNote || 'Peserta didik menunjukkan perkembangan belajar dan sikap yang positif di kelas.')}
            </td>
          </tr>
        </table>
        <table class="ttd">
          <tr>
            <td>Mengetahui,<br/>Orang Tua / Wali<br/><br/><br/><br/><span class="ttd-name">${escapeHtml(stu.parentName || '______________________')}</span></td>
            <td>${escapeHtml(formattedDate)}<br/>Wali Kelas ${escapeHtml(stu.rombel || rombelLabel)}<br/><br/><br/><br/><span class="ttd-name">${escapeHtml(teacherInfo.name || '______________________')}</span><br/>NIP. ${escapeHtml(teacherInfo.nip || '-')}</td>
          </tr>
          <tr>
            <td colspan="2" style="padding-top:18px;">Mengetahui,<br/>Kepala Sekolah<br/><br/><br/><br/><span class="ttd-name">${escapeHtml(school.principalName || 'Kepala Sekolah')}</span><br/>NIP. ${escapeHtml(school.principalNip || '-')}</td>
          </tr>
        </table>
      </div>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="id">
<head>
<meta charset="utf-8" />
<title>Laporan Nilai Per Siswa — ${escapeHtml(rombelLabel)}</title>
<style>
  @page { size: A4 portrait; margin: 14mm; }
  body { font-family: 'Calibri', 'Arial', sans-serif; font-size: 9.5pt; color: #111; margin: 12px; }
  .kop { width: 100%; border-collapse: collapse; border-bottom: 3px double #000; margin-bottom: 12px; }
  .kop td { vertical-align: middle; padding-bottom: 6px; }
  .kop-logo { width: 72px; text-align: center; }
  .kop-txt { text-align: center; padding-right: 40px; }
  .kop-txt h3 { margin: 0; font-size: 10pt; text-transform: uppercase; }
  .kop-txt h2 { margin: 2px 0; font-size: 13.5pt; text-transform: uppercase; }
  .kop-txt p { margin: 1px 0; font-size: 8.5pt; color: #333; }
  .title { text-align: center; margin-bottom: 10px; }
  .title h2 { margin: 0; font-size: 11.5pt; text-transform: uppercase; }
  .title p { margin: 2px 0; font-size: 9pt; font-weight: bold; }
  .meta { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 9pt; }
  .meta td { padding: 2px 4px; }
  table.nilai { width: 100%; border-collapse: collapse; font-size: 8.8pt; }
  table.nilai th, table.nilai td { border: 1px solid #222; padding: 4px 6px; }
  table.nilai th { background: #eef4ec; text-align: center; }
  table.nilai td.c { text-align: center; }
  table.nilai tr.total-row td { background: #f8fafc; }
  table.sub-box { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 8.8pt; }
  table.sub-box td { border: 1px solid #444; padding: 6px 8px; vertical-align: top; }
  .ttd { width: 100%; margin-top: 22px; border-collapse: collapse; font-size: 9.5pt; }
  .ttd td { width: 50%; text-align: center; vertical-align: top; }
  .ttd-name { font-weight: bold; text-decoration: underline; }
</style>
</head>
<body>${pagesHtml}</body>
</html>`;
}

export function downloadStudentReportCardExcel(
  school: School,
  classroom: Classroom,
  report: StudentAllSubjectsReport
): void {
  const rows = report.subjects.map((row, idx) => ({
    No: idx + 1,
    'Mata Pelajaran': sanitizeSpreadsheetCell(row.subject),
    KKTP: row.kktp,
    'Nilai Akhir': row.score,
    Predikat: row.predicate,
    Status: row.passed ? 'Tuntas' : 'Belum Tuntas',
    'Capaian Kompetensi': sanitizeSpreadsheetCell(row.note),
  }));
  rows.push({
    No: report.subjects.length + 1,
    'Mata Pelajaran': 'RATA-RATA SEMUA MAPEL',
    KKTP: classroom.kktp,
    'Nilai Akhir': report.averageScore,
    Predikat: getGradePredicate(report.averageScore, classroom.kktp).code,
    Status: `${report.passedCount}/${report.subjects.length} Tuntas`,
    'Capaian Kompetensi': `Total Nilai: ${report.totalScore} | H:${report.attendanceSummary.H} S:${report.attendanceSummary.S} I:${report.attendanceSummary.I} A:${report.attendanceSummary.A}`,
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 30 },
    { wch: 8 },
    { wch: 12 },
    { wch: 10 },
    { wch: 15 },
    { wch: 48 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Nilai_Siswa');
  const slug = `${school.name}_${report.student.name}_${report.student.nisn}`
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .slice(0, 56);
  XLSX.writeFile(wb, `Nilai_Per_Siswa_${slug}.xlsx`);
}

// ============================================================================
// EKSTRAKURIKULER (ESKUL) WORD & EXCEL EXPORTS
// ============================================================================

export function buildExtracurricularWordHtml(
  school: School,
  program: ExtracurricularProgram
): string {
  const logoMarkup = isSafeLogoDataUrl(school.logoUrl)
    ? `<img src="${escapeHtml(school.logoUrl!)}" alt="Logo" style="width:60px;height:60px;object-fit:contain;" />`
    : DEFAULT_WORD_LOGO_SVG;

  const formattedDate = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const rowsHtml =
    program.members.length === 0
      ? `<tr><td colspan="7" class="c">Belum ada peserta terdaftar.</td></tr>`
      : program.members
          .map(
            (m, idx) => `<tr>
              <td class="c">${idx + 1}</td>
              <td><strong>${escapeHtml(m.studentName)}</strong><br/><span style="font-size:8pt;color:#555;">Kelas ${escapeHtml(m.rombel)}</span></td>
              <td class="c">${escapeHtml(m.studentNisn)}</td>
              <td class="c">${escapeHtml(m.studentNis || '-')}</td>
              <td class="c">${m.attendanceCount}x</td>
              <td class="c"><strong>${escapeHtml(m.grade)}</strong></td>
              <td>${escapeHtml(m.note)}</td>
            </tr>`
          )
          .join('');

  const curriculumHtml = program.curriculum
    ? `<div style="margin:10px 0 12px;border:1px solid #333;padding:8px 10px;background:#fafdf7;font-size:8.8pt;">
        <strong>PROGRAM &amp; KURIKULUM EKSTRAKURIKULER</strong><br/>
        <strong>Sasaran Jenjang:</strong> ${escapeHtml((program.targetGrades || []).join(', ') || 'Seluruh Jenjang Kelas')}<br/>
        <strong>Tujuan Pembinaan:</strong> ${escapeHtml(program.curriculum.objective || '-')}<br/>
        <strong>Target Kompetensi:</strong> ${escapeHtml(program.curriculum.targetCompetencies || '-')}<br/>
        <strong>Program Kerja Semester:</strong> ${escapeHtml(program.curriculum.semesterProgram || '-')}
      </div>`
    : '';

  const safePhotos = (program.photos || []).filter((p) => isSafeLogoDataUrl(p.dataUrl));
  const photosHtml =
    safePhotos.length > 0
      ? `<div style="margin-top:14px;">
          <p style="font-weight:bold;font-size:9.5pt;margin:0 0 6px;text-transform:uppercase;">DOKUMENTASI FOTO KEGIATAN</p>
          <table style="width:100%;border-collapse:collapse;">
            <tr>
              ${safePhotos
                .slice(0, 4)
                .map(
                  (p) => `<td style="width:50%;padding:6px;border:1px solid #ccc;text-align:center;vertical-align:top;">
                    <img src="${escapeHtml(p.dataUrl)}" alt="${escapeHtml(p.caption)}" style="max-width:220px;max-height:140px;object-fit:cover;" /><br/>
                    <span style="font-size:8pt;color:#333;"><strong>${escapeHtml(p.caption)}</strong> (${escapeHtml(p.date)})</span>
                  </td>`
                )
                .join('')}
            </tr>
          </table>
        </div>`
      : '';

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="id">
<head>
<meta charset="utf-8" />
<title>Daftar Nilai Ekstrakurikuler ${escapeHtml(program.name)}</title>
<style>
  @page { size: A4 portrait; margin: 14mm; }
  body { font-family: 'Calibri', 'Arial', sans-serif; font-size: 9.5pt; color: #111; margin: 14px; }
  .kop { width: 100%; border-collapse: collapse; border-bottom: 3px double #000; margin-bottom: 12px; }
  .kop td { vertical-align: middle; padding-bottom: 6px; }
  .kop-logo { width: 72px; text-align: center; }
  .kop-txt { text-align: center; padding-right: 40px; }
  .kop-txt h3 { margin: 0; font-size: 10pt; text-transform: uppercase; }
  .kop-txt h2 { margin: 2px 0; font-size: 13.5pt; text-transform: uppercase; }
  .kop-txt p { margin: 1px 0; font-size: 8.5pt; color: #333; }
  .title { text-align: center; margin-bottom: 10px; }
  .title h2 { margin: 0; font-size: 12pt; text-transform: uppercase; }
  .meta { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 9.5pt; }
  .meta td { padding: 2px 4px; }
  table.nilai { width: 100%; border-collapse: collapse; font-size: 9pt; }
  table.nilai th, table.nilai td { border: 1px solid #222; padding: 5px 6px; }
  table.nilai th { background: #eef4ec; text-align: center; }
  table.nilai td.c { text-align: center; }
  .ttd { width: 100%; margin-top: 28px; border-collapse: collapse; font-size: 9.5pt; }
  .ttd td { width: 50%; text-align: center; vertical-align: top; }
  .ttd-name { font-weight: bold; text-decoration: underline; }
</style>
</head>
<body>
  <table class="kop">
    <tr>
      <td class="kop-logo">${logoMarkup}</td>
      <td class="kop-txt">
        <h3>${escapeHtml(school.regencyHeader)}</h3>
        <h2>${escapeHtml(school.name)}</h2>
        <p>${escapeHtml(school.address)} · NPSN: ${escapeHtml(school.npsn)}</p>
      </td>
    </tr>
  </table>
  <div class="title">
    <h2>DAFTAR HADIR, PROGRAM &amp; NILAI EKSTRAKURIKULER</h2>
  </div>
  <table class="meta">
    <tr>
      <td width="22%"><strong>Nama Ekstrakurikuler</strong></td>
      <td width="28%">: ${escapeHtml(program.name)}</td>
      <td width="20%"><strong>Kategori</strong></td>
      <td width="30%">: ${escapeHtml(program.category)}</td>
    </tr>
    <tr>
      <td><strong>Pembina / Pelatih</strong></td>
      <td>: ${escapeHtml(program.coachName)}</td>
      <td><strong>Jadwal &amp; Lokasi</strong></td>
      <td>: ${escapeHtml(program.schedule)} (${escapeHtml(program.location)})</td>
    </tr>
    <tr>
      <td><strong>Semester / TA</strong></td>
      <td>: ${escapeHtml(school.semester)} / ${escapeHtml(school.academicYear)}</td>
      <td><strong>Jumlah Peserta</strong></td>
      <td>: ${program.members.length} Siswa</td>
    </tr>
  </table>
  ${curriculumHtml}
  <table class="nilai">
    <thead>
      <tr>
        <th width="5%">No</th>
        <th width="22%">Nama Siswa</th>
        <th width="13%">NISN</th>
        <th width="11%">NIS</th>
        <th width="8%">Hadir</th>
        <th width="13%">Nilai / Predikat</th>
        <th width="28%">Deskripsi Capaian</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  ${photosHtml}
  <table class="ttd">
    <tr>
      <td>Mengetahui,<br/>Kepala Sekolah<br/><br/><br/><br/><span class="ttd-name">${escapeHtml(school.principalName || 'Kepala Sekolah')}</span><br/>NIP. ${escapeHtml(school.principalNip || '-')}</td>
      <td>${escapeHtml(formattedDate)}<br/>Pembina Ekstrakurikuler<br/><br/><br/><br/><span class="ttd-name">${escapeHtml(program.coachName || '______________________')}</span><br/>NIP. ${escapeHtml(program.coachNip || '-')}</td>
    </tr>
  </table>
</body>
</html>`;
}

export function downloadExtracurricularExcel(
  school: School,
  program: ExtracurricularProgram
): void {
  downloadEskulGradeImportTemplate(
    school,
    program.name,
    program.members.map((m) => ({
      name: m.studentName,
      nisn: m.studentNisn,
      nis: m.studentNis || '',
      grade: m.grade,
      note: m.note,
    })),
    (program.targetGrades || []).join('-') || 'Semua_Kelas'
  );
}

// ============================================================================
// FORMAT IMPORT NILAI RAPOR MAPEL (IMAGE 1) & EKSTRAKURIKULER (IMAGE 2)
// ============================================================================

export interface ParsedSubjectGradeRow {
  nisn: string;
  name: string;
  nilaiRapor: number | null;
  tpScores: Record<string, number>;
  validasi: string;
}

export interface ParsedSubjectGradeImportResult {
  detectedSubject?: string;
  rows: ParsedSubjectGradeRow[];
}

/**
 * Downloads exact Excel template matching Image 1:
 * Row 1: FORMAT IMPORT NILAI RAPOR <MAPEL>, KELAS <ROMBEL>
 * Row 3-4: NO | NISN | NAMA SISWA | NILAI RAPOR | TINGKAT KETERCAPAIAN TP (TP.xxx...) | VALIDASI (NILAI)
 */
export function downloadSubjectGradeImportTemplate(
  school: School,
  classroom: Classroom,
  students: StudentRecord[],
  rombelLabel: string,
  overrideSubject?: string
): void {
  const subjectName = (overrideSubject || classroom.subject || 'MATA PELAJARAN').trim();
  const tpHeaders =
    classroom.tpList.length > 0
      ? classroom.tpList.map((tp) => {
          const cleanCode = tp.code.replace(/^TP\.?/i, '').trim();
          return `TP.${cleanCode}`;
        })
      : ['TP.1', 'TP.2', 'TP.3', 'TP.4', 'TP.5', 'TP.6'];

  const totalCols = 4 + tpHeaders.length + 1;
  const titleRow = new Array(totalCols).fill('');
  titleRow[0] = `FORMAT IMPORT NILAI RAPOR ${subjectName.toUpperCase()}, KELAS ${rombelLabel.toUpperCase()}`;

  const spacerRow = new Array(totalCols).fill('');

  const headerRow1 = ['NO', 'NISN', 'NAMA SISWA', 'NILAI RAPOR', 'TINGKAT KETERCAPAIAN TP'];
  for (let i = 1; i < tpHeaders.length; i++) headerRow1.push('');
  headerRow1.push('VALIDASI');

  const headerRow2 = ['', '', '', '', ...tpHeaders, 'NILAI'];

  const dataRows = students.map((stu, idx) => {
    const isSameSubject =
      subjectName.toLowerCase() === classroom.subject.trim().toLowerCase();
    const nilai = isSameSubject
      ? calculateStudentAverage(stu, classroom.tpList)
      : stu.extraSubjectScores?.[subjectName]?.score ?? '';
    const tpCells =
      classroom.tpList.length > 0
        ? classroom.tpList.map((tp) =>
            isSameSubject && typeof stu.scores[tp.id] === 'number' ? stu.scores[tp.id] : ''
          )
        : tpHeaders.map(() => '');
    const validasi = typeof nilai === 'number' && nilai > 0 ? 'VALID' : '';
    return [
      idx + 1,
      sanitizeSpreadsheetCell(stu.nisn),
      sanitizeSpreadsheetCell(stu.name.toUpperCase()),
      nilai,
      ...tpCells,
      validasi,
    ];
  });

  const aoa = [titleRow, spacerRow, headerRow1, headerRow2, ...dataRows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: Math.min(3, totalCols - 1) } },
    { s: { r: 2, c: 0 }, e: { r: 3, c: 0 } }, // NO
    { s: { r: 2, c: 1 }, e: { r: 3, c: 1 } }, // NISN
    { s: { r: 2, c: 2 }, e: { r: 3, c: 2 } }, // NAMA SISWA
    { s: { r: 2, c: 3 }, e: { r: 3, c: 3 } }, // NILAI RAPOR
    { s: { r: 2, c: 4 }, e: { r: 2, c: 4 + tpHeaders.length - 1 } }, // TINGKAT KETERCAPAIAN TP
  ];
  ws['!cols'] = [
    { wch: 5 },
    { wch: 15 },
    { wch: 30 },
    { wch: 13 },
    ...tpHeaders.map(() => ({ wch: 9 })),
    { wch: 12 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Import_Nilai_Rapor');
  const slug = `${school.name}_${subjectName}_${rombelLabel}`
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .slice(0, 52);
  XLSX.writeFile(wb, `Format_Import_Nilai_Rapor_${slug}.xlsx`);
}

/**
 * Pure parser for Image 1 Excel format (2-row grouped header or flat header).
 */
export function parseSubjectGradeImportRows(
  sheetRows: unknown[][],
  tpList: TpItem[] = []
): ParsedSubjectGradeImportResult {
  let detectedSubject: string | undefined;
  let headerIdx = -1;
  let subHeaderIdx = -1;

  for (let i = 0; i < Math.min(sheetRows.length, 10); i++) {
    const row = sheetRows[i] || [];
    const joined = row.map((c) => String(c ?? '').trim()).join(' ');
    if (!detectedSubject) {
      const m = joined.match(/FORMAT\s+IMPORT\s+NILAI\s+RAPOR\s+([^,]+)/i);
      if (m && m[1]) detectedSubject = m[1].trim();
    }
    const upperCells = row.map((c) => String(c ?? '').trim().toUpperCase());
    if (
      upperCells.some((c) => c === 'NISN' || c.includes('NAMA SISWA')) &&
      upperCells.some((c) => c.includes('NILAI'))
    ) {
      headerIdx = i;
      const nextRow = (sheetRows[i + 1] || []).map((c) => String(c ?? '').trim().toUpperCase());
      if (nextRow.some((c) => /^TP[\s._-]?/i.test(c) || c === 'NILAI')) {
        subHeaderIdx = i + 1;
      }
      break;
    }
  }

  if (headerIdx === -1) {
    return { detectedSubject, rows: [] };
  }

  const headerRow = (sheetRows[headerIdx] || []).map((c) => String(c ?? '').trim().toUpperCase());
  const subRow =
    subHeaderIdx !== -1
      ? (sheetRows[subHeaderIdx] || []).map((c) => String(c ?? '').trim())
      : [];

  const nisnCol = headerRow.findIndex((c) => c === 'NISN');
  const nameCol = headerRow.findIndex((c) => c.includes('NAMA'));
  const nilaiRaporCol = headerRow.findIndex(
    (c) => c.includes('NILAI RAPOR') || c === 'NILAI AKHIR' || c === 'NILAI'
  );
  const validasiCol = headerRow.findIndex((c) => c.includes('VALIDASI'));

  // Detect TP columns from subHeaderRow or headerRow
  const tpCols: Array<{ colIdx: number; tpKey: string }> = [];
  const colCount = Math.max(headerRow.length, subRow.length);
  for (let c = 0; c < colCount; c++) {
    if (c === nisnCol || c === nameCol || c === nilaiRaporCol || c === validasiCol) continue;
    const label = (subRow[c] || headerRow[c] || '').trim();
    if (/^TP[\s._-]?\w+/i.test(label)) {
      const normCode = label.replace(/^TP[\s._-]?/i, '').trim().toLowerCase();
      const matchedTp = tpList.find(
        (tp) =>
          tp.code.trim().toLowerCase() === normCode ||
          tp.id.trim().toLowerCase() === label.toLowerCase()
      );
      tpCols.push({ colIdx: c, tpKey: matchedTp ? matchedTp.id : label });
    }
  }

  const dataStart = subHeaderIdx !== -1 ? subHeaderIdx + 1 : headerIdx + 1;
  const parsed: ParsedSubjectGradeRow[] = [];

  for (let r = dataStart; r < sheetRows.length; r++) {
    const row = sheetRows[r] || [];
    const nisn = nisnCol >= 0 ? String(row[nisnCol] ?? '').trim() : '';
    const name = nameCol >= 0 ? String(row[nameCol] ?? '').trim() : '';
    if (!nisn && !name) continue;

    const rawScore = nilaiRaporCol >= 0 ? row[nilaiRaporCol] : '';
    const numScore =
      rawScore !== '' && rawScore != null && Number.isFinite(Number(rawScore))
        ? Math.max(0, Math.min(100, Math.round(Number(rawScore))))
        : null;

    const tpScores: Record<string, number> = {};
    for (const tc of tpCols) {
      const val = row[tc.colIdx];
      if (val !== '' && val != null && Number.isFinite(Number(val))) {
        tpScores[tc.tpKey] = Math.max(0, Math.min(100, Math.round(Number(val))));
      }
    }

    const computedFallback =
      numScore !== null
        ? numScore
        : Object.keys(tpScores).length > 0
          ? Math.round(
              Object.values(tpScores).reduce((a, b) => a + b, 0) / Object.keys(tpScores).length
            )
          : null;

    const validasi = validasiCol >= 0 ? String(row[validasiCol] ?? '').trim() : '';

    parsed.push({
      nisn,
      name,
      nilaiRapor: computedFallback,
      tpScores,
      validasi,
    });
  }

  return { detectedSubject, rows: parsed };
}

export interface ParsedEskulGradeRow {
  name: string;
  nisn: string;
  nis: string;
  eskulName: string;
  grade: 'Sangat Baik' | 'Baik' | 'Cukup' | 'Perlu Bimbingan';
  deskripsi: string;
}

export function normalizeEskulGradeValue(
  raw: unknown
): 'Sangat Baik' | 'Baik' | 'Cukup' | 'Perlu Bimbingan' {
  const txt = String(raw ?? '').trim().toLowerCase();
  if (!txt) return 'Baik';
  if (txt === 'a' || txt.includes('sangat baik') || txt === 'sb' || Number(txt) >= 90) {
    return 'Sangat Baik';
  }
  if (txt === 'b' || txt === 'baik' || (Number.isFinite(Number(txt)) && Number(txt) >= 80)) {
    return 'Baik';
  }
  if (txt === 'c' || txt.includes('cukup') || (Number.isFinite(Number(txt)) && Number(txt) >= 70)) {
    return 'Cukup';
  }
  if (txt === 'd' || txt.includes('perlu') || txt.includes('kurang') || Number(txt) > 0) {
    return 'Perlu Bimbingan';
  }
  return 'Baik';
}

/**
 * Downloads exact Excel template matching Image 2:
 * Row 1: FORMAT IMPORT NILAI EKSTRA KURIKULER KELAS <ROMBEL>
 * Row 3: NO | NAMA SISWA | NISN | NIS | NAMA EKSKUL | NILAI | DESKRIPSI
 */
export function downloadEskulGradeImportTemplate(
  school: School,
  eskulName: string,
  students: Array<{ name: string; nisn: string; nis?: string; grade?: string; note?: string }>,
  rombelLabel: string
): void {
  const titleRow = [
    `FORMAT IMPORT NILAI EKSTRA KURIKULER KELAS ${rombelLabel.toUpperCase()}`,
    '',
    '',
    '',
    '',
    '',
    '',
  ];
  const spacerRow = ['', '', '', '', '', '', ''];
  const headerRow = ['NO', 'NAMA SISWA', 'NISN', 'NIS', 'NAMA EKSKUL', 'NILAI', 'DESKRIPSI'];

  const dataRows = students.map((stu, idx) => [
    idx + 1,
    sanitizeSpreadsheetCell(stu.name.toUpperCase()),
    sanitizeSpreadsheetCell(stu.nisn),
    sanitizeSpreadsheetCell(stu.nis || ''),
    sanitizeSpreadsheetCell(eskulName),
    sanitizeSpreadsheetCell(stu.grade || ''),
    sanitizeSpreadsheetCell(stu.note || ''),
  ]);

  const ws = XLSX.utils.aoa_to_sheet([titleRow, spacerRow, headerRow, ...dataRows]);
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 4 } }];
  ws['!cols'] = [
    { wch: 5 },
    { wch: 28 },
    { wch: 15 },
    { wch: 14 },
    { wch: 20 },
    { wch: 14 },
    { wch: 46 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Nilai_Ekstrakurikuler');
  const slug = `${school.name}_${eskulName}_${rombelLabel}`
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .slice(0, 52);
  XLSX.writeFile(wb, `Format_Import_Nilai_Eskul_${slug}.xlsx`);
}

/**
 * Pure parser for Image 2 Excel format:
 * NO | NAMA SISWA | NISN | NIS | NAMA EKSKUL | NILAI | DESKRIPSI
 */
export function parseEskulGradeImportRows(sheetRows: unknown[][]): ParsedEskulGradeRow[] {
  let headerIdx = -1;
  for (let i = 0; i < Math.min(sheetRows.length, 10); i++) {
    const upper = (sheetRows[i] || []).map((c) => String(c ?? '').trim().toUpperCase());
    if (
      upper.some((c) => c.includes('NAMA SISWA')) &&
      upper.some((c) => c.includes('EKSKUL') || c.includes('ESKUL') || c === 'NILAI')
    ) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return [];

  const header = (sheetRows[headerIdx] || []).map((c) => String(c ?? '').trim().toUpperCase());
  const nameCol = header.findIndex((c) => c.includes('NAMA SISWA'));
  const nisnCol = header.findIndex((c) => c === 'NISN');
  const nisCol = header.findIndex((c) => c === 'NIS' || c.includes('INDUK'));
  const eskulCol = header.findIndex((c) => c.includes('EKSKUL') || c.includes('ESKUL'));
  const nilaiCol = header.findIndex((c) => c === 'NILAI' || c.includes('PREDIKAT'));
  const descCol = header.findIndex((c) => c.includes('DESKRIPSI') || c.includes('KETERANGAN') || c.includes('CATATAN'));

  const result: ParsedEskulGradeRow[] = [];
  for (let r = headerIdx + 1; r < sheetRows.length; r++) {
    const row = sheetRows[r] || [];
    const name = nameCol >= 0 ? String(row[nameCol] ?? '').trim() : '';
    const nisn = nisnCol >= 0 ? String(row[nisnCol] ?? '').trim() : '';
    if (!name && !nisn) continue;
    const nis = nisCol >= 0 ? String(row[nisCol] ?? '').trim() : '';
    const eskulName = eskulCol >= 0 ? String(row[eskulCol] ?? '').trim() : '';
    const rawGrade = nilaiCol >= 0 ? row[nilaiCol] : '';
    const deskripsi = descCol >= 0 ? String(row[descCol] ?? '').trim() : '';
    result.push({
      name,
      nisn,
      nis,
      eskulName: eskulName || 'Ekstrakurikuler',
      grade: normalizeEskulGradeValue(rawGrade),
      deskripsi,
    });
  }
  return result;
}

// ============================================================================
// WALI KELAS: TARIK NILAI GURU MAPEL & ESKUL + LEGER NILAI TERPADU
// ============================================================================

export interface PullExternalGradesResult {
  updatedClassroom: Classroom;
  pulledSubjectsCount: number;
  pulledEskulCount: number;
  pulledSubjectsList: string[];
  affectedStudentsCount: number;
}

/**
 * Pure aggregator: pulls live subject grades from all same-school Guru Mapel classrooms
 * and live extracurricular grades from all same-school Guru Eskul programs into the
 * Wali Kelas classroom's student records (matched by NISN or lowercase full name).
 */
export function pullExternalGradesIntoClassroom(
  waliClassroom: Classroom,
  schoolClassrooms: Classroom[],
  schoolExtracurriculars: ExtracurricularProgram[]
): PullExternalGradesResult {
  const otherClassrooms = schoolClassrooms.filter(
    (c) => c.id !== waliClassroom.id && c.schoolId === waliClassroom.schoolId
  );
  const sameSchoolEskuls = schoolExtracurriculars.filter(
    (e) => e.schoolId === waliClassroom.schoolId
  );

  const pulledSubjectSet = new Set<string>();
  let pulledEskulCount = 0;
  let affectedStudentsCount = 0;

  const updatedStudents = waliClassroom.students.map((stu) => {
    const targetNisn = stu.nisn.trim();
    const targetName = stu.name.trim().toLowerCase();

    const nextExtraScores = { ...(stu.extraSubjectScores || {}) };
    let stuTouched = false;

    for (const cls of otherClassrooms) {
      const subjName = cls.subject.trim();
      if (!subjName || subjName.toLowerCase() === waliClassroom.subject.trim().toLowerCase()) {
        continue;
      }
      const matched = cls.students.find(
        (s) =>
          (targetNisn && s.nisn.trim() === targetNisn) ||
          s.name.trim().toLowerCase() === targetName
      );
      if (!matched) continue;
      const score = calculateStudentAverage(matched, cls.tpList);
      nextExtraScores[subjName] = {
        score,
        kktp: cls.kktp || waliClassroom.kktp || 75,
        note: matched.customDescription?.trim() || nextExtraScores[subjName]?.note,
      };
      pulledSubjectSet.add(subjName);
      stuTouched = true;
    }

    const existingEskuls = [...(stu.importedExtracurriculars || [])];
    for (const prog of sameSchoolEskuls) {
      const member = prog.members.find(
        (m) =>
          (targetNisn && m.studentNisn.trim() === targetNisn) ||
          m.studentName.trim().toLowerCase() === targetName
      );
      if (!member) continue;
      const idx = existingEskuls.findIndex(
        (e) => e.name.trim().toLowerCase() === prog.name.trim().toLowerCase()
      );
      const entry = {
        name: prog.name,
        grade: member.grade,
        note: member.note || `Mengikuti ekstrakurikuler ${prog.name} (${member.grade}).`,
      };
      if (idx >= 0) existingEskuls[idx] = entry;
      else existingEskuls.push(entry);
      pulledEskulCount += 1;
      stuTouched = true;
    }

    if (stuTouched) affectedStudentsCount += 1;
    return {
      ...stu,
      extraSubjectScores: nextExtraScores,
      importedExtracurriculars: existingEskuls,
    };
  });

  return {
    updatedClassroom: {
      ...waliClassroom,
      students: updatedStudents,
    },
    pulledSubjectsCount: pulledSubjectSet.size,
    pulledEskulCount,
    pulledSubjectsList: Array.from(pulledSubjectSet),
    affectedStudentsCount,
  };
}

export interface WaliKelasLegerRow {
  order: number;
  student: StudentRecord;
  scoresBySubject: Record<string, number | null>;
  totalScore: number;
  averageScore: number;
  rank: number;
  extracurriculars: Array<{ name: string; grade: string; note: string }>;
}

export interface WaliKelasLegerModel {
  subjectColumns: string[];
  rows: WaliKelasLegerRow[];
  classAveragesBySubject: Record<string, number>;
  overallAverage: number;
}

/**
 * Pure builder for the Wali Kelas Leger Nilai table combining all subjects + extracurriculars
 * and computing total score, average, and 1-based class ranking.
 */
export function buildWaliKelasLegerModel(
  waliClassroom: Classroom,
  schoolClassrooms: Classroom[],
  schoolExtracurriculars: ExtracurricularProgram[],
  filteredStudents: StudentRecord[]
): WaliKelasLegerModel {
  const reports = filteredStudents.map((stu) =>
    buildStudentAllSubjectsReport(stu, waliClassroom, schoolClassrooms, schoolExtracurriculars)
  );

  const subjectColumns: string[] = [];
  const seenSubj = new Set<string>();
  const addSubj = (name: string) => {
    const clean = name.trim();
    const key = clean.toLowerCase();
    if (!clean || seenSubj.has(key)) return;
    seenSubj.add(key);
    subjectColumns.push(clean);
  };

  if (waliClassroom.subject) addSubj(waliClassroom.subject);
  for (const r of reports) {
    for (const s of r.subjects) addSubj(s.subject);
  }

  const rawRows: WaliKelasLegerRow[] = reports.map((r, idx) => {
    const scoresBySubject: Record<string, number | null> = {};
    for (const col of subjectColumns) {
      const found = r.subjects.find(
        (s) => s.subject.trim().toLowerCase() === col.trim().toLowerCase()
      );
      scoresBySubject[col] = found ? found.score : null;
    }
    return {
      order: idx + 1,
      student: r.student,
      scoresBySubject,
      totalScore: r.totalScore,
      averageScore: r.averageScore,
      rank: 1,
      extracurriculars: r.extracurriculars.map((e) => ({
        name: e.name,
        grade: e.grade,
        note: e.note,
      })),
    };
  });

  // Compute class ranking (descending by averageScore, then totalScore)
  const sortedAvgs = [...rawRows]
    .map((r) => ({ id: r.student.id, avg: r.averageScore, total: r.totalScore }))
    .sort((a, b) => b.avg - a.avg || b.total - a.total);
  const rankById = new Map<string, number>();
  sortedAvgs.forEach((item, idx) => {
    if (idx > 0 && item.avg === sortedAvgs[idx - 1].avg && item.total === sortedAvgs[idx - 1].total) {
      rankById.set(item.id, rankById.get(sortedAvgs[idx - 1].id) || idx + 1);
    } else {
      rankById.set(item.id, idx + 1);
    }
  });

  const rows = rawRows.map((r) => ({
    ...r,
    rank: rankById.get(r.student.id) || r.order,
  }));

  const classAveragesBySubject: Record<string, number> = {};
  for (const col of subjectColumns) {
    const vals = rows
      .map((r) => r.scoresBySubject[col])
      .filter((v): v is number => typeof v === 'number');
    classAveragesBySubject[col] =
      vals.length > 0 ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : 0;
  }

  const overallAverage =
    rows.length > 0
      ? Math.round((rows.reduce((acc, r) => acc + r.averageScore, 0) / rows.length) * 10) / 10
      : 0;

  return {
    subjectColumns,
    rows,
    classAveragesBySubject,
    overallAverage,
  };
}

export function downloadWaliKelasLegerExcel(
  school: School,
  waliClassroom: Classroom,
  leger: WaliKelasLegerModel,
  rombelLabel: string
): void {
  const header = [
    'NO',
    'NISN',
    'NAMA SISWA',
    'L/P',
    ...leger.subjectColumns.map((s) => s.toUpperCase()),
    'JUMLAH',
    'RATA-RATA',
    'PERINGKAT',
    'EKSTRAKURIKULER',
  ];

  const dataRows = leger.rows.map((row) => [
    row.order,
    sanitizeSpreadsheetCell(row.student.nisn),
    sanitizeSpreadsheetCell(row.student.name),
    row.student.gender || 'L',
    ...leger.subjectColumns.map((col) => row.scoresBySubject[col] ?? ''),
    row.totalScore,
    row.averageScore,
    row.rank,
    sanitizeSpreadsheetCell(
      row.extracurriculars.map((e) => `${e.name} (${e.grade})`).join('; ') || '-'
    ),
  ]);

  const avgRow = [
    '',
    '',
    'RATA-RATA KELAS',
    '',
    ...leger.subjectColumns.map((col) => leger.classAveragesBySubject[col] ?? ''),
    '',
    leger.overallAverage,
    '',
    '',
  ];

  const ws = XLSX.utils.aoa_to_sheet([
    [`LEGER NILAI WALI KELAS ${rombelLabel.toUpperCase()} — ${school.name.toUpperCase()}`],
    [`SEMESTER ${waliClassroom.semester.toUpperCase()} · TAHUN PELAJARAN ${waliClassroom.academicYear}`],
    [],
    header,
    ...dataRows,
    avgRow,
  ]);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 14 },
    { wch: 24 },
    { wch: 5 },
    ...leger.subjectColumns.map(() => ({ wch: 11 })),
    { wch: 9 },
    { wch: 10 },
    { wch: 10 },
    { wch: 36 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Leger_Nilai_Wali');
  const slug = `${school.name}_${rombelLabel}`.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 52);
  XLSX.writeFile(wb, `Leger_Nilai_Wali_Kelas_${slug}.xlsx`);
}

export function buildWaliKelasLegerWordHtml(
  school: School,
  waliClassroom: Classroom,
  teacherInfo: { name: string; nip?: string },
  leger: WaliKelasLegerModel,
  rombelLabel: string
): string {
  const logoMarkup = isSafeLogoDataUrl(school.logoUrl)
    ? `<img src="${escapeHtml(school.logoUrl!)}" alt="Logo" style="width:54px;height:54px;object-fit:contain;" />`
    : DEFAULT_WORD_LOGO_SVG;

  const formattedDate = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const subjHeaders = leger.subjectColumns
    .map((s) => `<th style="font-size:7.5pt;">${escapeHtml(s)}</th>`)
    .join('');

  const bodyRows = leger.rows
    .map((row) => {
      const cells = leger.subjectColumns
        .map((col) => `<td class="c">${row.scoresBySubject[col] ?? '-'}</td>`)
        .join('');
      const eskulTxt =
        row.extracurriculars.map((e) => `${e.name} (${e.grade})`).join(', ') || '-';
      return `<tr>
        <td class="c">${row.order}</td>
        <td class="c">${escapeHtml(row.student.nisn)}</td>
        <td><strong>${escapeHtml(row.student.name)}</strong></td>
        <td class="c">${escapeHtml(row.student.gender || 'L')}</td>
        ${cells}
        <td class="c"><strong>${row.totalScore}</strong></td>
        <td class="c"><strong>${row.averageScore}</strong></td>
        <td class="c"><strong>${row.rank}</strong></td>
        <td style="font-size:7.5pt;">${escapeHtml(eskulTxt)}</td>
      </tr>`;
    })
    .join('');

  const avgCells = leger.subjectColumns
    .map((col) => `<td class="c"><strong>${leger.classAveragesBySubject[col] ?? '-'}</strong></td>`)
    .join('');

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="id">
<head>
<meta charset="utf-8" />
<title>Leger Nilai Wali Kelas ${escapeHtml(rombelLabel)}</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  body { font-family: 'Calibri', 'Arial', sans-serif; font-size: 8.5pt; color: #111; margin: 8px; }
  .kop { width: 100%; border-collapse: collapse; border-bottom: 3px double #000; margin-bottom: 10px; }
  .kop td { vertical-align: middle; padding-bottom: 5px; }
  .kop-logo { width: 64px; text-align: center; }
  .kop-txt { text-align: center; padding-right: 40px; }
  .kop-txt h3 { margin: 0; font-size: 9.5pt; text-transform: uppercase; }
  .kop-txt h2 { margin: 2px 0; font-size: 13pt; text-transform: uppercase; }
  .kop-txt p { margin: 1px 0; font-size: 8pt; color: #333; }
  .title { text-align: center; margin-bottom: 8px; }
  .title h2 { margin: 0; font-size: 11pt; text-transform: uppercase; }
  table.leger { width: 100%; border-collapse: collapse; font-size: 8pt; }
  table.leger th, table.leger td { border: 1px solid #222; padding: 3px 4px; }
  table.leger th { background: #eef4ec; text-align: center; }
  table.leger td.c { text-align: center; }
  .ttd { width: 100%; margin-top: 22px; border-collapse: collapse; font-size: 9pt; }
  .ttd td { width: 50%; text-align: center; vertical-align: top; }
  .ttd-name { font-weight: bold; text-decoration: underline; }
</style>
</head>
<body>
  <table class="kop">
    <tr>
      <td class="kop-logo">${logoMarkup}</td>
      <td class="kop-txt">
        <h3>${escapeHtml(school.regencyHeader)}</h3>
        <h2>${escapeHtml(school.name)}</h2>
        <p>${escapeHtml(school.address)} · NPSN: ${escapeHtml(school.npsn)}</p>
      </td>
    </tr>
  </table>
  <div class="title">
    <h2>LEGER NILAI WALI KELAS — KELAS ${escapeHtml(rombelLabel.toUpperCase())} (${escapeHtml(waliClassroom.fase)})</h2>
    <p style="margin:2px 0;">SEMESTER ${escapeHtml(waliClassroom.semester.toUpperCase())} · TAHUN PELAJARAN ${escapeHtml(waliClassroom.academicYear)}</p>
  </div>
  <table class="leger">
    <thead>
      <tr>
        <th width="3%">No</th>
        <th width="9%">NISN</th>
        <th width="16%">Nama Siswa</th>
        <th width="3%">L/P</th>
        ${subjHeaders}
        <th width="5%">Jml</th>
        <th width="5%">Rata</th>
        <th width="4%">Rank</th>
        <th width="16%">Ekstrakurikuler</th>
      </tr>
    </thead>
    <tbody>
      ${bodyRows}
      <tr style="background:#f8fafc;">
        <td colspan="4" style="text-align:right;"><strong>RATA-RATA KELAS</strong></td>
        ${avgCells}
        <td class="c">-</td>
        <td class="c"><strong>${leger.overallAverage}</strong></td>
        <td colspan="2"></td>
      </tr>
    </tbody>
  </table>
  <table class="ttd">
    <tr>
      <td>Mengetahui,<br/>Kepala Sekolah<br/><br/><br/><br/><span class="ttd-name">${escapeHtml(school.principalName || 'Kepala Sekolah')}</span><br/>NIP. ${escapeHtml(school.principalNip || '-')}</td>
      <td>${escapeHtml(formattedDate)}<br/>Wali Kelas ${escapeHtml(rombelLabel)}<br/><br/><br/><br/><span class="ttd-name">${escapeHtml(teacherInfo.name || '______________________')}</span><br/>NIP. ${escapeHtml(teacherInfo.nip || '-')}</td>
    </tr>
  </table>
</body>
</html>`;
}

// ============================================================================
// MASTER DATA SISWA SEKOLAH (SINGLE SOURCE OF TRUTH DARI WALI KELAS)
// ============================================================================

export interface SchoolMasterStudent {
  nisn: string;
  indukNumber: string;
  name: string;
  gender: 'L' | 'P';
  birthPlace: string;
  birthDate: string;
  address: string;
  fatherName: string;
  motherName: string;
  parentName: string;
  parentPhone: string;
  rombel: string;
  gradeLevel: string;
  sourceClassroomId: string;
  sourceIsWaliKelas: boolean;
}

export interface SchoolMasterRosterResult {
  students: SchoolMasterStudent[];
  rombelList: string[];
  studentsByRombel: Record<string, SchoolMasterStudent[]>;
}

/**
 * Collects a deduplicated school-wide Master Student Roster across all classrooms
 * in the same school, strictly prioritizing Wali Kelas (guru_kelas) classrooms as
 * the authoritative source of student biodata.
 */
export function buildSchoolMasterStudentRoster(
  schoolClassrooms: Classroom[],
  excludeClassroomId?: string
): SchoolMasterRosterResult {
  // Prioritize Wali Kelas (guru_kelas) classrooms first so their biodata always wins
  const orderedClassrooms = [...schoolClassrooms]
    .filter((c) => c.id !== excludeClassroomId)
    .sort((a, b) => {
      const aWali = a.teacherType === 'guru_kelas' ? 0 : 1;
      const bWali = b.teacherType === 'guru_kelas' ? 0 : 1;
      if (aWali !== bWali) return aWali - bWali;
      return b.students.length - a.students.length;
    });

  const byKey = new Map<string, SchoolMasterStudent>();

  for (const cls of orderedClassrooms) {
    const isWali = cls.teacherType === 'guru_kelas';
    for (const stu of cls.students) {
      const nisnKey = stu.nisn.trim();
      const nameKey = stu.name.trim().toLowerCase();
      const key = nisnKey || nameKey;
      if (!key) continue;

      const existing = byKey.get(key);
      if (existing && existing.sourceIsWaliKelas && !isWali) {
        continue;
      }

      if (!existing) {
        byKey.set(key, {
          nisn: nisnKey,
          indukNumber: stu.indukNumber || '',
          name: stu.name.trim(),
          gender: stu.gender || 'L',
          birthPlace: stu.birthPlace || '',
          birthDate: stu.birthDate || '',
          address: stu.address || '',
          fatherName: stu.fatherName || '',
          motherName: stu.motherName || '',
          parentName: stu.parentName || '',
          parentPhone: stu.parentPhone || '',
          rombel: stu.rombel || cls.activeRombel,
          gradeLevel: cls.gradeLevel,
          sourceClassroomId: cls.id,
          sourceIsWaliKelas: isWali,
        });
      } else {
        // Fill any missing biodata fields cleanly
        byKey.set(key, {
          ...existing,
          indukNumber: existing.indukNumber || stu.indukNumber || '',
          birthPlace: existing.birthPlace || stu.birthPlace || '',
          birthDate: existing.birthDate || stu.birthDate || '',
          address: existing.address || stu.address || '',
          fatherName: existing.fatherName || stu.fatherName || '',
          motherName: existing.motherName || stu.motherName || '',
          parentName: existing.parentName || stu.parentName || '',
          parentPhone: existing.parentPhone || stu.parentPhone || '',
        });
      }
    }
  }

  const students = Array.from(byKey.values()).sort(
    (a, b) => a.rombel.localeCompare(b.rombel) || a.name.localeCompare(b.name)
  );
  const studentsByRombel: Record<string, SchoolMasterStudent[]> = {};
  for (const stu of students) {
    if (!studentsByRombel[stu.rombel]) studentsByRombel[stu.rombel] = [];
    studentsByRombel[stu.rombel].push(stu);
  }
  const rombelList = Object.keys(studentsByRombel).sort();

  return { students, rombelList, studentsByRombel };
}

export interface SyncMasterStudentsResult {
  updatedClassroom: Classroom;
  addedCount: number;
  updatedCount: number;
  syncedRombels: string[];
}

/**
 * Pulls students from the School Master Roster (Wali Kelas) into a Guru Mapel classroom
 * for the requested rombels (or all school rombels), preserving existing subject scores
 * and attendance logs while keeping biodata 100% in sync without manual re-entry.
 */
export function syncStudentsFromSchoolMaster(
  targetClassroom: Classroom,
  schoolClassrooms: Classroom[],
  selectedRombels?: string[]
): SyncMasterStudentsResult {
  const sameSchool = schoolClassrooms.filter((c) => c.schoolId === targetClassroom.schoolId);
  const master = buildSchoolMasterStudentRoster(sameSchool, targetClassroom.id);

  const filterAll =
    !selectedRombels || selectedRombels.length === 0 || selectedRombels.includes('ALL');
  const rombelFilterSet = new Set(
    (selectedRombels || []).map((r) => r.trim().toLowerCase())
  );

  const candidates = filterAll
    ? master.students
    : master.students.filter((m) => rombelFilterSet.has(m.rombel.trim().toLowerCase()));

  let addedCount = 0;
  let updatedCount = 0;
  const syncedRombelSet = new Set<string>();
  const nextStudents = targetClassroom.students.map((s) => ({ ...s }));

  for (const m of candidates) {
    syncedRombelSet.add(m.rombel);
    const idx = nextStudents.findIndex(
      (s) =>
        (m.nisn && s.nisn.trim() === m.nisn) ||
        s.name.trim().toLowerCase() === m.name.toLowerCase()
    );

    if (idx >= 0) {
      const prev = nextStudents[idx];
      nextStudents[idx] = {
        ...prev,
        name: m.name,
        nisn: m.nisn || prev.nisn,
        indukNumber: m.indukNumber || prev.indukNumber,
        gender: m.gender || prev.gender,
        birthPlace: m.birthPlace || prev.birthPlace,
        birthDate: m.birthDate || prev.birthDate,
        address: m.address || prev.address,
        fatherName: m.fatherName || prev.fatherName,
        motherName: m.motherName || prev.motherName,
        parentName: m.parentName || prev.parentName,
        parentPhone: m.parentPhone || prev.parentPhone,
        rombel: m.rombel || prev.rombel,
      };
      updatedCount += 1;
    } else {
      nextStudents.push({
        id: `stu-sync-${m.nisn || Date.now()}-${addedCount}`,
        name: m.name,
        nisn: m.nisn,
        indukNumber: m.indukNumber,
        gender: m.gender,
        birthPlace: m.birthPlace,
        birthDate: m.birthDate,
        address: m.address,
        fatherName: m.fatherName,
        motherName: m.motherName,
        parentName: m.parentName,
        parentPhone: m.parentPhone,
        rombel: m.rombel,
        scores: Object.fromEntries(targetClassroom.tpList.map((tp) => [tp.id, 0])),
        sumatif: 0,
        attendance: 'BELUM',
        attendanceMethod: 'belum',
        attitude: 'Baik',
      });
      addedCount += 1;
    }
  }

  const mergedRombels = Array.from(
    new Set([...targetClassroom.rombelList, ...Array.from(syncedRombelSet)])
  );

  return {
    updatedClassroom: {
      ...targetClassroom,
      rombelList: mergedRombels.length > 0 ? mergedRombels : targetClassroom.rombelList,
      activeRombel:
        targetClassroom.students.length === 0 && mergedRombels.length > 0
          ? Array.from(syncedRombelSet)[0] || mergedRombels[0]
          : targetClassroom.activeRombel,
      students: nextStudents,
    },
    addedCount,
    updatedCount,
    syncedRombels: Array.from(syncedRombelSet),
  };
}

/**
 * Propagates student biodata edits/additions from a Wali Kelas classroom across all
 * same-school Guru Mapel classrooms (for matching rombels or existing students) and
 * same-school Guru Eskul member records, never overwriting each teacher's own scores.
 */
export function propagateWaliKelasBiodataToSchool(
  updatedWaliClassroom: Classroom,
  allClassrooms: Classroom[],
  allExtracurriculars: ExtracurricularProgram[]
): {
  classrooms: Classroom[];
  extracurriculars: ExtracurricularProgram[];
} {
  const waliByKey = new Map<string, StudentRecord>();
  for (const stu of updatedWaliClassroom.students) {
    const k = (stu.nisn.trim() || stu.name.trim().toLowerCase());
    if (k) waliByKey.set(k, stu);
  }

  const nextClassrooms = allClassrooms.map((cls) => {
    if (cls.id === updatedWaliClassroom.id) return updatedWaliClassroom;
    if (cls.schoolId !== updatedWaliClassroom.schoolId) return cls;
    if (cls.teacherType === 'guru_kelas') return cls; // Don't clobber another Wali Kelas's own class

    const clsRombelSet = new Set(cls.rombelList.map((r) => r.trim().toLowerCase()));
    const updatedStudents = cls.students.map((stu) => {
      const k = stu.nisn.trim() || stu.name.trim().toLowerCase();
      const master = waliByKey.get(k);
      if (!master) return stu;
      return {
        ...stu,
        name: master.name,
        nisn: master.nisn || stu.nisn,
        indukNumber: master.indukNumber || stu.indukNumber,
        gender: master.gender || stu.gender,
        birthPlace: master.birthPlace || stu.birthPlace,
        birthDate: master.birthDate || stu.birthDate,
        address: master.address || stu.address,
        fatherName: master.fatherName || stu.fatherName,
        motherName: master.motherName || stu.motherName,
        parentName: master.parentName || stu.parentName,
        parentPhone: master.parentPhone || stu.parentPhone,
        rombel: master.rombel || stu.rombel,
      };
    });

    // Auto-append new students from Wali Kelas whose rombel belongs to this Guru Mapel classroom
    const existingKeys = new Set(
      updatedStudents.map((s) => s.nisn.trim() || s.name.trim().toLowerCase())
    );
    let appended = 0;
    for (const master of updatedWaliClassroom.students) {
      const k = master.nisn.trim() || master.name.trim().toLowerCase();
      if (!k || existingKeys.has(k)) continue;
      if (!clsRombelSet.has((master.rombel || '').trim().toLowerCase())) continue;
      existingKeys.add(k);
      updatedStudents.push({
        id: `stu-prop-${master.nisn || Date.now()}-${appended++}`,
        name: master.name,
        nisn: master.nisn,
        indukNumber: master.indukNumber,
        gender: master.gender,
        birthPlace: master.birthPlace,
        birthDate: master.birthDate,
        address: master.address,
        fatherName: master.fatherName,
        motherName: master.motherName,
        parentName: master.parentName,
        parentPhone: master.parentPhone,
        rombel: master.rombel,
        scores: Object.fromEntries(cls.tpList.map((tp) => [tp.id, 0])),
        sumatif: 0,
        attendance: 'BELUM',
        attendanceMethod: 'belum',
        attitude: 'Baik',
      });
    }

    return { ...cls, students: updatedStudents };
  });

  const nextExtracurriculars = allExtracurriculars.map((prog) => {
    if (prog.schoolId !== updatedWaliClassroom.schoolId) return prog;
    return {
      ...prog,
      members: prog.members.map((m) => {
        const k = m.studentNisn.trim() || m.studentName.trim().toLowerCase();
        const master = waliByKey.get(k);
        if (!master) return m;
        return {
          ...m,
          studentName: master.name,
          studentNis: master.indukNumber || m.studentNis,
          rombel: master.rombel || m.rombel,
        };
      }),
    };
  });

  return {
    classrooms: nextClassrooms,
    extracurriculars: nextExtracurriculars,
  };
}

/**
 * Switches a classroom's active rombel from a dropdown selector (used primarily by Guru Mapel
 * scroll-entry per class): automatically pulls any students in that rombel from the school's
 * Master Wali Kelas roster while preserving all existing grades and attendance logs across classes.
 */
export function selectSchoolRombelForClassroom(
  classroom: Classroom,
  schoolClassrooms: Classroom[],
  targetRombel: string
): {
  updatedClassroom: Classroom;
  addedCount: number;
  updatedCount: number;
} {
  const cleanRombel = targetRombel.trim();
  if (!cleanRombel) {
    return { updatedClassroom: classroom, addedCount: 0, updatedCount: 0 };
  }

  const synced = syncStudentsFromSchoolMaster(classroom, schoolClassrooms, [cleanRombel]);
  const mergedRombels = Array.from(
    new Set([...synced.updatedClassroom.rombelList, cleanRombel])
  );

  return {
    updatedClassroom: {
      ...synced.updatedClassroom,
      rombelList: mergedRombels,
      activeRombel: cleanRombel,
    },
    addedCount: synced.addedCount,
    updatedCount: synced.updatedCount,
  };
}





