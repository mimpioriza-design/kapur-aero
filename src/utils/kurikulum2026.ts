import type {
  Classroom,
  EducationLevel,
  ExtracurricularCategory,
  JabatanKey,
  SubjectWorkspaceData,
  TeacherAssignmentType,
  TpItem,
  UserRole,
} from '../types';

export const KURIKULUM_REGULATION_LABEL =
  'Permendikdasmen No. 13 Tahun 2025 & SK Kepala BSKAP No. 046/H/KR/2025 (TA 2026/2027)';

export interface JabatanKeySpec {
  jabatan: JabatanKey;
  role: UserRole;
  teacherType?: TeacherAssignmentType;
  description: string;
}

export const JABATAN_KEY_OPTIONS: JabatanKeySpec[] = [
  {
    jabatan: 'Kepala Sekolah',
    role: 'kepala_sekolah',
    description: 'Monitoring sekolah, supervisi guru, dan unduh seluruh laporan administrasi.',
  },
  {
    jabatan: 'Wali Kelas',
    role: 'guru',
    teacherType: 'guru_kelas',
    description: 'Guru Kelas / Wali Kelas multi-mapel, absensi QR, WA wali, dan Leger Nilai terpadu.',
  },
  {
    jabatan: 'Guru Mapel',
    role: 'guru',
    teacherType: 'guru_mapel',
    description: 'Guru Mata Pelajaran (PAI, PJOK, Mapel SMP/SMA), CBT khusus PR & Ulangan Harian, dan input nilai mapel.',
  },
  {
    jabatan: 'Guru Eskul',
    role: 'guru',
    teacherType: 'guru_eskul',
    description: 'Pembina Ekstrakurikuler (tanpa CBT): program/kurikulum eskul, absensi lintas jenjang, penilaian & foto kegiatan.',
  },
  {
    jabatan: 'Siswa',
    role: 'siswa',
    description: 'Portal siswa untuk mengerjakan PR/Ulangan CBT dan memantau riwayat nilai.',
  },
];

export function resolveJabatanMapping(jabatan: JabatanKey): {
  role: UserRole;
  teacherType?: TeacherAssignmentType;
} {
  const found = JABATAN_KEY_OPTIONS.find((item) => item.jabatan === jabatan);
  if (found) {
    return { role: found.role, teacherType: found.teacherType };
  }
  return { role: 'guru', teacherType: 'guru_mapel' };
}

export function inferJabatanFromProfile(
  role: UserRole,
  teacherType?: TeacherAssignmentType,
  subject?: string
): JabatanKey | 'Admin' {
  if (role === 'admin') return 'Admin';
  if (role === 'kepala_sekolah') return 'Kepala Sekolah';
  if (role === 'siswa') return 'Siswa';
  if (teacherType === 'guru_eskul') return 'Guru Eskul';
  if (teacherType === 'guru_kelas') return 'Wali Kelas';
  if (teacherType === 'guru_mapel') return 'Guru Mapel';
  const low = (subject || '').toLowerCase();
  if (low.includes('eskul') || low.includes('ekstrakurikuler') || low.includes('pembina')) {
    return 'Guru Eskul';
  }
  if (low.includes('wali kelas') || low.includes('guru kelas')) {
    return 'Wali Kelas';
  }
  return 'Guru Mapel';
}

export interface GradeOptionSpec {
  gradeLevel: string;
  label: string;
  jenjang: 'SD' | 'SMP' | 'SMA/SMK';
  fase: 'Fase A' | 'Fase B' | 'Fase C' | 'Fase D' | 'Fase E' | 'Fase F';
}

export const GRADE_LEVEL_OPTIONS: GradeOptionSpec[] = [
  { gradeLevel: 'I', label: 'Kelas I SD (Fase A)', jenjang: 'SD', fase: 'Fase A' },
  { gradeLevel: 'II', label: 'Kelas II SD (Fase A)', jenjang: 'SD', fase: 'Fase A' },
  { gradeLevel: 'III', label: 'Kelas III SD (Fase B)', jenjang: 'SD', fase: 'Fase B' },
  { gradeLevel: 'IV', label: 'Kelas IV SD (Fase B)', jenjang: 'SD', fase: 'Fase B' },
  { gradeLevel: 'V', label: 'Kelas V SD (Fase C)', jenjang: 'SD', fase: 'Fase C' },
  { gradeLevel: 'VI', label: 'Kelas VI SD (Fase C)', jenjang: 'SD', fase: 'Fase C' },
  { gradeLevel: 'VII', label: 'Kelas VII SMP (Fase D)', jenjang: 'SMP', fase: 'Fase D' },
  { gradeLevel: 'VIII', label: 'Kelas VIII SMP (Fase D)', jenjang: 'SMP', fase: 'Fase D' },
  { gradeLevel: 'IX', label: 'Kelas IX SMP (Fase D)', jenjang: 'SMP', fase: 'Fase D' },
  { gradeLevel: 'X', label: 'Kelas X SMA/SMK (Fase E)', jenjang: 'SMA/SMK', fase: 'Fase E' },
  { gradeLevel: 'XI', label: 'Kelas XI SMA/SMK (Fase F)', jenjang: 'SMA/SMK', fase: 'Fase F' },
  { gradeLevel: 'XII', label: 'Kelas XII SMA/SMK (Fase F)', jenjang: 'SMA/SMK', fase: 'Fase F' },
];

export interface EducationLevelSpec {
  level: EducationLevel;
  label: string;
  shortLabel: string;
  gradeRangeLabel: string;
  faseLabel: string;
}

export const EDUCATION_LEVEL_OPTIONS: EducationLevelSpec[] = [
  {
    level: 'SD',
    label: 'SD / MI (Sekolah Dasar)',
    shortLabel: 'SD / MI',
    gradeRangeLabel: 'Kelas I – VI',
    faseLabel: 'Fase A, B, C',
  },
  {
    level: 'SMP',
    label: 'SMP / MTs (Sekolah Menengah Pertama)',
    shortLabel: 'SMP / MTs',
    gradeRangeLabel: 'Kelas VII – IX',
    faseLabel: 'Fase D',
  },
  {
    level: 'SMA',
    label: 'SMA / MA (Sekolah Menengah Atas)',
    shortLabel: 'SMA / MA',
    gradeRangeLabel: 'Kelas X – XII',
    faseLabel: 'Fase E, F',
  },
  {
    level: 'SMK',
    label: 'SMK / MAK (Sekolah Menengah Kejuruan)',
    shortLabel: 'SMK / MAK',
    gradeRangeLabel: 'Kelas X – XII',
    faseLabel: 'Fase E, F',
  },
];

export function inferEducationLevelFromName(nameOrCode?: string): EducationLevel {
  const upper = (nameOrCode || '').trim().toUpperCase();
  if (/\b(SMK|SMKN|SMKS|MAK)\b/.test(upper)) return 'SMK';
  if (/\b(SMA|SMAN|SMAS|MA)\b/.test(upper)) return 'SMA';
  if (/\b(SD|SDN|SDS|SDI|SDIT|MI|MIN|MIS)\b/.test(upper)) return 'SD';
  if (/\b(SMP|SMPN|SMPS|MTs|MTS|MTSN)\b/.test(upper)) return 'SMP';
  if (upper.includes('SMK')) return 'SMK';
  if (upper.includes('SMA')) return 'SMA';
  if (upper.includes('SD')) return 'SD';
  return 'SMP';
}

export function getGradeOptionsByEducationLevel(
  level?: EducationLevel,
  includeGradeLevel?: string
): GradeOptionSpec[] {
  if (!level) return GRADE_LEVEL_OPTIONS;
  const targetJenjang: GradeOptionSpec['jenjang'] =
    level === 'SD' ? 'SD' : level === 'SMP' ? 'SMP' : 'SMA/SMK';
  const filtered = GRADE_LEVEL_OPTIONS.filter((opt) => opt.jenjang === targetJenjang);
  if (includeGradeLevel && !filtered.some((opt) => opt.gradeLevel === includeGradeLevel)) {
    const extra = GRADE_LEVEL_OPTIONS.find((opt) => opt.gradeLevel === includeGradeLevel);
    if (extra) return [...filtered, extra];
  }
  return filtered;
}

export function getGradeLevelsByEducationLevel(level?: EducationLevel): string[] {
  return getGradeOptionsByEducationLevel(level).map((opt) => opt.gradeLevel);
}

export function getDefaultGradeForEducationLevel(level?: EducationLevel): {
  gradeLevel: string;
  fase: 'Fase A' | 'Fase B' | 'Fase C' | 'Fase D' | 'Fase E' | 'Fase F';
  defaultTeacherType: TeacherAssignmentType;
} {
  if (level === 'SD') {
    return { gradeLevel: 'IV', fase: 'Fase B', defaultTeacherType: 'guru_kelas' };
  }
  if (level === 'SMA' || level === 'SMK') {
    return { gradeLevel: 'X', fase: 'Fase E', defaultTeacherType: 'guru_mapel' };
  }
  return { gradeLevel: 'VII', fase: 'Fase D', defaultTeacherType: 'guru_mapel' };
}

export const SPECIALIST_SD_SUBJECTS = [
  'Pendidikan Agama & Budi Pekerti',
  'PJOK (Olahraga)',
] as const;

export const EXTRACURRICULAR_CATEGORIES: ExtracurricularCategory[] = [
  'Kepramukaan',
  'Olahraga',
  'Seni & Budaya',
  'Keagamaan',
  'Sains & Teknologi',
  'Kesehatan & Sosial',
  'Bahasa & Literasi',
];

export const DEFAULT_EXTRACURRICULAR_CATALOG: Array<{
  name: string;
  category: ExtracurricularCategory;
  defaultSchedule: string;
  defaultLocation: string;
  defaultDescription: string;
}> = [
  {
    name: 'Pramuka',
    category: 'Kepramukaan',
    defaultSchedule: 'Sabtu, 14.00 - 16.00 WIB',
    defaultLocation: 'Lapangan Utama Sekolah',
    defaultDescription: 'Pembinaan kemandirian, kepemimpinan, tali-temali, dan karakter kepanduan.',
  },
  {
    name: 'Futsal & Sepak Bola',
    category: 'Olahraga',
    defaultSchedule: 'Selasa & Kamis, 15.00 - 16.30 WIB',
    defaultLocation: 'Lapangan Olahraga',
    defaultDescription: 'Latihan teknik dasar menggiring, operan, kerja sama tim, dan sportivitas.',
  },
  {
    name: 'Pencak Silat',
    category: 'Olahraga',
    defaultSchedule: 'Rabu, 15.00 - 16.30 WIB',
    defaultLocation: 'Aula Serbaguna',
    defaultDescription: 'Pelatihan jurus dasar, bela diri tradisional, kebugaran, dan disiplin diri.',
  },
  {
    name: 'Seni Tari & Karawitan',
    category: 'Seni & Budaya',
    defaultSchedule: 'Jumat, 14.00 - 15.30 WIB',
    defaultLocation: 'Ruang Seni & Budaya',
    defaultDescription: 'Eksplorasi gerak tari nusantara, ekspresi budaya daerah, dan pementasan.',
  },
  {
    name: 'Drumband & Paduan Suara',
    category: 'Seni & Budaya',
    defaultSchedule: 'Kamis, 14.30 - 16.00 WIB',
    defaultLocation: 'Ruang Musik / Halaman',
    defaultDescription: 'Latihan vokal, harmoni, ritme instrumen perkusi, dan penampilan upacara.',
  },
  {
    name: 'Tahfidz & Rohis (PAI)',
    category: 'Keagamaan',
    defaultSchedule: 'Jumat, 13.30 - 15.00 WIB',
    defaultLocation: 'Mushola Sekolah',
    defaultDescription: 'Bimbingan tahsin, hafalan juz amma, kaligrafi, dan akhlak mulia.',
  },
  {
    name: 'PMR & Dokter Kecil (UKS)',
    category: 'Kesehatan & Sosial',
    defaultSchedule: 'Rabu, 14.00 - 15.30 WIB',
    defaultLocation: 'Ruang UKS',
    defaultDescription: 'Pertolongan pertama dasar, perilaku hidup bersih sehat, dan kepedulian sosial.',
  },
  {
    name: 'Koding, Robotika & Sains Club',
    category: 'Sains & Teknologi',
    defaultSchedule: 'Senin, 14.30 - 16.00 WIB',
    defaultLocation: 'Lab Komputer / Sains',
    defaultDescription: 'Berpikir komputasional, proyek eksperimen IPA, dan pemrograman visual dasar.',
  },
  {
    name: 'English Club & Literasi',
    category: 'Bahasa & Literasi',
    defaultSchedule: 'Selasa, 14.00 - 15.30 WIB',
    defaultLocation: 'Perpustakaan Sekolah',
    defaultDescription: 'Percakapan Bahasa Inggris aktif, storytelling, dan mading jurnalistik siswa.',
  },
];

/**
 * Resolves the official Kurikulum Merdeka (Permendikdasmen 13/2025) Fase from grade level.
 */
export function resolveFaseFromGradeLevel(
  gradeLevel: string
): 'Fase A' | 'Fase B' | 'Fase C' | 'Fase D' | 'Fase E' | 'Fase F' {
  const clean = (gradeLevel || '').trim().toUpperCase().replace(/^KELAS\s+/, '');
  if (clean === 'I' || clean === 'II' || clean === '1' || clean === '2') return 'Fase A';
  if (clean === 'III' || clean === 'IV' || clean === '3' || clean === '4') return 'Fase B';
  if (clean === 'V' || clean === 'VI' || clean === '5' || clean === '6') return 'Fase C';
  if (clean === 'VII' || clean === 'VIII' || clean === 'IX' || clean === '7' || clean === '8' || clean === '9') {
    return 'Fase D';
  }
  if (clean === 'X' || clean === '10') return 'Fase E';
  if (clean === 'XI' || clean === 'XII' || clean === '11' || clean === '12') return 'Fase F';
  return 'Fase D';
}

export function isSdFase(fase: string): boolean {
  return fase === 'Fase A' || fase === 'Fase B' || fase === 'Fase C';
}

/**
 * Official subjects taught by SD Homeroom Teachers (Wali Kelas / Guru Kelas 1-6)
 * per Permendikdasmen No. 13 Tahun 2025 & SK BSKAP 046/H/KR/2025.
 * Note: PAI/Agama and PJOK are taught by Guru Mapel SD and synced automatically into the student report.
 */
export function getHomeroomSubjectsByFase(fase: string): string[] {
  if (fase === 'Fase A') {
    return [
      'Pendidikan Pancasila',
      'Bahasa Indonesia',
      'Matematika',
      'Seni dan Budaya',
      'Muatan Lokal',
    ];
  }
  if (fase === 'Fase B') {
    return [
      'Pendidikan Pancasila',
      'Bahasa Indonesia',
      'Matematika',
      'IPAS',
      'Bahasa Inggris',
      'Seni dan Budaya',
      'Muatan Lokal',
    ];
  }
  if (fase === 'Fase C') {
    return [
      'Pendidikan Pancasila',
      'Bahasa Indonesia',
      'Matematika',
      'IPAS',
      'Bahasa Inggris',
      'Seni dan Budaya',
      'Koding & Kecerdasan Artifisial (KA)',
      'Muatan Lokal',
    ];
  }
  return ['Matematika'];
}

export interface OfficialCpPreset {
  cpText: string;
  tpList: TpItem[];
}

function makeSlug(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 20);
}

/**
 * Provides authentic official CP & starter TP list aligned with
 * Permendikdasmen No. 13 Tahun 2025 & SK Kepala BSKAP No. 046/H/KR/2025 (TA 2026/2027).
 */
export function getOfficialCpPreset(subject: string, fase: string, gradeLevel = ''): OfficialCpPreset {
  const s = (subject || '').trim().toLowerCase();
  const f = fase || resolveFaseFromGradeLevel(gradeLevel);
  const codePrefix =
    gradeLevel && /^[0-9]+$/.test(gradeLevel.trim())
      ? gradeLevel.trim()
      : f === 'Fase A'
        ? '1'
        : f === 'Fase B'
          ? '4'
          : f === 'Fase C'
            ? '5'
            : f === 'Fase D'
              ? '7'
              : f === 'Fase E'
                ? '10'
                : '11';
  const idPrefix = `tp-${makeSlug(f)}-${makeSlug(subject)}`;

  if (s.includes('matematika')) {
    if (f === 'Fase A') {
      return {
        cpText:
          'Pada akhir Fase A (SK BSKAP 046/H/KR/2025), peserta didik menunjukkan pemahaman dan memiliki intuisi bilangan (number sense) pada bilangan cacah sampai 100, melakukan operasi penjumlahan dan pengurangan menggunakan benda konkret, mengenal pecahan setengah dan seperempat, membandingkan panjang/berat/waktu, serta mengenal bangun datar dan bangun ruang sederhana.',
        tpList: [
          { id: `${idPrefix}-1`, code: `${codePrefix}.1`, title: 'Bilangan cacah sampai 100', jp: 12, summary: 'Membaca, menulis, mengurutkan, dan menentukan nilai tempat bilangan cacah hingga 100.' },
          { id: `${idPrefix}-2`, code: `${codePrefix}.2`, title: 'Penjumlahan & pengurangan konkret', jp: 12, summary: 'Menyelesaikan penjumlahan dan pengurangan sampai 20–100 dengan benda nyata.' },
          { id: `${idPrefix}-3`, code: `${codePrefix}.3`, title: 'Pengukuran & bangun datar sederhana', jp: 10, summary: 'Membandingkan panjang/berat serta mengenali segitiga, segi empat, dan lingkaran.' },
        ],
      };
    }
    if (f === 'Fase B') {
      return {
        cpText:
          'Pada akhir Fase B (SK BSKAP 046/H/KR/2025), peserta didik menunjukkan pemahaman bilangan cacah sampai 10.000, melakukan operasi hitung perkalian dan pembagian, mengenal pecahan senilai serta desimal persepuluhan/perseratusan, mengukur luas dan volume dengan satuan baku, serta mendeskripsikan ciri berbagai bangun datar dan piktogram data.',
        tpList: [
          { id: `${idPrefix}-1`, code: `${codePrefix}.1`, title: 'Bilangan cacah sampai 10.000', jp: 12, summary: 'Menguraikan nilai tempat, membandingkan, dan melakukan operasi hitung hingga 10.000.' },
          { id: `${idPrefix}-2`, code: `${codePrefix}.2`, title: 'Pecahan senilai & desimal', jp: 10, summary: 'Menentukan pecahan senilai dan menghubungkan pecahan dengan desimal sederhana.' },
          { id: `${idPrefix}-3`, code: `${codePrefix}.3`, title: 'Luas, keliling & penyajian data', jp: 10, summary: 'Mengukur luas satuan baku serta membaca diagram batang dan piktogram.' },
        ],
      };
    }
    if (f === 'Fase C') {
      return {
        cpText:
          'Pada akhir Fase C (SK BSKAP 046/H/KR/2025), peserta didik menunjukkan pemahaman bilangan cacah sampai 1.000.000, operasi hitung pecahan, desimal, dan persen, menyelesaikan masalah KPK/FPB dan rasio sederhana, menghitung keliling/luas gabungan bangun datar dan volume kubus/balok, serta menganalisis data tabel dan diagram.',
        tpList: [
          { id: `${idPrefix}-1`, code: `${codePrefix}.1`, title: 'Bilangan sampai 1.000.000 & KPK/FPB', jp: 12, summary: 'Menyelesaikan operasi hitung bilangan besar serta masalah kontekstual KPK dan FPB.' },
          { id: `${idPrefix}-2`, code: `${codePrefix}.2`, title: 'Operasi pecahan, desimal & rasio', jp: 12, summary: 'Menghitung operasi campuran pecahan-desimal serta perbandingan rasio sederhana.' },
          { id: `${idPrefix}-3`, code: `${codePrefix}.3`, title: 'Geometri ruang & analisis data', jp: 10, summary: 'Menghitung luas bangun gabungan, volume kubus/balok, dan menafsirkan diagram.' },
        ],
      };
    }
  }

  if (s.includes('pancasila') || s.includes('ppkn')) {
    return {
      cpText: `Pada akhir ${f} (SK BSKAP 046/H/KR/2025), peserta didik mengenal dan meneladani nilai-nilai Pancasila dalam kehidupan sehari-hari, memahami aturan/norma serta hak dan kewajiban di lingkungan keluarga, sekolah, dan masyarakat, menghargai keberagaman identitas dalam bingkai Bhinneka Tunggal Ika, serta menunjukkan sikap cinta tanah air dan gotong royong.`,
      tpList: [
        { id: `${idPrefix}-1`, code: `${codePrefix}.1`, title: 'Penerapan nilai-nilai Pancasila', jp: 10, summary: 'Menunjukkan sikap dan perilaku sesuai makna sila-sila Pancasila di sekolah dan rumah.' },
        { id: `${idPrefix}-2`, code: `${codePrefix}.2`, title: 'Aturan, hak, dan kewajiban', jp: 8, summary: 'Mengidentifikasi serta melaksanakan aturan, hak, dan kewajiban secara bertanggung jawab.' },
        { id: `${idPrefix}-3`, code: `${codePrefix}.3`, title: 'Keberagaman & Bhinneka Tunggal Ika', jp: 10, summary: 'Menghargai keragaman budaya, suku, dan bahasa melalui gotong royong.' },
      ],
    };
  }

  if (s.includes('bahasa indonesia')) {
    return {
      cpText: `Pada akhir ${f} (SK BSKAP 046/H/KR/2025), peserta didik memiliki kemampuan berbahasa untuk berkomunikasi dan bernalar sesuai tujuan serta konteks sosial-budaya melalui keterampilan menyimak, membaca dan memirsa teks fiksi/informasional, berbicara dan mempresentasikan gagasan secara santun, serta menulis teks narasi, deskripsi, dan eksposisi sederhana dengan kaidah ejaan yang tepat.`,
      tpList: [
        { id: `${idPrefix}-1`, code: `${codePrefix}.1`, title: 'Menyimak & memahami ide pokok teks', jp: 12, summary: 'Menemukan informasi tersurat dan gagasan utama dari teks aural maupun bacaan.' },
        { id: `${idPrefix}-2`, code: `${codePrefix}.2`, title: 'Berbicara & berdiskusi santun', jp: 10, summary: 'Menyampaikan pendapat dan mempresentasikan isi bacaan dengan lafal dan intonasi jelas.' },
        { id: `${idPrefix}-3`, code: `${codePrefix}.3`, title: 'Menulis teks narasi & deskripsi', jp: 12, summary: 'Menulis paragraf runtut dengan penggunaan huruf kapital, tanda baca, dan kosakata baku.' },
      ],
    };
  }

  if (s.includes('ipas')) {
    return {
      cpText: `Pada akhir ${f} (SK BSKAP 046/H/KR/2025), peserta didik memahami keterkaitan fenomena alam dan sosial di sekitar melalui keterampilan proses inkuiri ilmiah (mengamati, mempertanyakan, merencanakan penyelidikan, menganalisis data, dan mengomunikasikan), mencakup makhluk hidup dan ekosistem, wujud zat dan energi, gaya dan gerak, serta keragaman geografis, sejarah, dan kegiatan ekonomi masyarakat Indonesia.`,
      tpList: [
        { id: `${idPrefix}-1`, code: `${codePrefix}.1`, title: 'Makhluk hidup, ekosistem & pelestarian', jp: 12, summary: 'Menganalisis hubungan antarkomponen ekosistem dan upaya menjaga keseimbangan alam.' },
        { id: `${idPrefix}-2`, code: `${codePrefix}.2`, title: 'Perubahan wujud zat, gaya & energi', jp: 12, summary: 'Melakukan percobaan sederhana tentang perubahan wujud zat, gaya, dan sumber energi.' },
        { id: `${idPrefix}-3`, code: `${codePrefix}.3`, title: 'Keragaman wilayah, budaya & ekonomi', jp: 10, summary: 'Mendeskripsikan peta wilayah setempat, warisan budaya, dan kegiatan ekonomi masyarakat.' },
      ],
    };
  }

  if (s.includes('seni')) {
    return {
      cpText: `Pada akhir ${f} (SK BSKAP 046/H/KR/2025), peserta didik mampu mengalami, merefleksikan, berpikir artistik, dan menciptakan karya seni (rupa/musik/tari/teater) yang ekspresif berdasarkan pengamatan lingkungan dan budaya lokal, serta mengapresiasi karya seni diri sendiri dan teman secara positif.`,
      tpList: [
        { id: `${idPrefix}-1`, code: `${codePrefix}.1`, title: 'Eksplorasi unsur seni & budaya lokal', jp: 8, summary: 'Mengidentifikasi unsur garis, warna, ritme, atau gerak dalam karya seni Nusantara.' },
        { id: `${idPrefix}-2`, code: `${codePrefix}.2`, title: 'Berkarya seni kreatif & pameran kelas', jp: 10, summary: 'Membuat karya seni rupa/musik/tari sederhana dan mempresentasikannya dengan percaya diri.' },
      ],
    };
  }

  if (s.includes('agama') || s.includes('pai')) {
    return {
      cpText: `Pada akhir ${f} (SK BSKAP 046/H/KR/2025), peserta didik memahami pokok-pokok ajaran agama, membaca dan meneladani kitab suci, mengamalkan ibadah harian secara tertib, membiasakan akhlak mulia terhadap sesama dan lingkungan, serta mengenal kisah keteladanan tokoh agama dalam kehidupan sehari-hari.`,
      tpList: [
        { id: `${idPrefix}-1`, code: `${codePrefix}.1`, title: 'Literasi kitab suci & pemahaman iman', jp: 10, summary: 'Membaca, menghafal, dan memahami pesan pokok ayat/ajaran iman sesuai jenjang.' },
        { id: `${idPrefix}-2`, code: `${codePrefix}.2`, title: 'Praktik ibadah & akhlak mulia', jp: 10, summary: 'Mempraktikkan tata cara ibadah harian serta perilaku jujur, hormat, dan toleran.' },
      ],
    };
  }

  if (s.includes('pjok') || s.includes('olahraga')) {
    return {
      cpText: `Pada akhir ${f} (SK BSKAP 046/H/KR/2025), peserta didik mempraktikkan variasi dan kombinasi pola gerak dasar lokomotor, non-lokomotor, dan manipulatif dalam permainan olahraga, menjaga kebugaran jasmani dan pola hidup sehat, serta menunjukkan perilaku sportif, kerja sama tim, dan tanggung jawab keselamatan.`,
      tpList: [
        { id: `${idPrefix}-1`, code: `${codePrefix}.1`, title: 'Pola gerak dasar & permainan bola', jp: 10, summary: 'Mempraktikkan variasi gerak lokomotor dan manipulatif dalam permainan beregu secara sportif.' },
        { id: `${idPrefix}-2`, code: `${codePrefix}.2`, title: 'Kebugaran jasmani & pola hidup sehat', jp: 8, summary: 'Menerapkan latihan kebugaran sederhana, pemanasan benar, dan kebersihan diri.' },
      ],
    };
  }

  if (s.includes('koding') || s.includes('informatika')) {
    return {
      cpText: `Pada akhir ${f} (SK BSKAP 046/H/KR/2025), peserta didik menerapkan berpikir komputasional (dekomposisi, pengenalan pola, abstraksi, dan algoritma) untuk memecahkan masalah sehari-hari, membuat program visual/blok sederhana, serta memanfaatkan teknologi digital dan kecerdasan artifisial secara aman, kritis, dan beretika.`,
      tpList: [
        { id: `${idPrefix}-1`, code: `${codePrefix}.1`, title: 'Berpikir komputasional & algoritma', jp: 8, summary: 'Menyusun langkah logis dan pola pemecahan masalah melalui aktivitas unplugged dan blok.' },
        { id: `${idPrefix}-2`, code: `${codePrefix}.2`, title: 'Literasi digital & etika AI aman', jp: 8, summary: 'Memahami keamanan data pribadi serta pemanfaatan kecerdasan artifisial secara bijak.' },
      ],
    };
  }

  if (s.includes('inggris')) {
    return {
      cpText: `Pada akhir ${f} (SK BSKAP 046/H/KR/2025), peserta didik menggunakan Bahasa Inggris sederhana untuk berinteraksi dalam situasi sosial dan kelas yang familiar melalui keterampilan menyimak-berbicara, membaca-memirsa teks visual singkat, serta menulis kosakata dan kalimat sederhana.`,
      tpList: [
        { id: `${idPrefix}-1`, code: `${codePrefix}.1`, title: 'Daily expressions & classroom interaction', jp: 8, summary: 'Menggunakan ungkapan sapaan, perkenalan, dan instruksi kelas dalam Bahasa Inggris.' },
        { id: `${idPrefix}-2`, code: `${codePrefix}.2`, title: 'Short visual texts & simple sentences', jp: 8, summary: 'Memahami bacaan bergambar pendek dan menulis kalimat deskripsi sederhana.' },
      ],
    };
  }

  return {
    cpText: `Pada akhir ${f} (${KURIKULUM_REGULATION_LABEL}), peserta didik menguasai konsep inti, keterampilan proses, dan penerapan kontekstual pada mata pelajaran ${subject} secara mandiri, bernalar kritis, kreatif, dan berkarakter Profil Pelajar Pancasila.`,
    tpList: [
      { id: `${idPrefix}-1`, code: `${codePrefix}.1`, title: `Konsep dasar ${subject}`, jp: 10, summary: `Memahami konsep utama dan istilah kunci pada mata pelajaran ${subject}.` },
      { id: `${idPrefix}-2`, code: `${codePrefix}.2`, title: `Penerapan kontekstual ${subject}`, jp: 10, summary: `Menerapkan pemahaman ${subject} dalam pemecahan masalah nyata sehari-hari.` },
    ],
  };
}

/**
 * Snapshot active classroom subject fields into a SubjectWorkspaceData entry.
 */
export function snapshotActiveSubjectWorkspace(classroom: Classroom): SubjectWorkspaceData {
  const studentScores: SubjectWorkspaceData['studentScores'] = {};
  for (const stu of classroom.students) {
    studentScores[stu.id] = {
      scores: { ...(stu.scores || {}) },
      sumatif: stu.sumatif ?? 0,
      customDescription: stu.customDescription,
    };
  }
  return {
    subject: classroom.subject,
    kktp: classroom.kktp,
    cpText: classroom.cpText,
    tpList: classroom.tpList.map((t) => ({ ...t })),
    promesGrid: { ...classroom.promesGrid },
    studentScores,
  };
}

/**
 * Switches a multi-subject classroom (e.g. Guru Kelas SD 1–6) to another subject:
 * 1. Saves current subject's CP, TP, Promes, KKTP, and every student's scores into `subjectWorkspaces[current]`.
 * 2. Loads target subject from `subjectWorkspaces[next]` OR auto-provisions official BSKAP 2025/2026 CP/TP preset.
 * 3. Preserves unified student roster, attendanceLog, rombel, and school info intact!
 */
export function switchClassroomSubjectWorkspace(
  classroom: Classroom,
  nextSubject: string
): Classroom {
  const cleanTarget = nextSubject.trim();
  if (!cleanTarget) return classroom;
  if (cleanTarget === classroom.subject) {
    const workspaces = {
      ...(classroom.subjectWorkspaces || {}),
      [classroom.subject]: snapshotActiveSubjectWorkspace(classroom),
    };
    return {
      ...classroom,
      subjects: ensureSubjectInList(classroom.subjects, cleanTarget),
      subjectWorkspaces: workspaces,
    };
  }

  const workspaces: Record<string, SubjectWorkspaceData> = {
    ...(classroom.subjectWorkspaces || {}),
    [classroom.subject]: snapshotActiveSubjectWorkspace(classroom),
  };

  const existingTarget = workspaces[cleanTarget];
  let targetData: SubjectWorkspaceData;

  if (existingTarget) {
    targetData = existingTarget;
  } else {
    const preset = getOfficialCpPreset(cleanTarget, classroom.fase, classroom.gradeLevel);
    const defaultGrid: Record<string, number[]> = {};
    preset.tpList.forEach((tp, idx) => {
      const startWeek = idx * 4 + 1;
      defaultGrid[tp.id] = [startWeek, startWeek + 1, startWeek + 2].filter((w) => w <= 16);
    });
    const studentScores: SubjectWorkspaceData['studentScores'] = {};
    for (const stu of classroom.students) {
      const extraMatch = stu.extraSubjectScores?.[cleanTarget];
      const baseScore = typeof extraMatch?.score === 'number' ? extraMatch.score : 80;
      studentScores[stu.id] = {
        scores: Object.fromEntries(preset.tpList.map((t) => [t.id, baseScore])),
        sumatif: baseScore,
      };
    }
    targetData = {
      subject: cleanTarget,
      kktp: classroom.kktp || 75,
      cpText: preset.cpText,
      tpList: preset.tpList,
      promesGrid: defaultGrid,
      studentScores,
    };
    workspaces[cleanTarget] = targetData;
  }

  const nextStudents = classroom.students.map((stu) => {
    const saved = targetData.studentScores[stu.id];
    if (saved) {
      return {
        ...stu,
        scores: { ...saved.scores },
        sumatif: saved.sumatif,
        customDescription: saved.customDescription,
      };
    }
    const extraMatch = stu.extraSubjectScores?.[cleanTarget];
    const fallbackScore = typeof extraMatch?.score === 'number' ? extraMatch.score : 0;
    return {
      ...stu,
      scores: Object.fromEntries(targetData.tpList.map((t) => [t.id, fallbackScore])),
      sumatif: fallbackScore,
      customDescription: undefined,
    };
  });

  return {
    ...classroom,
    subject: cleanTarget,
    subjects: ensureSubjectInList(classroom.subjects, cleanTarget),
    kktp: targetData.kktp,
    cpText: targetData.cpText,
    tpList: targetData.tpList,
    promesGrid: targetData.promesGrid,
    students: nextStudents,
    subjectWorkspaces: workspaces,
  };
}

function ensureSubjectInList(list: string[] | undefined, subject: string): string[] {
  const base = Array.isArray(list) ? [...list] : [];
  if (!base.some((item) => item.toLowerCase() === subject.toLowerCase())) {
    base.push(subject);
  }
  return base;
}

/**
 * Configures a classroom for either SD Homeroom Multi-Mapel (`guru_kelas`) or Specialist (`guru_mapel`),
 * auto-resolving Fase A–F from gradeLevel and updating the SD subject list per Permendikdasmen 13/2025.
 */
export function applyGradeAndTeacherMode(
  classroom: Classroom,
  gradeLevel: string,
  teacherType: TeacherAssignmentType
): Classroom {
  const nextFase = resolveFaseFromGradeLevel(gradeLevel);
  const currentSaved = snapshotActiveSubjectWorkspace(classroom);
  const workspaces: Record<string, SubjectWorkspaceData> = {
    ...(classroom.subjectWorkspaces || {}),
    [classroom.subject]: currentSaved,
  };

  if (teacherType === 'guru_kelas' && isSdFase(nextFase)) {
    const sdSubjects = getHomeroomSubjectsByFase(nextFase);
    const activeSubj = sdSubjects.includes(classroom.subject) ? classroom.subject : sdSubjects[0];
    const prepared: Classroom = {
      ...classroom,
      gradeLevel,
      fase: nextFase,
      teacherType,
      subjects: sdSubjects,
      subjectWorkspaces: workspaces,
    };
    return switchClassroomSubjectWorkspace(prepared, activeSubj);
  }

  return {
    ...classroom,
    gradeLevel,
    fase: nextFase,
    teacherType,
    subjects: ensureSubjectInList(
      teacherType === 'guru_kelas' ? classroom.subjects : [classroom.subject],
      classroom.subject
    ),
    subjectWorkspaces: workspaces,
  };
}

export interface WaliKelasSubjectCatalogItem {
  name: string;
  defaultChecked: boolean;
  typicallySpecialist?: boolean;
  note?: string;
}

/**
 * Curated list of subjects commonly taught by specialist Guru Mapel outside Wali Kelas
 * (PAI, PJOK, Bahasa Inggris, and SMP/SMA/SMK subjects).
 */
export const GURU_MAPEL_SUBJECT_OPTIONS: string[] = [
  'Pendidikan Agama & Budi Pekerti',
  'PJOK (Olahraga)',
  'Bahasa Inggris',
  'Matematika',
  'Bahasa Indonesia',
  'Ilmu Pengetahuan Alam (IPA)',
  'Ilmu Pengetahuan Sosial (IPS)',
  'IPAS',
  'Pendidikan Pancasila',
  'Seni dan Budaya',
  'Informatika / Koding & KA',
  'Prakarya',
  'Muatan Lokal / Bahasa Daerah',
  'Fisika',
  'Kimia',
  'Biologi',
  'Sejarah',
  'Geografi',
  'Ekonomi',
  'Sosiologi',
];

/**
 * Returns the complete subject checkbox catalog for a Wali Kelas based on the school's
 * EducationLevel & Fase (Permendikdasmen 13/2025 & BSKAP 046/H/KR/2025), clearly marking
 * subjects commonly handled by specialist Guru Mapel (PAI / PJOK) as optional checkboxes,
 * while preserving any custom subjects already attached to the classroom.
 */
export function getWaliKelasSubjectCatalog(
  educationLevel: EducationLevel,
  fase: string,
  currentSubjects: string[] = []
): WaliKelasSubjectCatalogItem[] {
  const items: WaliKelasSubjectCatalogItem[] = [];
  const seen = new Set<string>();

  const pushItem = (item: WaliKelasSubjectCatalogItem) => {
    const key = item.name.trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    items.push(item);
  };

  if (educationLevel === 'SD' || isSdFase(fase)) {
    const homeroomDefaults = getHomeroomSubjectsByFase(fase);
    for (const subj of homeroomDefaults) {
      pushItem({
        name: subj,
        defaultChecked: true,
        note: 'Mapel wajib Wali Kelas',
      });
    }
    // Optional specialist subjects in SD — unchecked by default unless Wali Kelas also teaches them
    pushItem({
      name: 'Pendidikan Agama & Budi Pekerti',
      defaultChecked: false,
      typicallySpecialist: true,
      note: 'Umumnya Guru Mapel PAI — centang jika diampu Wali Kelas',
    });
    pushItem({
      name: 'PJOK (Olahraga)',
      defaultChecked: false,
      typicallySpecialist: true,
      note: 'Umumnya Guru Mapel PJOK — centang jika diampu Wali Kelas',
    });
    if (fase === 'Fase A') {
      pushItem({
        name: 'Bahasa Inggris',
        defaultChecked: false,
        typicallySpecialist: true,
        note: 'Opsional Fase A / umumnya Guru Mapel',
      });
    }
  } else {
    // SMP / SMA / SMK Wali Kelas usually teaches 1–2 subjects while coordinating Leger for all others
    const secondaryPool = [
      'Pendidikan Pancasila',
      'Bahasa Indonesia',
      'Matematika',
      'Ilmu Pengetahuan Alam (IPA)',
      'Ilmu Pengetahuan Sosial (IPS)',
      'Bahasa Inggris',
      'Seni dan Budaya',
      'Informatika / Koding & KA',
      'Pendidikan Agama & Budi Pekerti',
      'PJOK (Olahraga)',
      'Prakarya',
      'Muatan Lokal',
    ];
    for (const subj of secondaryPool) {
      const isCurrent = currentSubjects.some(
        (c) => c.trim().toLowerCase() === subj.toLowerCase()
      );
      pushItem({
        name: subj,
        defaultChecked: isCurrent,
        typicallySpecialist: !isCurrent,
        note: isCurrent ? 'Diampu oleh Wali Kelas' : 'Centang jika ikut diampu Wali Kelas',
      });
    }
  }

  // Always preserve custom subjects added by the teacher (e.g., Bahasa Sunda, Bahasa Jawa, Tahfidz)
  for (const custom of currentSubjects) {
    const clean = custom.trim();
    if (!clean) continue;
    pushItem({
      name: clean,
      defaultChecked: true,
      note: 'Mapel tambahan kelas',
    });
  }

  return items;
}

/**
 * Pure helper to toggle whether a Wali Kelas handles a subject via checkbox.
 * - Enforces at least 1 checked subject so the classroom always has an active workspace.
 * - Unchecking the currently active subject automatically switches workspace to the first remaining checked subject.
 * - Checking a subject adds it cleanly to `classroom.subjects` while preserving the teacher's current view & scores.
 */
export function toggleClassroomHandledSubject(
  classroom: Classroom,
  subjectName: string
): Classroom {
  const cleanTarget = subjectName.trim();
  if (!cleanTarget) return classroom;

  const baseSubjects =
    Array.isArray(classroom.subjects) && classroom.subjects.length > 0
      ? [...classroom.subjects]
      : [classroom.subject];

  const existingIdx = baseSubjects.findIndex(
    (s) => s.trim().toLowerCase() === cleanTarget.toLowerCase()
  );

  // Snapshot active subject workspace first so no grades/CP/TP are ever lost
  const workspaces: Record<string, SubjectWorkspaceData> = {
    ...(classroom.subjectWorkspaces || {}),
    [classroom.subject]: snapshotActiveSubjectWorkspace(classroom),
  };

  if (existingIdx >= 0) {
    // Prevent unchecking the very last subject
    if (baseSubjects.length <= 1) {
      return {
        ...classroom,
        subjects: baseSubjects,
        subjectWorkspaces: workspaces,
      };
    }

    const removedName = baseSubjects[existingIdx];
    const nextSubjects = baseSubjects.filter((_, idx) => idx !== existingIdx);
    const isRemovingActive =
      removedName.trim().toLowerCase() === classroom.subject.trim().toLowerCase();

    if (isRemovingActive) {
      const switched = switchClassroomSubjectWorkspace(
        {
          ...classroom,
          subjects: nextSubjects,
          subjectWorkspaces: workspaces,
        },
        nextSubjects[0]
      );
      return {
        ...switched,
        subjects: nextSubjects,
      };
    }

    return {
      ...classroom,
      subjects: nextSubjects,
      subjectWorkspaces: workspaces,
    };
  }

  // Checking an unchecked subject: add to subjects list without disrupting current open subject
  const nextSubjects = [...baseSubjects, cleanTarget];
  return {
    ...classroom,
    subjects: nextSubjects,
    subjectWorkspaces: workspaces,
  };
}

