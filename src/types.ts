export type UserRole = 'admin' | 'kepala_sekolah' | 'guru' | 'siswa';

export type TeacherAssignmentType = 'guru_kelas' | 'guru_mapel' | 'guru_eskul';

export type JabatanKey =
  | 'Kepala Sekolah'
  | 'Wali Kelas'
  | 'Guru Mapel'
  | 'Guru Eskul'
  | 'Siswa';

export type UserAccountStatus = 'active' | 'pending' | 'inactive';

export type EducationLevel = 'SD' | 'SMP' | 'SMA' | 'SMK';

export type GradingPeriodKey = 'UTS_GANJIL' | 'UAS_GANJIL' | 'UTS_GENAP' | 'UAS_GENAP';
export type GradeSubmissionStatus = 'draft' | 'submitted' | 'revision_requested';

export interface GradeSubmissionRecord {
  id: string;
  period: GradingPeriodKey;
  rombel: string;
  subjectOrProgram: string;
  sourceType: 'guru_mapel' | 'guru_eskul';
  teacherUid: string;
  teacherName: string;
  status: GradeSubmissionStatus;
  submittedAt?: string;
  studentCount: number;
  gradedCount: number;
  averageScore?: number;
  note?: string;
  waliNote?: string;
}

export interface School {
  id: string;
  name: string;
  npsn: string;
  schoolCode: string;
  educationLevel?: EducationLevel;
  regencyHeader: string;
  address: string;
  principalName: string;
  principalNip: string;
  logoUrl?: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  activeGradingPeriod?: GradingPeriodKey;
  gradingDeadline?: string;
  status: 'active' | 'inactive';
  createdAt?: string;
}

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  email: string;
  role: UserRole;
  schoolId: string;
  schoolName: string;
  nipOrNisn: string;
  subject: string;
  jabatan?: JabatanKey;
  teacherType?: TeacherAssignmentType;
  assignedExtracurriculars?: string[];
  status: UserAccountStatus;
  avatarUrl?: string;
  isDemo?: boolean;
  createdAt?: string;
}

export interface TpItem {
  id: string;
  code: string;
  title: string;
  jp: number;
  summary: string;
}

export type AttendanceStatus = 'H' | 'S' | 'I' | 'A' | 'BELUM';
export type AttitudePredicate = 'Sangat Baik' | 'Baik' | 'Cukup' | 'Perlu Bimbingan';

export interface StudentRecord {
  id: string;
  name: string;
  nisn: string;
  indukNumber?: string;
  gender?: 'L' | 'P';
  birthPlace?: string;
  birthDate?: string;
  address?: string;
  fatherName?: string;
  motherName?: string;
  rombel: string;
  scores: Record<string, number>;
  sumatif: number;
  attendance: AttendanceStatus;
  attendanceMethod?: 'qr' | 'manual' | 'belum';
  checkInTime?: string;
  checkOutTime?: string;
  attitude?: AttitudePredicate;
  attitudeNote?: string;
  parentName?: string;
  parentPhone?: string;
  customDescription?: string;
  /** Additional subject grades managed by Wali Kelas for per-student multi-subject reports */
  extraSubjectScores?: Record<string, { score: number; kktp?: number; note?: string }>;
  /** Extracurricular records imported via Excel or synced into Wali Kelas Leger */
  importedExtracurriculars?: Array<{ name: string; grade: string; note: string }>;
}

export interface SubjectWorkspaceData {
  subject: string;
  kktp: number;
  cpText: string;
  tpList: TpItem[];
  promesGrid: Record<string, number[]>;
  studentScores: Record<
    string,
    { scores: Record<string, number>; sumatif: number; customDescription?: string }
  >;
}

export interface Classroom {
  id: string;
  ownerId: string;
  schoolId: string;
  schoolName: string;
  gradeLevel: string;
  fase: string;
  rombelList: string[];
  activeRombel: string;
  subject: string;
  /** Distinguishes Guru Kelas SD (Multi-Mapel) vs Guru Mapel (PAI/PJOK/SMP/SMA) vs Pembina Eskul */
  teacherType?: TeacherAssignmentType;
  /** List of subjects taught within this single class (for Guru Kelas SD 1-6) */
  subjects?: string[];
  /** Per-subject CP, TP, Promes, and student score storage sharing the same Student Database & QR Attendance */
  subjectWorkspaces?: Record<string, SubjectWorkspaceData>;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  kktp: number;
  cpText: string;
  tpList: TpItem[];
  /** Map of tpId -> array of active week numbers (1..16) */
  promesGrid: Record<string, number[]>;
  students: StudentRecord[];
  /** Persistent daily attendance log: ISO date (YYYY-MM-DD) -> studentId -> status */
  attendanceLog?: Record<string, Record<string, AttendanceStatus>>;
  /** Finalized grade submissions sent to Wali Kelas keyed by `${period}::${rombel}` */
  gradeSubmissions?: Record<string, GradeSubmissionRecord>;
  updatedAt?: string;
}

export type AdminDocType =
  | 'atp'
  | 'prota'
  | 'promes'
  | 'silabus'
  | 'modul_ajar'
  | 'lkpd'
  | 'deskripsi_rapor';

export interface AdminDocument {
  id: string;
  ownerId: string;
  schoolId: string;
  classroomId: string;
  docType: AdminDocType;
  title: string;
  tpCode: string;
  content: string;
  status: 'ready' | 'draft';
  updatedAt: string;
}

export interface TeachingJournal {
  id: string;
  ownerId: string;
  schoolId: string;
  classroomId: string;
  rombel: string;
  date: string;
  topic: string;
  activity: string;
  notes: string;
  hadirCount: number;
  izinCount: number;
  sakitCount: number;
  alpaCount: number;
}

export interface QuestionItem {
  id: string;
  number: number;
  tpCode: string;
  type: 'pg' | 'esai';
  cognitiveLevel: 'C1' | 'C2' | 'C3' | 'C4' | 'C5' | 'C6';
  indicator: string;
  stem: string;
  imageUrl?: string;
  svgDiagram?: string;
  imageCaption?: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  points: number;
}

export type ExamType =
  | 'PR (Pekerjaan Rumah)'
  | 'Ulangan Harian'
  | 'Soal Harian & Kuis'
  | 'Asesmen Sumatif'
  | 'STS'
  | 'SAS';

export interface ExamPackage {
  id: string;
  ownerId: string;
  ownerName: string;
  schoolId: string;
  schoolName: string;
  classroomId: string;
  title: string;
  examType: ExamType;
  subject: string;
  gradeLevel: string;
  cbtCode: string;
  durationMinutes: number;
  isPublishedCbt: boolean;
  shuffleQuestions: boolean;
  questions: QuestionItem[];
  updatedAt: string;
}

export interface CbtAttempt {
  id: string;
  studentUid: string;
  studentName: string;
  studentClass: string;
  examId: string;
  examTitle: string;
  examOwnerId: string;
  schoolId: string;
  cbtCode: string;
  answers: Record<string, string>;
  score: number;
  correctCount: number;
  totalQuestions: number;
  submittedAt: string;
  status: 'submitted';
}

export interface SupervisionNote {
  id: string;
  schoolId: string;
  teacherUid: string;
  teacherName: string;
  reviewerName: string;
  status: 'Disetujui' | 'Perlu Revisi' | 'Menunggu';
  note: string;
  updatedAt: string;
}

export type ExtracurricularCategory =
  | 'Kepramukaan'
  | 'Olahraga'
  | 'Seni & Budaya'
  | 'Keagamaan'
  | 'Sains & Teknologi'
  | 'Kesehatan & Sosial'
  | 'Bahasa & Literasi';

export type ExtracurricularGrade = 'Sangat Baik' | 'Baik' | 'Cukup' | 'Perlu Bimbingan';

export interface ExtracurricularMember {
  id: string;
  studentNisn: string;
  studentNis?: string;
  studentName: string;
  rombel: string;
  grade: ExtracurricularGrade;
  attendanceCount: number;
  note: string;
  updatedAt: string;
}

export interface ExtracurricularPhoto {
  id: string;
  dataUrl: string;
  caption: string;
  date: string;
}

export interface ExtracurricularCurriculum {
  objective: string;
  targetCompetencies: string;
  semesterProgram: string;
}

export interface ExtracurricularProgram {
  id: string;
  schoolId: string;
  name: string;
  category: ExtracurricularCategory;
  coachUid: string;
  coachName: string;
  coachNip?: string;
  schedule: string;
  location: string;
  description: string;
  /** Target grade levels / jenjang allowed to join (e.g. ['I','II','III','IV','V','VI'] or ['VII','VIII','IX']) */
  targetGrades?: string[];
  /** Program kerja & kurikulum ekstrakurikuler */
  curriculum?: ExtracurricularCurriculum;
  /** Daily attendance log by training date: YYYY-MM-DD -> memberId -> status */
  attendanceLog?: Record<string, Record<string, AttendanceStatus>>;
  /** Activity documentation photos uploaded by Guru Eskul */
  photos?: ExtracurricularPhoto[];
  members: ExtracurricularMember[];
  /** Finalized eskul grade submissions sent to Wali Kelas keyed by `${period}::${rombel}` */
  gradeSubmissions?: Record<string, GradeSubmissionRecord>;
  updatedAt: string;
}

