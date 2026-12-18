import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  Check,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Power,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AdminDocument,
  CbtAttempt,
  Classroom,
  EducationLevel,
  ExamPackage,
  School,
  SupervisionNote,
  TeacherAssignmentType,
  TeachingJournal,
  UserAccountStatus,
  UserProfile,
  UserRole,
} from '../types';
import {
  buildCanonicalSchoolIdFromNpsn,
  computeEducationQualityMetrics,
  escapeHtml,
} from '../utils/academicLogic';
import {
  EDUCATION_LEVEL_OPTIONS,
  inferEducationLevelFromName,
  inferJabatanFromProfile,
  JABATAN_KEY_OPTIONS,
  resolveJabatanMapping,
} from '../utils/kurikulum2026';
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
  SchoolLogoImage,
  SchoolLogoUploader,
} from './KopSuratBlock';

export type AdminTabId = 'overview' | 'schools' | 'users' | 'data_grab';
export type GrabbedDataCategory = 'classrooms' | 'documents' | 'exams' | 'journals' | 'attempts';

interface AdminDashboardProps {
  activeTab: AdminTabId;
  currentUser: UserProfile;
  school: School;
  schools: School[];
  users: UserProfile[];
  classrooms: Classroom[];
  documents: AdminDocument[];
  journals: TeachingJournal[];
  exams: ExamPackage[];
  attempts: CbtAttempt[];
  supervisionNotes: SupervisionNote[];
  onNavigateTab: (tab: AdminTabId) => void;
  onUpdateAvatar?: (dataUrl: string) => void;
  onAddSchool: (school: School) => void;
  onUpdateSchool: (schoolId: string, patch: Partial<School>) => void;
  onDeleteSchools: (schoolIds: string[]) => void;
  onCreateUser: (payload: {
    username: string;
    password: string;
    displayName: string;
    email: string;
    role: UserRole;
    schoolId: string;
    schoolName: string;
    nipOrNisn: string;
    subject: string;
    teacherType?: TeacherAssignmentType;
    status: UserAccountStatus;
  }) => Promise<void>;
  onUpdateUser: (
    uid: string,
    patch: {
      displayName?: string;
      email?: string;
      nipOrNisn?: string;
      subject?: string;
      role?: UserRole;
      teacherType?: TeacherAssignmentType;
      schoolId?: string;
      schoolName?: string;
      status?: UserAccountStatus;
      newPassword?: string;
    }
  ) => Promise<void>;
  onDeleteUser: (uid: string) => Promise<void>;
  onBulkDeleteUsers: (uids: string[]) => Promise<number>;
  onUpdateGrabbedItem: (category: GrabbedDataCategory, id: string, newTitle: string) => void;
  onDeleteGrabbedItems: (items: Array<{ category: GrabbedDataCategory; id: string }>) => void;
  currentUserUid: string;
}

const ROLE_TEXT: Record<UserRole, string> = {
  admin: 'Admin',
  kepala_sekolah: 'Kepala Sekolah',
  guru: 'Guru (User)',
  siswa: 'Siswa',
};

const STATUS_STYLE: Record<UserAccountStatus, { label: string; cls: string }> = {
  active: { label: 'Aktif', cls: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
  pending: { label: 'Menunggu Approval', cls: 'text-amber-800 bg-amber-50 border-amber-300' },
  inactive: { label: 'Nonaktif', cls: 'text-slate-600 bg-slate-100 border-slate-300' },
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  activeTab,
  currentUser,
  school,
  schools,
  users,
  classrooms,
  documents,
  journals,
  exams,
  attempts,
  supervisionNotes,
  onNavigateTab,
  onAddSchool,
  onUpdateSchool,
  onDeleteSchools,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  onBulkDeleteUsers,
  onUpdateGrabbedItem,
  onDeleteGrabbedItems,
  currentUserUid,
}) => {
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busyUid, setBusyUid] = useState('');

  // User filter & add form
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [schoolFilter, setSchoolFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserJabatanKey, setNewUserJabatanKey] = useState<string>('Wali Kelas');
  const [newUserSchoolId, setNewUserSchoolId] = useState(schools[0]?.id || '');
  const [newUserNip, setNewUserNip] = useState('');
  const [newUserJabatan, setNewUserJabatan] = useState('');

  // Add School form
  const [schName, setSchName] = useState('');
  const [schLevel, setSchLevel] = useState<EducationLevel>('SMP');
  const [schNpsn, setSchNpsn] = useState('');
  const [schCode, setSchCode] = useState('');
  const [schRegency, setSchRegency] = useState('PEMERINTAH KABUPATEN/KOTA — DINAS PENDIDIKAN');
  const [schAddress, setSchAddress] = useState('');
  const [schPrincipal, setSchPrincipal] = useState('');
  const [schPrincipalNip, setSchPrincipalNip] = useState('');
  const [schLogoUrl, setSchLogoUrl] = useState<string | undefined>(undefined);

  // Selection checkboxes across Users, Schools, and Grab Data lists
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [selectedSchoolIds, setSelectedSchoolIds] = useState<string[]>([]);
  const [selectedGrabKeys, setSelectedGrabKeys] = useState<string[]>([]);

  // Edit modals state
  const [editingUser, setEditingUser] = useState<{
    uid: string;
    username: string;
    isSelf: boolean;
    displayName: string;
    email: string;
    nipOrNisn: string;
    jabatan: string;
    role: UserRole;
    schoolId: string;
    status: UserAccountStatus;
    newPassword: string;
  } | null>(null);

  const [editingSchool, setEditingSchool] = useState<School | null>(null);

  const [editingGrabItem, setEditingGrabItem] = useState<{
    category: GrabbedDataCategory;
    categoryLabel: string;
    id: string;
    title: string;
  } | null>(null);

  // Data Grab filters
  const [grabSchoolFilter, setGrabSchoolFilter] = useState<string>('all');
  const [grabUserFilter, setGrabUserFilter] = useState<string>('all');
  const [grabCategory, setGrabCategory] = useState<'all' | GrabbedDataCategory>('all');

  const flash = (msg: string) => {
    setErrorMsg('');
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  const pendingUsers = useMemo(() => users.filter((u) => u.status === 'pending'), [users]);
  const activeUsersCount = useMemo(() => users.filter((u) => u.status === 'active').length, [users]);
  const inactiveUsersCount = useMemo(() => users.filter((u) => u.status === 'inactive').length, [users]);

  const qualityMetrics = useMemo(
    () => computeEducationQualityMetrics(schools, users, classrooms, documents, exams),
    [schools, users, classrooms, documents, exams]
  );

  const globalAvgScore = useMemo(() => {
    const withStudents = qualityMetrics.filter((m) => m.studentCount > 0);
    if (withStudents.length === 0) return 0;
    return Math.round(withStudents.reduce((acc, m) => acc + m.avgScore, 0) / withStudents.length);
  }, [qualityMetrics]);

  const globalAttendanceRate = useMemo(() => {
    const withStudents = qualityMetrics.filter((m) => m.studentCount > 0);
    if (withStudents.length === 0) return 0;
    return Math.round(withStudents.reduce((acc, m) => acc + m.attendanceRate, 0) / withStudents.length);
  }, [qualityMetrics]);

  const avgAdminReadinessAll = useMemo(() => {
    if (qualityMetrics.length === 0) return 0;
    return Math.round(
      qualityMetrics.reduce((acc, m) => acc + m.adminReadiness, 0) / qualityMetrics.length
    );
  }, [qualityMetrics]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (schoolFilter !== 'all' && u.schoolId !== schoolFilter) return false;
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          u.displayName.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.schoolName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [users, roleFilter, schoolFilter, statusFilter, searchQuery]);

  // Unified grabbed records list for Admin audit/inspection
  const grabbedEntries = useMemo(() => {
    const userMap = new Map(users.map((u) => [u.uid, u]));
    const schoolMap = new Map(schools.map((s) => [s.id, s.name]));

    const rows: Array<{
      id: string;
      category: 'classrooms' | 'documents' | 'exams' | 'journals' | 'attempts';
      categoryLabel: string;
      ownerUid: string;
      ownerName: string;
      schoolId: string;
      schoolName: string;
      title: string;
      detail: string;
      updatedAt: string;
    }> = [];

    for (const c of classrooms) {
      rows.push({
        id: c.id,
        category: 'classrooms',
        categoryLabel: 'Data Kelas & Siswa',
        ownerUid: c.ownerId,
        ownerName: userMap.get(c.ownerId)?.displayName || c.ownerId,
        schoolId: c.schoolId,
        schoolName: schoolMap.get(c.schoolId) || c.schoolName,
        title: `${c.subject} · ${c.rombelList.join(', ')}`,
        detail: `${c.tpList.length} TP · ${c.students.length} siswa · KKTP ${c.kktp}`,
        updatedAt: c.updatedAt || '2026-10-15',
      });
    }

    for (const d of documents) {
      rows.push({
        id: d.id,
        category: 'documents',
        categoryLabel: 'Dokumen Ajar AI',
        ownerUid: d.ownerId,
        ownerName: userMap.get(d.ownerId)?.displayName || d.ownerId,
        schoolId: d.schoolId,
        schoolName: schoolMap.get(d.schoolId) || d.schoolId,
        title: d.title,
        detail: `${d.docType.toUpperCase()} · ${d.content.length} karakter · ${d.status === 'ready' ? 'Siap' : 'Draf'}`,
        updatedAt: d.updatedAt,
      });
    }

    for (const e of exams) {
      rows.push({
        id: e.id,
        category: 'exams',
        categoryLabel: 'Paket Soal & CBT',
        ownerUid: e.ownerId,
        ownerName: e.ownerName || userMap.get(e.ownerId)?.displayName || e.ownerId,
        schoolId: e.schoolId,
        schoolName: schoolMap.get(e.schoolId) || e.schoolName,
        title: e.title,
        detail: `${e.questions.length} butir · Kode CBT: ${e.cbtCode} · ${e.isPublishedCbt ? 'Aktif' : 'Draf'}`,
        updatedAt: e.updatedAt,
      });
    }

    for (const j of journals) {
      rows.push({
        id: j.id,
        category: 'journals',
        categoryLabel: 'Jurnal Mengajar',
        ownerUid: j.ownerId,
        ownerName: userMap.get(j.ownerId)?.displayName || j.ownerId,
        schoolId: j.schoolId,
        schoolName: schoolMap.get(j.schoolId) || j.schoolId,
        title: `${j.rombel} — ${j.topic}`,
        detail: `H:${j.hadirCount} S:${j.sakitCount} I:${j.izinCount} A:${j.alpaCount}`,
        updatedAt: j.date,
      });
    }

    for (const a of attempts) {
      rows.push({
        id: a.id,
        category: 'attempts',
        categoryLabel: 'Hasil Ujian CBT',
        ownerUid: a.examOwnerId,
        ownerName: `${a.studentName} (${a.studentClass})`,
        schoolId: a.schoolId,
        schoolName: schoolMap.get(a.schoolId) || a.schoolId,
        title: a.examTitle,
        detail: `Skor ${a.score} (${a.correctCount}/${a.totalQuestions} benar) · Kode ${a.cbtCode}`,
        updatedAt: a.submittedAt,
      });
    }

    return rows.filter((r) => {
      if (grabSchoolFilter !== 'all' && r.schoolId !== grabSchoolFilter) return false;
      if (grabUserFilter !== 'all' && r.ownerUid !== grabUserFilter) return false;
      if (grabCategory !== 'all' && r.category !== grabCategory) return false;
      return true;
    });
  }, [classrooms, documents, exams, journals, attempts, users, schools, grabSchoolFilter, grabUserFilter, grabCategory]);

  const handleGrabAllJson = () => {
    const filterSchool = (id: string) => grabSchoolFilter === 'all' || id === grabSchoolFilter;
    const filterOwner = (uid: string) => grabUserFilter === 'all' || uid === grabUserFilter;

    const payload = {
      exportedAt: new Date().toISOString(),
      scope: { schoolId: grabSchoolFilter, ownerUid: grabUserFilter },
      summary: {
        schools: schools.filter((s) => filterSchool(s.id)).length,
        users: users.filter((u) => filterSchool(u.schoolId)).length,
        classrooms: classrooms.filter((c) => filterSchool(c.schoolId) && filterOwner(c.ownerId)).length,
        documents: documents.filter((d) => filterSchool(d.schoolId) && filterOwner(d.ownerId)).length,
        exams: exams.filter((e) => filterSchool(e.schoolId) && filterOwner(e.ownerId)).length,
        journals: journals.filter((j) => filterSchool(j.schoolId) && filterOwner(j.ownerId)).length,
        attempts: attempts.filter((a) => filterSchool(a.schoolId)).length,
      },
      qualityMetrics,
      schools: schools.filter((s) => filterSchool(s.id)),
      users: users.filter((u) => filterSchool(u.schoolId)),
      classrooms: classrooms.filter((c) => filterSchool(c.schoolId) && filterOwner(c.ownerId)),
      documents: documents.filter((d) => filterSchool(d.schoolId) && filterOwner(d.ownerId)),
      journals: journals.filter((j) => filterSchool(j.schoolId) && filterOwner(j.ownerId)),
      exams: exams.filter((e) => filterSchool(e.schoolId) && filterOwner(e.ownerId)),
      attempts: attempts.filter((a) => filterSchool(a.schoolId)),
      supervisionNotes: supervisionNotes.filter((n) => filterSchool(n.schoolId)),
    };

    triggerFileDownload(
      `KapurAero_Grab_All_Data_${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    flash(`Berhasil grab & mengunduh paket lengkap data user (${grabbedEntries.length} entri).`);
  };

  const handleGrabCsv = () => {
    const headers = ['Kategori', 'Sekolah', 'Pemilik / Subjek', 'Judul Data', 'Ringkasan Isi', 'Terakhir Diperbarui'];
    const csvRows = grabbedEntries.map((r) => [
      `"${r.categoryLabel}"`,
      `"${r.schoolName.replace(/"/g, '""')}"`,
      `"${r.ownerName.replace(/"/g, '""')}"`,
      `"${r.title.replace(/"/g, '""')}"`,
      `"${r.detail.replace(/"/g, '""')}"`,
      `"${r.updatedAt}"`,
    ]);
    triggerFileDownload(
      `KapurAero_Audit_Data_User_${new Date().toISOString().slice(0, 10)}.csv`,
      [headers.join(','), ...csvRows.map((row) => row.join(','))].join('\n'),
      'text/csv;charset=utf-8'
    );
    flash(`Rekap audit CSV (${grabbedEntries.length} baris) berhasil diunduh.`);
  };

  const handleGrabQualityWord = () => {
    const rowsHtml = qualityMetrics
      .map(
        (m) =>
          `<tr><td>${escapeHtml(m.schoolName)}</td><td>${m.teacherCount}</td><td>${m.studentCount}</td><td>${m.avgScore}</td><td>${m.kktpPassRate}%</td><td>${m.attendanceRate}%</td><td>${m.adminReadiness}%</td></tr>`
      )
      .join('');
    const html = `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"/><title>Laporan Mutu Multi-Sekolah</title>
    <style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;margin:24px;}table{width:100%;border-collapse:collapse;margin-top:12px;}th,td{border:1px solid #333;padding:6px 8px;text-align:left;}th{background:#e8f0fa;}</style>
    </head><body>
    <h2>LAPORAN PERKEMBANGAN MUTU PENDIDIKAN MULTI-SEKOLAH — KAPURAERO</h2>
    <p>Tanggal Ekspor: ${new Date().toLocaleDateString('id-ID')} · Total Sekolah: ${schools.length} · Total Pengguna: ${users.length}</p>
    <table><thead><tr><th>Sekolah</th><th>Guru</th><th>Siswa</th><th>Rata-rata Nilai</th><th>Tuntas KKTP</th><th>Kehadiran</th><th>Kesiapan Admin</th></tr></thead><tbody>${rowsHtml}</tbody></table>
    <h3>Rincian Data Input User (${grabbedEntries.length} Entri)</h3>
    <table><thead><tr><th>Kategori</th><th>Sekolah</th><th>Pemilik</th><th>Judul</th><th>Detail</th></tr></thead><tbody>
    ${grabbedEntries
      .map(
        (r) =>
          `<tr><td>${escapeHtml(r.categoryLabel)}</td><td>${escapeHtml(r.schoolName)}</td><td>${escapeHtml(r.ownerName)}</td><td>${escapeHtml(r.title)}</td><td>${escapeHtml(r.detail)}</td></tr>`
      )
      .join('')}
    </tbody></table></body></html>`;

    triggerFileDownload(
      `Laporan_Mutu_MultiSekolah_${new Date().toISOString().slice(0, 10)}.doc`,
      html,
      'application/msword;charset=utf-8'
    );
    flash('Laporan Mutu & Grab Data Word (.doc) berhasil diunduh.');
  };

  const handleCreateSchool = (e: React.FormEvent) => {
    e.preventDefault();
    if (schName.trim().length < 3 || schNpsn.trim().length < 5) return;
    const cleanNpsn = schNpsn.trim();
    const canonicalId = buildCanonicalSchoolIdFromNpsn(cleanNpsn);
    const alreadyExists = schools.some(
      (s) => s.id === canonicalId || s.npsn.trim().toUpperCase() === cleanNpsn.toUpperCase()
    );
    const generatedCode = schCode.trim().toUpperCase() || cleanNpsn;
    const item: School = {
      id: canonicalId,
      name: schName.trim(),
      npsn: cleanNpsn,
      schoolCode: generatedCode,
      educationLevel: schLevel,
      regencyHeader: schRegency.trim(),
      address: schAddress.trim() || 'Alamat belum diisi',
      principalName: schPrincipal.trim() || 'Kepala Sekolah',
      principalNip: schPrincipalNip.trim() || '-',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      status: 'active',
      logoUrl: schLogoUrl,
    };
    onAddSchool(item);
    setSchName('');
    setSchLevel('SMP');
    setSchNpsn('');
    setSchCode('');
    setSchAddress('');
    setSchPrincipal('');
    setSchPrincipalNip('');
    setSchLogoUrl(undefined);
    flash(
      alreadyExists
        ? `NPSN ${item.npsn} sudah ada — data "${item.name}" (${item.educationLevel}) diselaraskan ke ID Key ${canonicalId}.`
        : `Sekolah "${item.name}" (${item.educationLevel}) ditambahkan dengan ID Key NPSN ${canonicalId}.`
    );
  };

  const handleSaveSchoolEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSchool) return;
    const nextNpsn = editingSchool.npsn.trim();
    const nextKey = buildCanonicalSchoolIdFromNpsn(nextNpsn || editingSchool.id);
    const nextLevel =
      editingSchool.educationLevel || inferEducationLevelFromName(editingSchool.name);
    onUpdateSchool(editingSchool.id, {
      name: editingSchool.name.trim(),
      npsn: nextNpsn,
      schoolCode: editingSchool.schoolCode.trim().toUpperCase() || nextNpsn,
      educationLevel: nextLevel,
      regencyHeader: editingSchool.regencyHeader.trim(),
      address: editingSchool.address.trim(),
      principalName: editingSchool.principalName.trim(),
      principalNip: editingSchool.principalNip.trim(),
      logoUrl: editingSchool.logoUrl,
    });
    flash(
      `Sekolah "${editingSchool.name}" (${nextLevel}) diperbarui & seluruh data sekolah diselaraskan ke Key ${nextKey}.`
    );
    setEditingSchool(null);
  };

  const handleBulkDeleteSchoolsClick = () => {
    if (selectedSchoolIds.length === 0) return;
    if (selectedSchoolIds.length >= schools.length) {
      setErrorMsg('Minimal 1 satuan pendidikan harus tetap tersedia di sistem.');
      return;
    }
    onDeleteSchools(selectedSchoolIds);
    flash(`${selectedSchoolIds.length} data sekolah terpilih berhasil dihapus.`);
    setSelectedSchoolIds([]);
  };

  const handleCreateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const isAdminAccount = newUserJabatanKey === 'Admin';
    const mapped = isAdminAccount
      ? { role: 'admin' as UserRole, teacherType: undefined }
      : resolveJabatanMapping(newUserJabatanKey as Parameters<typeof resolveJabatanMapping>[0]);
    const schoolObj = schools.find((s) => s.id === newUserSchoolId) || schools[0];
    const detail = newUserJabatan.trim();
    const subjectLabel = isAdminAccount
      ? detail || 'Administrator Sistem'
      : detail
        ? `${newUserJabatanKey} — ${detail}`
        : newUserJabatanKey;

    try {
      await onCreateUser({
        username: newUsername.trim().toLowerCase(),
        password: newPassword,
        displayName: newUserName.trim(),
        email: newUserEmail.trim().toLowerCase(),
        role: mapped.role,
        teacherType: mapped.teacherType,
        schoolId: isAdminAccount ? 'ALL' : schoolObj?.id || '',
        schoolName: isAdminAccount ? '' : schoolObj?.name || '',
        nipOrNisn: newUserNip.trim() || '-',
        subject: subjectLabel,
        status: 'active',
      });
      flash(`Akun "${newUsername.trim().toLowerCase()}" (${newUserJabatanKey}) berhasil dibuat dan diaktifkan.`);
      setNewUsername('');
      setNewPassword('');
      setNewUserName('');
      setNewUserEmail('');
      setNewUserNip('');
      setNewUserJabatan('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat akun pengguna.');
    }
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setBusyUid(editingUser.uid);
    setErrorMsg('');
    try {
      const isAdminAccount = editingUser.role === 'admin';
      const targetSch = schools.find((s) => s.id === editingUser.schoolId) || schools[0];
      await onUpdateUser(editingUser.uid, {
        displayName: editingUser.displayName.trim(),
        email: editingUser.email.trim().toLowerCase(),
        nipOrNisn: editingUser.nipOrNisn.trim() || '-',
        subject: editingUser.jabatan.trim() || 'Umum',
        role: editingUser.isSelf ? undefined : editingUser.role,
        schoolId: isAdminAccount ? 'ALL' : targetSch?.id || '',
        schoolName: isAdminAccount ? '' : targetSch?.name || '',
        status: editingUser.isSelf ? undefined : editingUser.status,
        newPassword: editingUser.newPassword.trim() ? editingUser.newPassword : undefined,
      });
      flash(`Data pengguna "${editingUser.displayName}" (@${editingUser.username}) berhasil diperbarui.`);
      setEditingUser(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui data pengguna.');
    } finally {
      setBusyUid('');
    }
  };

  const handleStatusChange = async (u: UserProfile, nextStatus: UserAccountStatus) => {
    setBusyUid(u.uid);
    setErrorMsg('');
    try {
      await onUpdateUser(u.uid, { status: nextStatus });
      const label =
        nextStatus === 'active'
          ? 'disetujui & diaktifkan'
          : nextStatus === 'inactive'
            ? 'dinonaktifkan'
            : 'dikembalikan ke antrean approval';
      flash(`Akun ${u.displayName} (@${u.username}) berhasil ${label}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengubah status pengguna.');
    } finally {
      setBusyUid('');
    }
  };

  const handleDeleteClick = async (u: UserProfile) => {
    setBusyUid(u.uid);
    setErrorMsg('');
    try {
      await onDeleteUser(u.uid);
      setSelectedUserIds((prev) => prev.filter((id) => id !== u.uid));
      flash(`Akun ${u.displayName} (@${u.username}) telah dihapus permanen.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus pengguna.');
    } finally {
      setBusyUid('');
    }
  };

  const handleBulkDeleteUsersClick = async () => {
    if (selectedUserIds.length === 0) return;
    setBusyUid('bulk');
    setErrorMsg('');
    try {
      const deletedCount = await onBulkDeleteUsers(selectedUserIds);
      setSelectedUserIds([]);
      flash(`${deletedCount} akun pengguna terpilih berhasil dihapus.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus pengguna terpilih.');
    } finally {
      setBusyUid('');
    }
  };

  const handleBulkDeleteGrabClick = () => {
    if (selectedGrabKeys.length === 0) return;
    const targets = selectedGrabKeys
      .map((key) => {
        const sep = key.indexOf(':');
        if (sep < 0) return null;
        return {
          category: key.slice(0, sep) as GrabbedDataCategory,
          id: key.slice(sep + 1),
        };
      })
      .filter((x): x is { category: GrabbedDataCategory; id: string } => Boolean(x));
    onDeleteGrabbedItems(targets);
    setSelectedGrabKeys([]);
    flash(`${targets.length} data input terpilih berhasil dihapus.`);
  };

  const handleSaveGrabEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGrabItem) return;
    onUpdateGrabbedItem(editingGrabItem.category, editingGrabItem.id, editingGrabItem.title);
    flash(`Data "${editingGrabItem.categoryLabel}" berhasil diperbarui.`);
    setEditingGrabItem(null);
  };

  const selectableFilteredUsers = useMemo(
    () => filteredUsers.filter((u) => !(u.uid === currentUserUid || u.username === 'admin')),
    [filteredUsers, currentUserUid]
  );
  const allFilteredUsersSelected =
    selectableFilteredUsers.length > 0 &&
    selectableFilteredUsers.every((u) => selectedUserIds.includes(u.uid));

  const allSchoolsSelected =
    schools.length > 0 && schools.every((s) => selectedSchoolIds.includes(s.id));

  const allGrabSelected =
    grabbedEntries.length > 0 &&
    grabbedEntries.every((r) => selectedGrabKeys.includes(`${r.category}:${r.id}`));

  const totalStudentsAll = useMemo(
    () => classrooms.reduce((acc, c) => acc + c.students.length, 0),
    [classrooms]
  );

  return (
    <div className="space-y-6">
      {notice && (
        <div
          role="status"
          className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: BRIGHT BOTANICAL EXECUTIVE OVERVIEW + FLOWCHART + CHARTS */}
      {activeTab === 'overview' && (
        <div className="space-y-3.5">
          {/* ROW 1: FULL-WIDTH BRIGHT SAGE HERO BANNER (Reference-Matched) */}
          <section
            data-testid="admin-eco-hero"
            aria-label="Ringkasan Ekosistem Pendidikan Multi-Sekolah"
            className="eco-hero-banner relative rounded-[24px] p-4 sm:p-5 overflow-hidden"
          >
            {/* Hero Top Bar: Breadcrumb + Search Jump + Grab Action */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 mb-2.5">
              <div className="flex items-center gap-2 text-xs font-medium text-[#4a5b50]">
                <BarChart3 className="w-3.5 h-3.5 text-[#365314]" />
                <span>Dashboard</span>
                <span aria-hidden="true">·</span>
                <span>{currentUser.displayName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[#3f6212]">{schools.length} Sekolah</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onNavigateTab('users');
                  }}
                  className="relative"
                >
                  <Search className="w-3.5 h-3.5 text-[#75847a] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari user atau sekolah..."
                    aria-label="Cari user atau sekolah"
                    className="w-48 sm:w-56 pl-8 pr-3 py-1.5 rounded-full bg-white/95 border border-white text-xs text-[#18201b] placeholder:text-[#86948a] shadow-xs focus:outline-none focus:ring-2 focus:ring-[#8fd13b]"
                  />
                </form>
                <button
                  type="button"
                  onClick={handleGrabAllJson}
                  className="vista-btn-primary px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Database className="w-3.5 h-3.5 text-[#a3e635]" />
                  <span>Grab Data (.json)</span>
                </button>
              </div>
            </div>

            {/* Hero Body: Left Title & 2 Frosted Glass Cards | Center Isometric Campus | Bottom-Right Dual Metric */}
            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              <div className="lg:col-span-5 space-y-3">
                <div className="space-y-0.5">
                  <h1 className="font-display text-xl sm:text-[26px] font-extrabold text-[#162019] tracking-tight leading-[1.12] uppercase">
                    Ekosistem Mutu
                    <br />
                    Multi-Sekolah
                  </h1>
                  <p className="text-xs text-[#4e5f54] max-w-sm">
                    Kendali persetujuan akun, kualitas perangkat ajar AI, presensi QR, dan evaluasi CBT lintas sekolah.
                  </p>
                </div>

                {/* 2 Frosted Glass Mini Cards (Reference "Energy Production 200" Pair) */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('schools')}
                    className="eco-glass-tile rounded-2xl p-3 text-left space-y-2 hover:bg-white/80 transition-colors cursor-pointer group"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#3f4e45] leading-tight">
                        Kesiapan Admin
                      </span>
                      <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center text-[#18201b] shadow-2xs group-hover:translate-x-0.5 transition-transform shrink-0">
                        <ArrowUpRight className="w-3 h-3" />
                      </span>
                    </div>
                    <p className="font-display text-xl font-extrabold text-[#162019] tabular-nums leading-none">
                      {avgAdminReadinessAll}%
                    </p>
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-[#1e2420] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#92d63b]"
                          style={{ width: `${Math.max(15, Math.min(100, avgAdminReadinessAll))}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] text-[#607065]">
                        <span>{schools.length} sekolah</span>
                        <span>Target 100%</span>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigateTab('data_grab')}
                    className="eco-glass-tile rounded-2xl p-3 text-left space-y-2 hover:bg-white/80 transition-colors cursor-pointer group"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#3f4e45] leading-tight">
                        Perangkat &amp; CBT
                      </span>
                      <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center text-[#18201b] shadow-2xs group-hover:translate-x-0.5 transition-transform shrink-0">
                        <ArrowUpRight className="w-3 h-3" />
                      </span>
                    </div>
                    <p className="font-display text-xl font-extrabold text-[#162019] tabular-nums leading-none">
                      {documents.length + exams.length}
                    </p>
                    {/* Mini Botanical Trend Sparkline */}
                    <svg viewBox="0 0 120 22" className="w-full h-5" aria-hidden="true">
                      <polyline
                        fill="none"
                        stroke="#84cc16"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points="2,17 22,13 38,18 56,8 76,12 96,5 118,10"
                      />
                      <polyline
                        fill="none"
                        stroke="#1e2420"
                        strokeWidth="1.2"
                        strokeOpacity="0.35"
                        points="2,20 30,19 62,16 92,14 118,15"
                      />
                    </svg>
                  </button>
                </div>
              </div>

              {/* Centerpiece 3D Isometric School Campus */}
              <div className="lg:col-span-4 flex items-center justify-center">
                <IsometricCampusIllustration className="w-full max-w-[270px] h-auto drop-shadow-sm" />
              </div>

              {/* Right Bottom Frosted Dual Readout (Reference "24.5 kW | 98.4% SYSTEM HEALTH") */}
              <div className="lg:col-span-3 flex flex-col justify-end lg:self-end gap-2">
                <div className="eco-glass-tile rounded-2xl p-3.5 grid grid-cols-2 gap-3 divide-x divide-[#18201b]/10">
                  <div>
                    <p className="font-display text-xl font-extrabold text-[#162019] tabular-nums leading-none">
                      {globalAvgScore}
                      <span className="text-xs font-semibold text-[#526258] ml-0.5">pt</span>
                    </p>
                    <p className="text-[10px] font-semibold tracking-wide text-[#526258] uppercase mt-1">
                      Rata Nilai
                    </p>
                  </div>
                  <div className="pl-3">
                    <p className="font-display text-xl font-extrabold text-[#162019] tabular-nums leading-none">
                      {globalAttendanceRate}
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

          {/* ROW 2: 12-COLUMN ASYMMETRIC BENTO (Reference Exact Composition) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-stretch">
            {/* LEFT 7 COLS: 3 Crisp White KPI Strip Cards + Lollipop Metric Chart */}
            <div className="xl:col-span-7 flex flex-col gap-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="vista-panel rounded-[18px] p-3 flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-full bg-[#f1f5f2] text-[#3f4e45] flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-display text-xl font-extrabold text-[#18201b] tabular-nums">
                        {activeUsersCount}/{users.length}
                      </span>
                      <span className="text-[10px] font-semibold text-[#4d7c0f]">
                        {pendingUsers.length} pending
                      </span>
                    </div>
                    <p className="text-xs text-[#6f7d74] truncate">Pengguna Aktif</p>
                  </div>
                </div>

                <div className="vista-panel rounded-[18px] p-3 flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-[#f1f5f2] text-[#3f4e45] flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-display text-xl font-extrabold text-[#18201b] tabular-nums">
                        {totalStudentsAll}
                      </span>
                      <span className="text-[10px] font-semibold text-[#5b6a60]">
                        {schools.length} sekolah
                      </span>
                    </div>
                    <p className="text-xs text-[#6f7d74] truncate">Total Siswa</p>
                  </div>
                </div>

                <div className="vista-panel rounded-[18px] p-3 flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-[#f1f5f2] text-[#3f4e45] flex items-center justify-center shrink-0">
                    <Database className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-display text-xl font-extrabold text-[#18201b] tabular-nums">
                        {grabbedEntries.length}
                      </span>
                      <span className="text-[10px] font-semibold text-[#4d7c0f]">terpantau</span>
                    </div>
                    <p className="text-xs text-[#6f7d74] truncate">Arsip Data User</p>
                  </div>
                </div>
              </div>

              {/* Main Lollipop Quality Chart (Reference "Energy Production") */}
              <div className="flex-1">
                <LollipopMetricChart
                  testId="admin-quality-bar-chart"
                  title="Capaian Mutu Nilai per Sekolah"
                  subtitle="Perbandingan rata-rata nilai akademik seluruh sekolah binaan."
                  actionLabel="Grab Data >"
                  onAction={() => onNavigateTab('data_grab')}
                  data={qualityMetrics.map((m) => ({
                    label: m.shortName,
                    value: m.avgScore,
                  }))}
                />
              </div>
            </div>

            {/* RIGHT 5 COLS: 2 Compact Visual Bento Cards + Stacked Block Bar Chart */}
            <div className="xl:col-span-5 flex flex-col gap-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Card A: Ecosystem Health Island (Reference "Asset Health") */}
                <div className="vista-panel rounded-[22px] p-3.5 flex flex-col justify-between gap-1.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-bold text-sm text-[#18201b]">
                      Kesehatan Ekosistem
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('schools')}
                      aria-label="Lihat detail sekolah"
                      className="text-xs font-semibold text-[#5d6b62] hover:text-[#18201b] cursor-pointer"
                    >
                      ···
                    </button>
                  </div>
                  <MiniEcosystemIslandSvg
                    labelTop="AI Perangkat"
                    labelLeft="QR Absen"
                    labelRight="Ujian CBT"
                  />
                  <div className="flex items-center justify-between text-xs pt-1.5 border-t border-[#edf2ee]">
                    <span className="text-[#6f7d74]">Status</span>
                    <span className="font-semibold text-[#3f6212] inline-flex items-center gap-1.5">
                      <span>Aktif</span>
                      <span className="w-6 h-3 rounded-full bg-[#92d63b] inline-block" />
                    </span>
                  </div>
                </div>

                {/* Card B: Deep Botanical Approval Status Panel (Reference "Global Pollution" Dark-Sage Card) */}
                <div className="vista-panel rounded-[22px] p-3.5 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between gap-1">
                    <h3 className="font-display font-bold text-sm text-[#18201b] truncate">
                      Status Akun
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('users')}
                      className="px-2 py-0.5 rounded-full border border-[#dce4de] bg-[#f7faf8] text-[10px] font-semibold text-[#1e2420] cursor-pointer whitespace-nowrap"
                    >
                      Kelola &gt;
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('users')}
                    data-testid="admin-users-pie-chart"
                    className="relative flex-1 min-h-[116px] rounded-2xl overflow-hidden text-left p-3 flex flex-col justify-end cursor-pointer group"
                    style={{
                      background:
                        'linear-gradient(150deg, #526451 0%, #3d4d3c 55%, #2f3c2f 100%)',
                    }}
                  >
                    {/* Botanical Stylized Archipelago / School Network Silhouettes */}
                    <svg
                      viewBox="0 0 180 96"
                      className="absolute inset-0 w-full h-full opacity-90 pointer-events-none"
                      aria-hidden="true"
                    >
                      <path
                        d="M12,32 C26,18 46,20 56,30 C64,38 52,50 38,48 C24,46 10,44 12,32 Z"
                        fill="#8fd13b"
                        opacity="0.72"
                      />
                      <path
                        d="M66,26 C84,14 114,16 126,28 C134,38 122,52 102,48 C84,44 58,38 66,26 Z"
                        fill="#a3e635"
                        opacity="0.88"
                      />
                      <path
                        d="M128,44 C144,36 164,42 168,54 C170,64 152,70 138,64 C126,58 120,50 128,44 Z"
                        fill="#7fc728"
                        opacity="0.75"
                      />
                      <circle cx="96" cy="32" r="3" fill="#ffffff" />
                      <circle cx="38" cy="36" r="2.5" fill="#d9f99d" />
                      <circle cx="148" cy="52" r="2.5" fill="#d9f99d" />
                    </svg>
                    <div className="relative z-10 rounded-xl bg-white/15 backdrop-blur-md border border-white/25 px-3 py-2 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold text-white leading-tight">
                          Approval User
                        </p>
                        <p className="text-[10px] text-[#d9f99d]">
                          {pendingUsers.length} menunggu · {inactiveUsersCount} nonaktif
                        </p>
                      </div>
                      <span className="font-mono text-sm font-bold text-white tabular-nums">
                        {Math.round((activeUsersCount / Math.max(users.length, 1)) * 100)}%
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              {/* Stacked Rounded-Block Efficiency Chart (Reference "Power Efficiency") */}
              <div className="flex-1">
                <StackedBlockBarChart
                  title="Indeks Kesiapan & Kehadiran"
                  subtitle="Kesiapan admin, hadir QR, dan ketuntasan KKTP per sekolah."
                  legend={['Admin Guru', 'Hadir QR', 'Tuntas KKTP']}
                  actionLabel="Sekolah >"
                  onAction={() => onNavigateTab('schools')}
                  items={qualityMetrics.map((m) => ({
                    label: m.shortName,
                    dark: m.adminReadiness,
                    lime: m.attendanceRate,
                    light: m.kktpPassRate,
                  }))}
                />
              </div>
            </div>
          </div>

          {/* ROW 3: INTERACTIVE FLOWCHART PEMANTAUAN MUTU PENDIDIKAN (BRIGHT AIRY) */}
          <div className="vista-panel rounded-[22px] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-base text-[#18201b]">
                  Flowchart Pemantauan Mutu Pendidikan (Live Data)
                </h2>
                <p className="text-xs text-[#6f7d74]">
                  Alur otomatis dari pendaftaran akun hingga validasi mutu pembelajaran di seluruh sekolah binaan.
                </p>
              </div>
              <span className="text-xs font-mono text-[#3f6212] font-semibold">
                {grabbedEntries.length} total entri terpantau
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-stretch">
              {[
                {
                  step: '01',
                  title: 'Registrasi Akun',
                  metric: `${users.length} Akun`,
                  sub: `${pendingUsers.length} menunggu approval`,
                  badge: 'bg-[#1e2420] text-[#a3e635]',
                },
                {
                  step: '02',
                  title: 'Approval Admin',
                  metric: `${activeUsersCount} Aktif`,
                  sub: `${inactiveUsersCount} nonaktif`,
                  badge: 'bg-[#365314] text-white',
                },
                {
                  step: '03',
                  title: 'Perangkat & AI',
                  metric: `${documents.length} Dokumen`,
                  sub: `${exams.length} paket soal CBT`,
                  badge: 'bg-[#4d7c0f] text-white',
                },
                {
                  step: '04',
                  title: 'QR Absen & Nilai',
                  metric: `Rata ${globalAvgScore}`,
                  sub: `Hadir ${globalAttendanceRate}% · ${totalStudentsAll} siswa`,
                  badge: 'bg-[#65a30d] text-white',
                },
                {
                  step: '05',
                  title: 'Supervisi & Mutu',
                  metric: `${supervisionNotes.filter((n) => n.status === 'Disetujui').length} Disetujui`,
                  sub: `${attempts.length} lembar CBT masuk`,
                  badge: 'bg-[#84cc16] text-[#14200c]',
                },
              ].map((node, index, arr) => (
                <div key={node.step} className="relative flex items-center">
                  <div className="w-full h-full rounded-2xl border border-[#e3ebe4] bg-[#f8fbf8] p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded-full ${node.badge}`}>
                        TAHAP {node.step}
                      </span>
                      {index < arr.length - 1 && (
                        <ArrowRight className="w-3.5 h-3.5 text-[#8a998f] hidden md:block" />
                      )}
                    </div>
                    <p className="font-display font-bold text-sm text-[#18201b]">{node.title}</p>
                    <p className="font-mono text-lg font-extrabold text-[#18201b] tabular-nums">
                      {node.metric}
                    </p>
                    <p className="text-[11px] text-[#607065]">{node.sub}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Schools & Quality Summary Table */}
          <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display font-bold text-sm text-slate-900">
                Daftar Sekolah, Kode Akses &amp; Indeks Mutu
              </h2>
              <span className="text-xs text-slate-500">Bagikan Kode Sekolah kepada guru saat pendaftaran</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-600 bg-white">
                  <tr>
                    <th className="text-left py-2.5 px-4 font-semibold">Satuan Pendidikan</th>
                    <th className="text-left py-2.5 px-4 font-semibold">Kode Sekolah</th>
                    <th className="text-right py-2.5 px-4 font-semibold">Nilai Rata</th>
                    <th className="text-right py-2.5 px-4 font-semibold">Kesiapan Admin</th>
                    <th className="text-right py-2.5 px-4 font-semibold">Akun</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {schools.map((sch) => {
                    const count = users.filter((u) => u.schoolId === sch.id).length;
                    const metric = qualityMetrics.find((m) => m.schoolId === sch.id);
                    return (
                      <tr key={sch.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-slate-900">{sch.name}</div>
                          <div className="text-xs text-slate-500">
                            NPSN {sch.npsn} · {sch.principalName}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs font-bold text-sky-800">
                          {sch.schoolCode}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs font-bold text-slate-900 tabular-nums">
                          {metric?.avgScore || 0}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs font-bold text-emerald-700 tabular-nums">
                          {metric?.adminReadiness || 0}%
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold tabular-nums">
                          {count} akun
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SCHOOLS */}
      {activeTab === 'schools' && (
        <div className="space-y-6">
          <div className="border-b border-slate-200 pb-4">
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Manajemen Sekolah &amp; Format Kop Surat NPSN
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Setiap sekolah memiliki ruang kerja dan kop surat resmi tersendiri agar guru lintas sekolah bekerja efisien.
            </p>
          </div>

          <form onSubmit={handleCreateSchool} className="vista-panel rounded-xl p-5 space-y-3.5">
            <h2 className="font-display font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-sky-700" />
              <span>Daftarkan Satuan Pendidikan Baru</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label htmlFor="sch-name" className="block text-xs font-semibold text-slate-700">
                  Nama Sekolah
                </label>
                <input
                  id="sch-name"
                  type="text"
                  required
                  value={schName}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSchName(next);
                    if (/\b(SD|SDN|SDS|MI|SMP|SMPN|MTS|SMA|SMAN|MAN|SMK)\b/i.test(next)) {
                      setSchLevel(inferEducationLevelFromName(next));
                    }
                  }}
                  placeholder="Contoh: SDN 2 Bandung / SMPN 1"
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="sch-level" className="block text-xs font-semibold text-slate-700">
                  Jenjang Pendidikan
                </label>
                <select
                  id="sch-level"
                  data-testid="admin-school-level-select"
                  value={schLevel}
                  onChange={(e) => setSchLevel(e.target.value as EducationLevel)}
                  className="vista-input w-full px-3 py-2 rounded-md text-sm font-semibold"
                >
                  {EDUCATION_LEVEL_OPTIONS.map((opt) => (
                    <option key={opt.level} value={opt.level}>
                      {opt.shortLabel} — {opt.gradeRangeLabel}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="sch-npsn" className="block text-xs font-semibold text-slate-700">
                  NPSN (ID Key Urat Data)
                </label>
                <input
                  id="sch-npsn"
                  type="text"
                  required
                  value={schNpsn}
                  onChange={(e) => setSchNpsn(e.target.value)}
                  placeholder="20219002"
                  className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono"
                />
                {schNpsn.trim().length >= 3 && (
                  <p className="text-[11px] font-mono text-[#3f6212]">
                    Key: <strong>{buildCanonicalSchoolIdFromNpsn(schNpsn)}</strong>
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <label htmlFor="sch-code" className="block text-xs font-semibold text-slate-700">
                  Kode Gabung (Opsional)
                </label>
                <input
                  id="sch-code"
                  type="text"
                  value={schCode}
                  onChange={(e) => setSchCode(e.target.value.toUpperCase())}
                  placeholder="Default = NPSN"
                  className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono uppercase"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="sch-reg" className="block text-xs font-semibold text-slate-700">
                  Kop Dinas Pendidikan / Pemerintah Daerah
                </label>
                <input
                  id="sch-reg"
                  type="text"
                  value={schRegency}
                  onChange={(e) => setSchRegency(e.target.value)}
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="sch-addr" className="block text-xs font-semibold text-slate-700">
                  Alamat Lengkap Sekolah
                </label>
                <input
                  id="sch-addr"
                  type="text"
                  value={schAddress}
                  onChange={(e) => setSchAddress(e.target.value)}
                  placeholder="Jl. Merdeka No. 12"
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="space-y-1">
                <label htmlFor="sch-kepsek" className="block text-xs font-semibold text-slate-700">
                  Nama Kepala Sekolah
                </label>
                <input
                  id="sch-kepsek"
                  type="text"
                  value={schPrincipal}
                  onChange={(e) => setSchPrincipal(e.target.value)}
                  placeholder="Drs. Nama Kepala Sekolah"
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="sch-nip" className="block text-xs font-semibold text-slate-700">
                  NIP Kepala Sekolah
                </label>
                <input
                  id="sch-nip"
                  type="text"
                  value={schPrincipalNip}
                  onChange={(e) => setSchPrincipalNip(e.target.value)}
                  placeholder="19720101..."
                  className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono"
                />
              </div>
              <button
                type="submit"
                className="vista-btn-primary py-2 px-4 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Simpan Sekolah Baru</span>
              </button>
            </div>

            <div className="pt-2 border-t border-slate-200">
              <p className="text-xs font-semibold text-slate-700 mb-2">Logo Kop Surat Sekolah</p>
              <SchoolLogoUploader
                logoUrl={schLogoUrl}
                schoolName={schName || 'Sekolah Baru'}
                onChangeLogo={setSchLogoUrl}
              />
            </div>
          </form>

          {/* Schools Selection & Bulk Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={allSchoolsSelected}
                onChange={(e) =>
                  setSelectedSchoolIds(e.target.checked ? schools.map((s) => s.id) : [])
                }
                className="w-4 h-4 rounded border-slate-300 accent-[#3f6212]"
              />
              <span>Pilih Semua Sekolah ({schools.length})</span>
            </label>
            {selectedSchoolIds.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[#3f6212]">
                  {selectedSchoolIds.length} sekolah dipilih
                </span>
                <button
                  type="button"
                  onClick={handleBulkDeleteSchoolsClick}
                  className="vista-btn-danger px-3 py-1 rounded text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Terpilih</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {schools.map((sch) => {
              const checked = selectedSchoolIds.includes(sch.id);
              return (
                <div
                  key={sch.id}
                  className={`vista-panel rounded-xl p-4 space-y-2.5 transition-colors ${
                    checked ? 'ring-2 ring-[#84cc16] bg-[#f8fdf2]' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        aria-label={`Pilih sekolah ${sch.name}`}
                        checked={checked}
                        onChange={(e) =>
                          setSelectedSchoolIds((prev) =>
                            e.target.checked
                              ? [...prev, sch.id]
                              : prev.filter((id) => id !== sch.id)
                          )
                        }
                        className="mt-1 w-4 h-4 rounded border-slate-300 accent-[#3f6212] shrink-0"
                      />
                      <SchoolLogoImage
                        logoUrl={sch.logoUrl}
                        schoolName={sch.name}
                        sizeClass="w-11 h-11"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-display font-bold text-base text-slate-900 truncate">
                            {sch.name}
                          </h3>
                          <span className="px-2 py-0.5 rounded bg-[#ecfccb] text-[#365314] border border-[#bef264] text-[10px] font-bold uppercase tracking-wide shrink-0">
                            {sch.educationLevel || inferEducationLevelFromName(sch.name)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 font-mono">
                          NPSN {sch.npsn} · Kode: <strong className="text-sky-800">{sch.schoolCode}</strong>
                        </p>
                        <p className="text-[11px] font-mono text-[#3f6212] mt-0.5">
                          ID Key: <strong>{sch.id}</strong>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSchool(sch.id, {
                          status: sch.status === 'active' ? 'inactive' : 'active',
                        })
                      }
                      className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer shrink-0 ${
                        sch.status === 'active' ? 'vista-btn-emerald' : 'vista-btn-secondary'
                      }`}
                    >
                      {sch.status === 'active' ? 'Aktif' : 'Nonaktif'}
                    </button>
                  </div>
                  <p className="text-xs text-slate-600">{sch.regencyHeader}</p>
                  <p className="text-xs text-slate-500">{sch.address}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                    <p className="text-xs text-slate-700">
                      Kepala Sekolah: <strong>{sch.principalName}</strong> (NIP {sch.principalNip})
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingSchool({ ...sch })}
                        className="vista-btn-secondary px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={schools.length <= 1}
                        onClick={() => {
                          onDeleteSchools([sch.id]);
                          setSelectedSchoolIds((prev) => prev.filter((id) => id !== sch.id));
                          flash(`Sekolah "${sch.name}" dihapus.`);
                        }}
                        className="vista-btn-danger px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: USER MANAGEMENT + APPROVAL + ACTIVATE/DEACTIVATE + DELETE */}
      {activeTab === 'users' && (
        <div className="space-y-6">
          <div className="border-b border-slate-200 pb-4">
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Manajemen Pengguna, Approval &amp; Hak Akses
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Setujui pendaftaran user baru, aktifkan atau nonaktifkan akun, ubah peran/sekolah, atau hapus akun secara permanen.
            </p>
          </div>

          {/* Pending Approvals Queue */}
          {pendingUsers.length > 0 && (
            <div className="rounded-xl border-2 border-amber-300 bg-amber-50/90 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-bold text-sm text-amber-950 flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-amber-700" />
                  <span>Antrean Persetujuan (Approval) Pendaftar Baru ({pendingUsers.length})</span>
                </h2>
                <span className="text-xs text-amber-800">
                  Akun berikut belum dapat login sebelum disetujui Admin.
                </span>
              </div>
              <div className="space-y-2">
                {pendingUsers.map((pu) => (
                  <div
                    key={pu.uid}
                    className="bg-white rounded-lg border border-amber-200 p-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-display font-bold text-sm text-slate-900">
                        {pu.displayName}{' '}
                        <span className="font-mono text-xs font-normal text-sky-800">
                          (@{pu.username})
                        </span>
                      </p>
                      <p className="text-xs text-slate-600">
                        {ROLE_TEXT[pu.role]} · {pu.schoolName} · {pu.subject} · {pu.email}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyUid === pu.uid}
                        onClick={() => handleStatusChange(pu, 'active')}
                        className="vista-btn-emerald px-3.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve {pu.username}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyUid === pu.uid}
                        onClick={() => handleDeleteClick(pu)}
                        className="vista-btn-danger px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Tolak &amp; Hapus
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Add User Form with Username & Password */}
          <form onSubmit={handleCreateUserSubmit} className="vista-panel rounded-xl p-5 space-y-3">
            <h2 className="font-display font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-sky-700" />
              <span>Tambah Pengguna Baru (Langsung Aktif)</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="au-username" className="block text-xs font-semibold text-slate-700">
                  Username Login
                </label>
                <input
                  id="au-username"
                  type="text"
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="misal: guru_dewi"
                  className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono"
                />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="au-pass" className="block text-xs font-semibold text-slate-700">
                  Kata Sandi (Min. 6)
                </label>
                <input
                  id="au-pass"
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Kata sandi awal"
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="au-name" className="block text-xs font-semibold text-slate-700">
                  Nama Lengkap
                </label>
                <input
                  id="au-name"
                  type="text"
                  required
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Nama lengkap & gelar"
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="au-email" className="block text-xs font-semibold text-slate-700">
                  Email
                </label>
                <input
                  id="au-email"
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="email@sekolah.sch.id"
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="au-jabatan-key" className="block text-xs font-semibold text-slate-700">
                  Jabatan (Key Indikator)
                </label>
                <select
                  id="au-jabatan-key"
                  data-testid="admin-jabatan-select"
                  value={newUserJabatanKey}
                  onChange={(e) => setNewUserJabatanKey(e.target.value)}
                  className="vista-input w-full px-2.5 py-2 rounded-md text-sm font-semibold"
                >
                  {JABATAN_KEY_OPTIONS.map((opt) => (
                    <option key={opt.jabatan} value={opt.jabatan}>
                      {opt.jabatan}
                    </option>
                  ))}
                  <option value="Admin">Admin</option>
                </select>
              </div>
              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="au-sch" className="block text-xs font-semibold text-slate-700">
                  Sekolah
                </label>
                {newUserJabatanKey === 'Admin' ? (
                  <div
                    id="au-sch"
                    className="vista-input w-full px-2.5 py-2 rounded-md text-xs text-slate-500 bg-slate-100"
                  >
                    — (Admin membawahi semua sekolah)
                  </div>
                ) : (
                  <select
                    id="au-sch"
                    value={newUserSchoolId}
                    onChange={(e) => setNewUserSchoolId(e.target.value)}
                    className="vista-input w-full px-2.5 py-2 rounded-md text-sm"
                  >
                    {schools.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="au-nip" className="block text-xs font-semibold text-slate-700">
                  NIP / NISN
                </label>
                <input
                  id="au-nip"
                  type="text"
                  value={newUserNip}
                  onChange={(e) => setNewUserNip(e.target.value)}
                  placeholder="Opsional"
                  className="vista-input w-full px-2.5 py-2 rounded-md text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="au-jabatan" className="block text-xs font-semibold text-slate-700">
                  Keterangan Mapel/Kelas
                </label>
                <input
                  id="au-jabatan"
                  type="text"
                  value={newUserJabatan}
                  onChange={(e) => setNewUserJabatan(e.target.value)}
                  placeholder="Opsional (VI B / PJOK / Pramuka)"
                  className="vista-input w-full px-2.5 py-2 rounded-md text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="w-full vista-btn-primary py-2 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Akun</span>
                </button>
              </div>
            </div>
          </form>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Cari pengguna"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari username, nama, email, atau sekolah..."
                className="vista-input w-full pl-9 pr-3 py-2 rounded-md text-sm"
              />
            </div>
            <select
              aria-label="Filter berdasarkan status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="vista-input px-3 py-2 rounded-md text-sm"
            >
              <option value="all">Semua Status</option>
              <option value="pending">Menunggu Approval</option>
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
            </select>
            <select
              aria-label="Filter berdasarkan peran"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="vista-input px-3 py-2 rounded-md text-sm"
            >
              <option value="all">Semua Peran</option>
              <option value="admin">Admin</option>
              <option value="kepala_sekolah">Kepala Sekolah</option>
              <option value="guru">Guru (User)</option>
              <option value="siswa">Siswa</option>
            </select>
            <select
              aria-label="Filter berdasarkan sekolah"
              value={schoolFilter}
              onChange={(e) => setSchoolFilter(e.target.value)}
              className="vista-input px-3 py-2 rounded-md text-sm"
            >
              <option value="all">Semua Sekolah</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Bulk Action Bar for Selected Users */}
          {selectedUserIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-lg bg-[#f3f9ec] border border-[#cde6ad] text-xs">
              <span className="font-semibold text-[#2d480d]">
                {selectedUserIds.length} pengguna dipilih
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedUserIds([])}
                  className="vista-btn-secondary px-2.5 py-1 rounded text-xs font-semibold cursor-pointer"
                >
                  Batal Pilih
                </button>
                <button
                  type="button"
                  disabled={busyUid === 'bulk'}
                  onClick={handleBulkDeleteUsersClick}
                  className="vista-btn-danger px-3 py-1 rounded text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Terpilih ({selectedUserIds.length})</span>
                </button>
              </div>
            </div>
          )}

          {/* Users Table */}
          <div className="border border-slate-200 rounded-lg overflow-x-auto bg-white">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="w-10 py-2.5 px-3 text-center">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua pengguna"
                      checked={allFilteredUsersSelected}
                      onChange={(e) =>
                        setSelectedUserIds(
                          e.target.checked ? selectableFilteredUsers.map((u) => u.uid) : []
                        )
                      }
                      className="w-4 h-4 rounded border-slate-300 accent-[#3f6212]"
                    />
                  </th>
                  <th className="text-left py-2.5 px-3 font-semibold">Pengguna &amp; Jabatan</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Peran</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Sekolah</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Status</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Aksi Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const st = STATUS_STYLE[u.status] || STATUS_STYLE.active;
                  const isSelf = u.uid === currentUserUid || u.username === 'admin';
                  const checked = selectedUserIds.includes(u.uid);
                  return (
                    <tr
                      key={u.uid}
                      className={`hover:bg-slate-50/70 ${checked ? 'bg-[#f8fdf2]' : ''}`}
                    >
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Pilih pengguna ${u.displayName}`}
                          disabled={isSelf}
                          checked={checked}
                          onChange={(e) =>
                            setSelectedUserIds((prev) =>
                              e.target.checked
                                ? [...prev, u.uid]
                                : prev.filter((id) => id !== u.uid)
                            )
                          }
                          className="w-4 h-4 rounded border-slate-300 accent-[#3f6212] disabled:opacity-35"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-medium text-slate-900">
                          {u.displayName}{' '}
                          <span className="font-mono text-xs text-sky-800">@{u.username}</span>
                        </p>
                        <p className="text-xs text-slate-500">
                          {u.email} · Jabatan: <span className="text-slate-700 font-medium">{u.subject || '-'}</span>
                        </p>
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          aria-label={`Ubah jabatan ${u.displayName}`}
                          disabled={isSelf}
                          value={inferJabatanFromProfile(u.role, u.teacherType, u.subject)}
                          onChange={(e) => {
                            const nextJabatan = e.target.value;
                            if (nextJabatan === 'Admin') {
                              onUpdateUser(u.uid, {
                                role: 'admin',
                                schoolId: 'ALL',
                                schoolName: '',
                                subject: 'Administrator Sistem',
                              });
                              return;
                            }
                            const mapped = resolveJabatanMapping(
                              nextJabatan as Parameters<typeof resolveJabatanMapping>[0]
                            );
                            onUpdateUser(u.uid, {
                              role: mapped.role,
                              teacherType: mapped.teacherType,
                              subject: nextJabatan,
                            });
                          }}
                          className="vista-input px-2 py-1 rounded text-xs font-semibold disabled:opacity-60"
                        >
                          {JABATAN_KEY_OPTIONS.map((opt) => (
                            <option key={opt.jabatan} value={opt.jabatan}>
                              {opt.jabatan}
                            </option>
                          ))}
                          <option value="Admin">Admin</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-3" data-testid={`user-school-cell-${u.username}`}>
                        {u.role === 'admin' ? (
                          <span
                            title="Admin membawahi semua sekolah"
                            className="text-xs text-slate-400 font-mono"
                          >
                            —
                          </span>
                        ) : (
                          <select
                            aria-label={`Ubah sekolah ${u.displayName}`}
                            value={u.schoolId}
                            onChange={(e) => {
                              const targetSch = schools.find((s) => s.id === e.target.value);
                              if (targetSch) {
                                onUpdateUser(u.uid, {
                                  schoolId: targetSch.id,
                                  schoolName: targetSch.name,
                                });
                              }
                            }}
                            className="vista-input px-2 py-1 rounded text-xs max-w-[190px]"
                          >
                            {schools.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-xs font-semibold whitespace-nowrap ${st.cls}`}
                        >
                          {st.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1 flex-nowrap justify-end">
                          {u.status === 'pending' ? (
                            <button
                              type="button"
                              disabled={busyUid === u.uid}
                              onClick={() => handleStatusChange(u, 'active')}
                              className="vista-btn-emerald px-2 py-1 rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              Approve
                            </button>
                          ) : !isSelf ? (
                            <button
                              type="button"
                              disabled={busyUid === u.uid}
                              onClick={() =>
                                handleStatusChange(u, u.status === 'active' ? 'inactive' : 'active')
                              }
                              className={`px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                                u.status === 'active'
                                  ? 'vista-btn-secondary text-amber-800'
                                  : 'vista-btn-emerald'
                              }`}
                            >
                              <Power className="w-3 h-3" />
                              <span>{u.status === 'active' ? 'Nonaktif' : 'Aktifkan'}</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400 px-1 flex items-center gap-1">
                              <ShieldCheck className="w-3.5 h-3.5" /> Utama
                            </span>
                          )}

                          <button
                            type="button"
                            aria-label={`Edit akun ${u.displayName}`}
                            onClick={() =>
                              setEditingUser({
                                uid: u.uid,
                                username: u.username,
                                isSelf,
                                displayName: u.displayName,
                                email: u.email,
                                nipOrNisn: u.nipOrNisn,
                                jabatan: u.subject,
                                role: u.role,
                                schoolId: u.role === 'admin' ? 'ALL' : u.schoolId || schools[0]?.id || '',
                                status: u.status,
                                newPassword: '',
                              })
                            }
                            className="vista-btn-secondary px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>

                          {!isSelf && (
                            <button
                              type="button"
                              aria-label={`Hapus akun ${u.displayName}`}
                              disabled={busyUid === u.uid}
                              onClick={() => handleDeleteClick(u)}
                              className="vista-btn-danger px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Hapus</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: PUSAT GRAB SEMUA DATA INPUT USER */}
      {activeTab === 'data_grab' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <p className="text-xs font-semibold text-sky-700">Audit &amp; Ekstraksi Data Terpusat</p>
              <h1 className="font-display text-2xl font-bold text-slate-900 mt-0.5">
                Pusat Grab Semua Input Data User
              </h1>
              <p className="text-sm text-slate-600 mt-0.5">
                Tarik (grab) seluruh data kelas, perangkat ajar AI, bank soal CBT, presensi QR, nilai siswa, dan jurnal mengajar yang diinput semua pengguna.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleGrabAllJson}
                className="vista-btn-primary px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Database className="w-3.5 h-3.5" />
                <span>Grab Semua (.json)</span>
              </button>
              <button
                type="button"
                onClick={handleGrabCsv}
                className="vista-btn-emerald px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Ekspor Audit (.csv)</span>
              </button>
              <button
                type="button"
                onClick={handleGrabQualityWord}
                className="vista-btn-secondary px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Laporan Mutu (.doc)</span>
              </button>
            </div>
          </div>

          {/* Grab Filters */}
          <div className="vista-panel rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label htmlFor="grab-school" className="block text-xs font-semibold text-slate-700">
                Filter Satuan Pendidikan
              </label>
              <select
                id="grab-school"
                value={grabSchoolFilter}
                onChange={(e) => setGrabSchoolFilter(e.target.value)}
                className="vista-input w-full px-3 py-2 rounded-md text-sm"
              >
                <option value="all">Semua Sekolah ({schools.length})</option>
                {schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="grab-user" className="block text-xs font-semibold text-slate-700">
                Filter Pemilik Data (Guru / User)
              </label>
              <select
                id="grab-user"
                value={grabUserFilter}
                onChange={(e) => setGrabUserFilter(e.target.value)}
                className="vista-input w-full px-3 py-2 rounded-md text-sm"
              >
                <option value="all">Semua Pengguna</option>
                {users
                  .filter((u) => u.role === 'guru' || u.role === 'kepala_sekolah')
                  .map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} (@{u.username})
                    </option>
                  ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="grab-cat" className="block text-xs font-semibold text-slate-700">
                Kategori Input Data
              </label>
              <select
                id="grab-cat"
                value={grabCategory}
                onChange={(e) =>
                  setGrabCategory(
                    e.target.value as 'all' | 'classrooms' | 'documents' | 'exams' | 'journals' | 'attempts'
                  )
                }
                className="vista-input w-full px-3 py-2 rounded-md text-sm"
              >
                <option value="all">Semua Kategori ({grabbedEntries.length})</option>
                <option value="classrooms">Data Kelas, Nilai &amp; Presensi</option>
                <option value="documents">Dokumen Perangkat Ajar AI</option>
                <option value="exams">Paket Soal Bergambar &amp; CBT</option>
                <option value="journals">Jurnal Mengajar Harian</option>
                <option value="attempts">Hasil Ujian CBT Siswa</option>
              </select>
            </div>
          </div>

          {/* Bulk Action Bar for Grabbed Data */}
          {selectedGrabKeys.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-lg bg-[#f3f9ec] border border-[#cde6ad] text-xs">
              <span className="font-semibold text-[#2d480d]">
                {selectedGrabKeys.length} data input dipilih
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedGrabKeys([])}
                  className="vista-btn-secondary px-2.5 py-1 rounded text-xs font-semibold cursor-pointer"
                >
                  Batal Pilih
                </button>
                <button
                  type="button"
                  onClick={handleBulkDeleteGrabClick}
                  className="vista-btn-danger px-3 py-1 rounded text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Terpilih ({selectedGrabKeys.length})</span>
                </button>
              </div>
            </div>
          )}

          {/* Grabbed Data Audit Table */}
          <div className="border border-slate-200 rounded-lg overflow-x-auto bg-white">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="w-10 py-2.5 px-3 text-center">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua data input"
                      checked={allGrabSelected}
                      onChange={(e) =>
                        setSelectedGrabKeys(
                          e.target.checked
                            ? grabbedEntries.map((r) => `${r.category}:${r.id}`)
                            : []
                        )
                      }
                      className="w-4 h-4 rounded border-slate-300 accent-[#3f6212]"
                    />
                  </th>
                  <th className="text-left py-2.5 px-3 font-semibold">Kategori</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Sekolah</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Pemilik / Subjek</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Judul &amp; Ringkasan Data</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Tanggal</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grabbedEntries.map((row) => {
                  const rowKey = `${row.category}:${row.id}`;
                  const checked = selectedGrabKeys.includes(rowKey);
                  return (
                    <tr
                      key={rowKey}
                      className={`hover:bg-slate-50/70 ${checked ? 'bg-[#f8fdf2]' : ''}`}
                    >
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Pilih data ${row.title}`}
                          checked={checked}
                          onChange={(e) =>
                            setSelectedGrabKeys((prev) =>
                              e.target.checked
                                ? [...prev, rowKey]
                                : prev.filter((k) => k !== rowKey)
                            )
                          }
                          className="w-4 h-4 rounded border-slate-300 accent-[#3f6212]"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-800 whitespace-nowrap">
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          {row.categoryLabel}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-700">{row.schoolName}</td>
                      <td className="py-2.5 px-3 text-xs font-medium text-slate-900">{row.ownerName}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900 text-xs">{row.title}</div>
                        <div className="text-xs text-slate-500">{row.detail}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-500 whitespace-nowrap">
                        {row.updatedAt}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingGrabItem({
                                category: row.category,
                                categoryLabel: row.categoryLabel,
                                id: row.id,
                                title: row.title,
                              })
                            }
                            className="vista-btn-secondary px-2 py-1 rounded text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteGrabbedItems([{ category: row.category, id: row.id }]);
                              setSelectedGrabKeys((prev) => prev.filter((k) => k !== rowKey));
                              flash(`Data "${row.title}" telah dihapus.`);
                            }}
                            className="vista-btn-danger px-2 py-1 rounded text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Hapus</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {grabbedEntries.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                      Tidak ada data input yang cocok dengan filter saat ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: EDIT PENGGUNA */}
      {editingUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Data Pengguna"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveUserEdit}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="font-display font-bold text-base text-slate-900">
                  Edit Pengguna (@{editingUser.username})
                </h2>
                <p className="text-xs text-slate-500">
                  Perbarui identitas, jabatan, peran, sekolah, atau kata sandi akun.
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal edit pengguna"
                onClick={() => setEditingUser(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={editingUser.displayName}
                  onChange={(e) =>
                    setEditingUser({ ...editingUser, displayName: e.target.value })
                  }
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Email</label>
                <input
                  type="email"
                  required
                  value={editingUser.email}
                  onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Jabatan</label>
                <input
                  type="text"
                  value={editingUser.jabatan}
                  onChange={(e) => setEditingUser({ ...editingUser, jabatan: e.target.value })}
                  placeholder="Guru / Kepala Sekolah / Staf TU"
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">NIP / NISN</label>
                <input
                  type="text"
                  value={editingUser.nipOrNisn}
                  onChange={(e) =>
                    setEditingUser({ ...editingUser, nipOrNisn: e.target.value })
                  }
                  className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Peran</label>
                <select
                  disabled={editingUser.isSelf}
                  value={editingUser.role}
                  onChange={(e) =>
                    setEditingUser({ ...editingUser, role: e.target.value as UserRole })
                  }
                  className="vista-input w-full px-3 py-2 rounded-md text-sm disabled:opacity-60"
                >
                  <option value="admin">Admin</option>
                  <option value="kepala_sekolah">Kepala Sekolah</option>
                  <option value="guru">Guru (User)</option>
                  <option value="siswa">Siswa</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Sekolah</label>
                {editingUser.role === 'admin' ? (
                  <div className="vista-input w-full px-3 py-2 rounded-md text-xs text-slate-500 bg-slate-100">
                    — (Membawahi Semua Sekolah)
                  </div>
                ) : (
                  <select
                    value={editingUser.schoolId}
                    onChange={(e) =>
                      setEditingUser({ ...editingUser, schoolId: e.target.value })
                    }
                    className="vista-input w-full px-3 py-2 rounded-md text-sm"
                  >
                    {schools.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Status Akun</label>
                <select
                  disabled={editingUser.isSelf}
                  value={editingUser.status}
                  onChange={(e) =>
                    setEditingUser({
                      ...editingUser,
                      status: e.target.value as UserAccountStatus,
                    })
                  }
                  className="vista-input w-full px-3 py-2 rounded-md text-sm disabled:opacity-60"
                >
                  <option value="active">Aktif</option>
                  <option value="pending">Menunggu Approval</option>
                  <option value="inactive">Nonaktif</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Reset Kata Sandi (Opsional)
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={editingUser.newPassword}
                  onChange={(e) =>
                    setEditingUser({ ...editingUser, newPassword: e.target.value })
                  }
                  placeholder="Kosongkan jika tetap"
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="vista-btn-secondary px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyUid === editingUser.uid}
                className="vista-btn-primary px-4 py-2 rounded-md text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: EDIT SEKOLAH & KOP SURAT */}
      {editingSchool && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Data Sekolah dan Kop Surat"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleSaveSchoolEdit}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl p-5 space-y-4 my-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="font-display font-bold text-base text-slate-900">
                  Edit Sekolah, Logo &amp; Kop Surat
                </h2>
                <p className="text-xs text-slate-500">
                  Perubahan otomatis memperbarui Kop Surat dan tanda tangan Kepala Sekolah saat dicetak.
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal edit sekolah"
                onClick={() => setEditingSchool(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Live Kop Surat + Principal Signature Preview */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
              <KopSuratBlock school={editingSchool} compact />
              <PrincipalSignatureBlock school={editingSchool} compact />
            </div>

            <SchoolLogoUploader
              logoUrl={editingSchool.logoUrl}
              schoolName={editingSchool.name}
              onChangeLogo={(logoUrl) => setEditingSchool({ ...editingSchool, logoUrl })}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1 sm:col-span-2 lg:col-span-1">
                <label className="block text-xs font-semibold text-slate-700">Nama Sekolah</label>
                <input
                  type="text"
                  required
                  value={editingSchool.name}
                  onChange={(e) => setEditingSchool({ ...editingSchool, name: e.target.value })}
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Jenjang</label>
                <select
                  data-testid="admin-edit-school-level-select"
                  value={editingSchool.educationLevel || inferEducationLevelFromName(editingSchool.name)}
                  onChange={(e) =>
                    setEditingSchool({
                      ...editingSchool,
                      educationLevel: e.target.value as EducationLevel,
                    })
                  }
                  className="vista-input w-full px-3 py-2 rounded-md text-sm font-semibold"
                >
                  {EDUCATION_LEVEL_OPTIONS.map((opt) => (
                    <option key={opt.level} value={opt.level}>
                      {opt.shortLabel} ({opt.gradeRangeLabel})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">NPSN (Key Data)</label>
                <input
                  type="text"
                  required
                  value={editingSchool.npsn}
                  onChange={(e) => setEditingSchool({ ...editingSchool, npsn: e.target.value })}
                  className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Kode Sekolah</label>
                <input
                  type="text"
                  required
                  value={editingSchool.schoolCode}
                  onChange={(e) =>
                    setEditingSchool({ ...editingSchool, schoolCode: e.target.value.toUpperCase() })
                  }
                  className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono uppercase"
                />
              </div>
            </div>
            <div className="px-3 py-2 rounded-lg bg-[#f4faec] border border-[#cde6ad] text-[11px] text-[#2c4414] font-mono">
              Urat Data ID Key Sekolah:{' '}
              <strong>{buildCanonicalSchoolIdFromNpsn(editingSchool.npsn || editingSchool.id)}</strong>{' '}
              — Mengubah NPSN otomatis menyelaraskan seluruh guru, kelas, siswa, dokumen, dan eskul sekolah ini.
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Kop Dinas</label>
                <input
                  type="text"
                  value={editingSchool.regencyHeader}
                  onChange={(e) =>
                    setEditingSchool({ ...editingSchool, regencyHeader: e.target.value })
                  }
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Alamat</label>
                <input
                  type="text"
                  value={editingSchool.address}
                  onChange={(e) =>
                    setEditingSchool({ ...editingSchool, address: e.target.value })
                  }
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Nama Kepala Sekolah
                </label>
                <input
                  type="text"
                  value={editingSchool.principalName}
                  onChange={(e) =>
                    setEditingSchool({ ...editingSchool, principalName: e.target.value })
                  }
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  NIP Kepala Sekolah
                </label>
                <input
                  type="text"
                  value={editingSchool.principalNip}
                  onChange={(e) =>
                    setEditingSchool({ ...editingSchool, principalNip: e.target.value })
                  }
                  className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingSchool(null)}
                className="vista-btn-secondary px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="vista-btn-primary px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
              >
                Simpan Kop &amp; Sekolah
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: EDIT GRABBED DATA */}
      {editingGrabItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Data Input User"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveGrabEdit}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="font-display font-bold text-base text-slate-900">
                  Edit {editingGrabItem.categoryLabel}
                </h2>
                <p className="text-xs text-slate-500">Perbarui judul / nama entri data.</p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal edit data"
                onClick={() => setEditingGrabItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">
                Judul / Topik Data
              </label>
              <input
                type="text"
                required
                value={editingGrabItem.title}
                onChange={(e) =>
                  setEditingGrabItem({ ...editingGrabItem, title: e.target.value })
                }
                className="vista-input w-full px-3 py-2 rounded-md text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingGrabItem(null)}
                className="vista-btn-secondary px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="vista-btn-primary px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
