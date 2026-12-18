import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Lock,
  LogIn,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  EducationLevel,
  ExamPackage,
  JabatanKey,
  School,
  TeacherAssignmentType,
  UserRole,
} from '../types';
import { buildCanonicalSchoolIdFromNpsn } from '../utils/academicLogic';
import {
  EDUCATION_LEVEL_OPTIONS,
  inferEducationLevelFromName,
  JABATAN_KEY_OPTIONS,
  resolveJabatanMapping,
} from '../utils/kurikulum2026';
import { LoginMascot } from './LoginMascot';

interface AuthScreenProps {
  schools: School[];
  exams: ExamPackage[];
  needsAdminSetup: boolean;
  backendAuthAvailable: boolean;
  pendingCount: number;
  googleLoading: boolean;
  authLoading: boolean;
  authError: string;
  authErrorActualRole?: UserRole | null;
  authSuccess: string;
  onClaimAdmin: (password: string) => Promise<void>;
  onUsernameLogin: (username: string, password: string, role: UserRole) => Promise<void>;
  onGoogleLogin: (preferredRole?: UserRole) => void;
  onGoogleRegister: (payload: {
    displayName?: string;
    role: UserRole;
    schoolId: string;
    schoolCodeOrNpsn?: string;
    schoolName?: string;
    educationLevel?: EducationLevel;
    nipOrNisn: string;
    subject: string;
    teacherType?: TeacherAssignmentType;
  }) => void;
  onRegisterAccount: (payload: {
    username: string;
    password: string;
    displayName: string;
    email: string;
    role: UserRole;
    schoolId: string;
    schoolCodeOrNpsn?: string;
    schoolName?: string;
    educationLevel?: EducationLevel;
    nipOrNisn: string;
    subject: string;
    teacherType?: TeacherAssignmentType;
  }) => Promise<boolean>;
  onQuickStudentCbt: (studentName: string, studentClass: string, cbtCode: string) => void;
}

const LOGIN_ROLES: Array<{ role: UserRole; label: string; icon: React.ReactNode }> = [
  { role: 'admin', label: 'Admin', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { role: 'kepala_sekolah', label: 'Kepala Sekolah', icon: <UserCheck className="w-3.5 h-3.5" /> },
  { role: 'guru', label: 'Guru', icon: <Users className="w-3.5 h-3.5" /> },
  { role: 'siswa', label: 'Siswa', icon: <GraduationCap className="w-3.5 h-3.5" /> },
];

const ROLE_DISPLAY: Record<UserRole, string> = {
  admin: 'Admin',
  kepala_sekolah: 'Kepala Sekolah',
  guru: 'Guru',
  siswa: 'Siswa',
};

export const AuthScreen: React.FC<AuthScreenProps> = ({
  schools,
  exams,
  needsAdminSetup,
  backendAuthAvailable,
  pendingCount,
  googleLoading,
  authLoading,
  authError,
  authErrorActualRole,
  authSuccess,
  onClaimAdmin,
  onUsernameLogin,
  onGoogleLogin,
  onGoogleRegister,
  onRegisterAccount,
  onQuickStudentCbt,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'cbt'>('login');

  // First-run Admin Setup state
  const [adminSetupPass, setAdminSetupPass] = useState('');
  const [adminSetupConfirm, setAdminSetupConfirm] = useState('');
  const [setupError, setSetupError] = useState('');

  // Role-based Username & Password login state
  const [selectedRole, setSelectedRole] = useState<UserRole>('guru');
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);

  // Registration state
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regJabatanKey, setRegJabatanKey] = useState<JabatanKey>('Wali Kelas');
  const [regSchoolId, setRegSchoolId] = useState(schools[0]?.id || '');
  const [regSchoolCodeInput, setRegSchoolCodeInput] = useState('');
  const [regNewSchoolName, setRegNewSchoolName] = useState('');
  const [regNewSchoolLevel, setRegNewSchoolLevel] = useState<EducationLevel>('SMP');
  const [regNip, setRegNip] = useState('');
  const [regJabatanDetail, setRegJabatanDetail] = useState('');
  const [regError, setRegError] = useState('');

  // Quick Student CBT state
  const [cbtStudentName, setCbtStudentName] = useState('');
  const [cbtStudentClass, setCbtStudentClass] = useState('VII A');
  const [cbtCode, setCbtCode] = useState(exams.find((e) => e.isPublishedCbt)?.cbtCode || 'MAT-VII202');
  const [cbtError, setCbtError] = useState('');

  const matchedSchoolByCode = useMemo(() => {
    const clean = regSchoolCodeInput.trim().toUpperCase();
    if (!clean) return null;
    return (
      schools.find(
        (s) => s.schoolCode.toUpperCase() === clean || s.npsn.toUpperCase() === clean
      ) || null
    );
  }, [regSchoolCodeInput, schools]);

  const isNewSchoolCode = regSchoolCodeInput.trim().length >= 3 && !matchedSchoolByCode;

  useEffect(() => {
    if (schools.length > 0 && !schools.some((s) => s.id === regSchoolId)) {
      setRegSchoolId(schools[0].id);
    }
  }, [schools, regSchoolId]);

  const handleGoogleRegisterClick = () => {
    setRegError('');
    const cleanCode = regSchoolCodeInput.trim().toUpperCase();
    if (cleanCode && cleanCode.length < 3) {
      setRegError('Kode sekolah / NPSN minimal 3 karakter.');
      return;
    }
    const resolvedSchoolId = matchedSchoolByCode?.id || regSchoolId;
    if (!cleanCode && !resolvedSchoolId) {
      setRegError('Pilih sekolah dari daftar atau masukkan Kode Sekolah / NPSN Anda.');
      return;
    }
    const mapped = resolveJabatanMapping(regJabatanKey);
    const detail = regJabatanDetail.trim();
    const subjectLabel = detail ? `${regJabatanKey} — ${detail}` : regJabatanKey;

    onGoogleRegister({
      displayName: regName.trim() || undefined,
      role: mapped.role,
      schoolId: resolvedSchoolId,
      schoolCodeOrNpsn: cleanCode || undefined,
      schoolName: isNewSchoolCode ? regNewSchoolName.trim() || undefined : matchedSchoolByCode?.name,
      educationLevel: isNewSchoolCode ? regNewSchoolLevel : matchedSchoolByCode?.educationLevel,
      nipOrNisn: regNip.trim() || '-',
      subject: subjectLabel,
      teacherType: mapped.teacherType,
    });
  };

  const handleClaimAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError('');
    if (adminSetupPass.length < 6) {
      setSetupError('Kata sandi Admin minimal 6 karakter.');
      return;
    }
    if (adminSetupPass !== adminSetupConfirm) {
      setSetupError('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    await onClaimAdmin(adminSetupPass);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginUsername.trim() || !loginPassword) return;
    await onUsernameLogin(loginUsername.trim().toLowerCase(), loginPassword, selectedRole);
  };

  const handleSwitchRoleAndRetry = async (targetRole: UserRole) => {
    setSelectedRole(targetRole);
    if (loginUsername.trim() && loginPassword) {
      await onUsernameLogin(loginUsername.trim().toLowerCase(), loginPassword, targetRole);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError('');

    const cleanUsername = regUsername.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
      setRegError('Username minimal 3 karakter (huruf kecil, angka, titik, _ atau -).');
      return;
    }
    if (regPassword.length < 6) {
      setRegError('Kata sandi minimal 6 karakter.');
      return;
    }
    if (regName.trim().length < 3) {
      setRegError('Nama lengkap minimal 3 karakter.');
      return;
    }
    if (!regEmail.trim() || !regEmail.includes('@')) {
      setRegError('Masukkan alamat email yang valid.');
      return;
    }

    const cleanCode = regSchoolCodeInput.trim().toUpperCase();
    if (cleanCode && cleanCode.length < 3) {
      setRegError('Kode sekolah / NPSN minimal 3 karakter.');
      return;
    }

    const resolvedSchoolId = matchedSchoolByCode?.id || regSchoolId;
    if (!cleanCode && !resolvedSchoolId) {
      setRegError('Pilih sekolah dari daftar atau masukkan Kode Sekolah / NPSN Anda.');
      return;
    }

    const mapped = resolveJabatanMapping(regJabatanKey);
    const detail = regJabatanDetail.trim();
    const subjectLabel = detail ? `${regJabatanKey} — ${detail}` : regJabatanKey;

    const ok = await onRegisterAccount({
      username: cleanUsername,
      password: regPassword,
      displayName: regName.trim(),
      email: regEmail.trim().toLowerCase(),
      role: mapped.role,
      schoolId: resolvedSchoolId,
      schoolCodeOrNpsn: cleanCode || undefined,
      schoolName: isNewSchoolCode ? regNewSchoolName.trim() || undefined : matchedSchoolByCode?.name,
      educationLevel: isNewSchoolCode ? regNewSchoolLevel : matchedSchoolByCode?.educationLevel,
      nipOrNisn: regNip.trim() || '-',
      subject: subjectLabel,
      teacherType: mapped.teacherType,
    });

    if (ok) {
      setRegUsername('');
      setRegPassword('');
      setRegName('');
      setRegEmail('');
      setRegNip('');
      setRegJabatanDetail('');
      setRegSchoolCodeInput('');
      setRegNewSchoolName('');
      setRegNewSchoolLevel('SMP');
      setSelectedRole(mapped.role);
      setMode('login');
      setLoginUsername(cleanUsername);
      setLoginPassword('');
    }
  };

  const handleQuickCbtSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCbtError('');
    if (cbtStudentName.trim().length < 2) {
      setCbtError('Masukkan nama lengkap siswa sebelum mulai ujian.');
      return;
    }
    const code = cbtCode.trim().toUpperCase();
    const exists = exams.find((ex) => ex.cbtCode.toUpperCase() === code && ex.isPublishedCbt);
    if (!exists) {
      setCbtError(`Kode ujian "${code}" tidak ditemukan atau belum diterbitkan.`);
      return;
    }
    onQuickStudentCbt(cbtStudentName.trim(), cbtStudentClass.trim() || 'VII A', code);
  };

  return (
    <div className="vista-desktop min-h-screen flex flex-col justify-between">
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-8 pb-14">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Hero Bright Botanical Glass Showcase + Animated Mascot */}
          <section className="lg:col-span-6 eco-hero-banner rounded-[26px] overflow-hidden flex flex-col justify-between">
            <div className="px-6 py-4 border-b border-white/70 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#1e2420] text-[#a3e635] flex items-center justify-center shadow-xs">
                  <BookOpen className="w-4 h-4" />
                </div>
                <span className="font-display font-bold text-sm text-[#162019]">
                  KapurAero — Platform Sekolah Terpadu
                </span>
              </div>
              <span className="text-xs font-mono font-semibold text-[#3f6212]">Kurikulum Merdeka</span>
            </div>

            <div className="p-5 sm:p-7 flex-1 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#3f6212]">
                    Multi-Sekolah Berbasis NPSN · AI, Absensi QR &amp; CBT
                  </p>
                  <h1 className="font-display text-2xl sm:text-[30px] font-extrabold text-[#162019] tracking-tight leading-tight text-balance">
                    Satu aplikasi, administrasi guru satu semester beres.
                  </h1>
                </div>

                {/* Expressive Animated Cartoon Mascot */}
                <LoginMascot
                  mode={mode}
                  selectedRole={selectedRole}
                  isPasswordHiddenTyping={passwordFocused && !showLoginPass}
                />

                {/* 4 Clean Highlights */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[#4a5b50]">
                  <div className="eco-glass-tile rounded-2xl p-3 space-y-1">
                    <p className="font-semibold text-[#18201b]">1. Daftar NPSN Mandiri</p>
                    <p className="leading-relaxed">
                      Input kode sekolah / NPSN sendiri—pengguna lain dari sekolah yang sama otomatis terhubung.
                    </p>
                  </div>
                  <div className="eco-glass-tile rounded-2xl p-3 space-y-1">
                    <p className="font-semibold text-[#18201b]">2. Administrasi AI &amp; CBT</p>
                    <p className="leading-relaxed">
                      Susun CP, TP, ATP, Prota, Promes, Modul Ajar, LKPD, serta soal bergambar siap CBT &amp; cetak.
                    </p>
                  </div>
                  <div className="eco-glass-tile rounded-2xl p-3 space-y-1">
                    <p className="font-semibold text-[#18201b]">3. Absensi QR + WA Wali</p>
                    <p className="leading-relaxed">
                      Scan QR otomatis tercatat hadir, kelola S/I/A, lalu kirim laporan kehadiran &amp; nilai ke WA.
                    </p>
                  </div>
                  <div className="eco-glass-tile rounded-2xl p-3 space-y-1">
                    <p className="font-semibold text-[#18201b]">4. Kop Logo &amp; TTD Resmi</p>
                    <p className="leading-relaxed">
                      Setiap dokumen cetak dilengkapi logo sekolah serta tanda tangan Kepala Sekolah dan NIP.
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-white/60 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4a5b50]">
                <span>{schools.length} Sekolah Terdaftar</span>
                <span aria-hidden="true">·</span>
                <span>18 Modul Guru</span>
                <span aria-hidden="true">·</span>
                <span>QR Absensi &amp; WA Wali</span>
              </div>
            </div>
          </section>

          {/* Right Auth / Register / CBT Crisp White Window */}
          <section className="lg:col-span-6 bg-white border border-white rounded-[26px] shadow-[0_18px_50px_rgba(18,32,23,0.08)] overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[#e8efe9] flex items-center justify-between gap-2 bg-[#f8fbf9]">
              <span className="font-display font-bold text-sm text-[#18201b] whitespace-nowrap">
                Portal Pengguna
              </span>
              <div className="flex items-center gap-1 p-1 bg-[#eaf0eb] rounded-xl border border-[#dce5de]">
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    mode === 'login' ? 'vista-btn-primary text-white' : 'text-[#526258] hover:text-[#18201b]'
                  }`}
                >
                  Masuk
                </button>
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    mode === 'register' ? 'vista-btn-primary text-white' : 'text-[#526258] hover:text-[#18201b]'
                  }`}
                >
                  Daftar Baru
                </button>
                <button
                  type="button"
                  onClick={() => setMode('cbt')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    mode === 'cbt' ? 'vista-btn-primary text-white' : 'text-[#526258] hover:text-[#18201b]'
                  }`}
                >
                  Kode CBT
                </button>
              </div>
            </div>

            <div className="p-6 sm:p-7 flex-1 bg-white flex flex-col justify-between space-y-5">
              {mode === 'login' && (
                <div className="space-y-4">
                  {needsAdminSetup ? (
                    <form onSubmit={handleClaimAdminSubmit} className="space-y-4">
                      <div className="p-3.5 rounded-xl bg-[#f3f9ec] border border-[#cde6ad] space-y-1">
                        <div className="flex items-center gap-2 text-[#2d480d] font-display font-bold text-sm">
                          <ShieldCheck className="w-4 h-4 text-[#4d7c0f] shrink-0" />
                          <span>Pengaturan Awal Kata Sandi Admin</span>
                        </div>
                        <p className="text-xs text-[#4a5b50] leading-relaxed">
                          Tetapkan kata sandi utama untuk akun Admin pertama kali. Kata sandi dienkripsi di server.
                        </p>
                      </div>

                      {(setupError || authError) && (
                        <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                          {setupError || authError}
                        </div>
                      )}

                      <div className="space-y-1">
                        <label htmlFor="setup-admin-user" className="block text-xs font-semibold text-slate-700">
                          Username Admin Utama
                        </label>
                        <input
                          id="setup-admin-user"
                          type="text"
                          readOnly
                          value="admin"
                          className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono bg-slate-100 text-slate-700"
                        />
                      </div>

                      <div className="space-y-1">
                        <label htmlFor="setup-admin-pass" className="block text-xs font-semibold text-slate-700">
                          Buat Kata Sandi Admin Baru (Min. 6 Karakter)
                        </label>
                        <input
                          id="setup-admin-pass"
                          type="password"
                          required
                          minLength={6}
                          value={adminSetupPass}
                          onChange={(e) => setAdminSetupPass(e.target.value)}
                          placeholder="Masukkan kata sandi pilihan Anda"
                          className="vista-input w-full px-3 py-2.5 rounded-md text-sm"
                        />
                      </div>

                      <div className="space-y-1">
                        <label htmlFor="setup-admin-confirm" className="block text-xs font-semibold text-slate-700">
                          Konfirmasi Kata Sandi Admin
                        </label>
                        <input
                          id="setup-admin-confirm"
                          type="password"
                          required
                          minLength={6}
                          value={adminSetupConfirm}
                          onChange={(e) => setAdminSetupConfirm(e.target.value)}
                          placeholder="Ulangi kata sandi"
                          className="vista-input w-full px-3 py-2.5 rounded-md text-sm"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={authLoading}
                        className="w-full vista-btn-primary py-3 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        <ShieldCheck className="w-4 h-4 text-[#a3e635]" />
                        <span>{authLoading ? 'Menyimpan Enkripsi...' : 'Simpan Sandi & Masuk sebagai Admin'}</span>
                      </button>
                    </form>
                  ) : (
                    <>
                      <div>
                        <h2 className="font-display text-xl font-bold text-[#18201b]">
                          Masuk sebagai {ROLE_DISPLAY[selectedRole]}
                        </h2>
                        <p className="text-xs text-[#5d6b62] mt-1">
                          {backendAuthAvailable
                            ? 'Pilih peran Anda lalu masukkan username dan kata sandi akun yang telah aktif.'
                            : 'Pilih peran Anda lalu masuk dengan Akun Google agar data sekolah tersinkron di semua perangkat.'}
                        </p>
                      </div>

                      {/* Clean Role Selector — Role Labels Only (No Small Username Hints) */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#3f4e45]">Pilih Peran Akses</span>
                          {pendingCount > 0 && (
                            <span className="font-mono text-[11px] font-semibold text-amber-700">
                              {pendingCount} menunggu approval
                            </span>
                          )}
                        </div>
                        <div
                          role="radiogroup"
                          aria-label="Pilih peran login"
                          className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                        >
                          {LOGIN_ROLES.map((item) => {
                            const active = selectedRole === item.role;
                            return (
                              <button
                                key={item.role}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                data-testid={`role-chip-${item.role}`}
                                onClick={() => setSelectedRole(item.role)}
                                className={`px-1.5 py-2.5 rounded-xl text-[11px] font-semibold cursor-pointer flex flex-col items-center justify-center gap-1 transition-all border ${
                                  active
                                    ? 'bg-[#1e2420] border-[#1e2420] text-white shadow-sm'
                                    : 'bg-[#f6faf7] border-[#dce5de] text-[#35443b] hover:border-[#8fd13b] hover:bg-white'
                                }`}
                              >
                                <span className={active ? 'text-[#a3e635]' : 'text-[#4d7c0f]'}>
                                  {item.icon}
                                </span>
                                <span className="leading-tight text-center whitespace-nowrap">{item.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {authSuccess && (
                        <div
                          role="status"
                          className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{authSuccess}</span>
                        </div>
                      )}

                      {authError && (
                        <div
                          role="alert"
                          className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 space-y-2"
                        >
                          <p>{authError}</p>
                          {authErrorActualRole && (
                            <button
                              type="button"
                              onClick={() => handleSwitchRoleAndRetry(authErrorActualRole)}
                              className="px-3 py-1.5 rounded-lg bg-[#1e2420] text-[#a3e635] text-xs font-semibold cursor-pointer hover:opacity-90"
                            >
                              Alihkan ke peran {ROLE_DISPLAY[authErrorActualRole]} &amp; Masuk
                            </button>
                          )}
                        </div>
                      )}

                      {!backendAuthAvailable ? (
                        <div className="space-y-3">
                          <button
                            type="button"
                            disabled={googleLoading}
                            data-testid="google-cloud-primary-btn"
                            onClick={() => onGoogleLogin(selectedRole)}
                            className="w-full vista-btn-primary py-3 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                          >
                            <LogIn className="w-4 h-4 text-[#a3e635]" />
                            <span>
                              {googleLoading
                                ? 'Menghubungkan ke Google...'
                                : `Masuk dengan Akun Google (${ROLE_DISPLAY[selectedRole]})`}
                            </span>
                          </button>
                          <p className="text-[11px] text-[#5d6b62] leading-relaxed bg-[#f4faec] border border-[#d6e8bf] rounded-xl px-3 py-2">
                            Mode Cloud lintas perangkat aktif. Gunakan <strong>Akun Google</strong> agar data sekolah, siswa, dan nilai Anda selalu terbuka di laptop atau HP mana pun.
                          </p>
                          <details className="rounded-xl border border-[#e5ede7] bg-[#f9fbfa] px-3 py-2 text-xs text-[#5d6b62]">
                            <summary className="cursor-pointer font-semibold text-[#3f4e45] select-none">
                              Login username &amp; kata sandi (khusus server lokal)
                            </summary>
                            <form onSubmit={handleLoginSubmit} className="space-y-3 pt-3">
                              <div className="space-y-1">
                                <label htmlFor="login-username" className="block text-xs font-semibold text-[#3f4e45]">
                                  Username atau Email
                                </label>
                                <div className="relative">
                                  <User className="w-4 h-4 text-[#7c8c82] absolute left-3 top-1/2 -translate-y-1/2" />
                                  <input
                                    id="login-username"
                                    type="text"
                                    required
                                    autoComplete="username"
                                    value={loginUsername}
                                    onChange={(e) => setLoginUsername(e.target.value)}
                                    placeholder={`Masukkan username ${ROLE_DISPLAY[selectedRole]}`}
                                    className="vista-input w-full pl-9 pr-3 py-2 rounded-xl text-sm"
                                  />
                                </div>
                              </div>
                              <div className="space-y-1">
                                <label htmlFor="login-password" className="block text-xs font-semibold text-[#3f4e45]">
                                  Kata Sandi
                                </label>
                                <div className="relative">
                                  <Lock className="w-4 h-4 text-[#7c8c82] absolute left-3 top-1/2 -translate-y-1/2" />
                                  <input
                                    id="login-password"
                                    type={showLoginPass ? 'text' : 'password'}
                                    required
                                    autoComplete="current-password"
                                    value={loginPassword}
                                    onFocus={() => setPasswordFocused(true)}
                                    onBlur={() => setPasswordFocused(false)}
                                    onChange={(e) => setLoginPassword(e.target.value)}
                                    placeholder="Masukkan kata sandi akun"
                                    className="vista-input w-full pl-9 pr-10 py-2 rounded-xl text-sm"
                                  />
                                  <button
                                    type="button"
                                    aria-label={showLoginPass ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                                    onClick={() => setShowLoginPass((prev) => !prev)}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7c8c82] hover:text-[#18201b] cursor-pointer"
                                  >
                                    {showLoginPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                  </button>
                                </div>
                              </div>
                              <button
                                type="submit"
                                disabled={authLoading}
                                className="w-full vista-btn-secondary py-2 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                              >
                                <LogIn className="w-3.5 h-3.5 text-[#4d7c0f]" />
                                <span>{authLoading ? 'Memverifikasi...' : `Masuk sebagai ${ROLE_DISPLAY[selectedRole]}`}</span>
                              </button>
                            </form>
                          </details>
                        </div>
                      ) : (
                        <>
                          <form onSubmit={handleLoginSubmit} className="space-y-3.5">
                            <div className="space-y-1">
                              <label htmlFor="login-username" className="block text-xs font-semibold text-[#3f4e45]">
                                Username atau Email
                              </label>
                              <div className="relative">
                                <User className="w-4 h-4 text-[#7c8c82] absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                  id="login-username"
                                  type="text"
                                  required
                                  autoComplete="username"
                                  value={loginUsername}
                                  onChange={(e) => setLoginUsername(e.target.value)}
                                  placeholder={`Masukkan username ${ROLE_DISPLAY[selectedRole]}`}
                                  className="vista-input w-full pl-9 pr-3 py-2.5 rounded-xl text-sm"
                                />
                              </div>
                            </div>

                            <div className="space-y-1">
                              <label htmlFor="login-password" className="block text-xs font-semibold text-[#3f4e45]">
                                Kata Sandi
                              </label>
                              <div className="relative">
                                <Lock className="w-4 h-4 text-[#7c8c82] absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                  id="login-password"
                                  type={showLoginPass ? 'text' : 'password'}
                                  required
                                  autoComplete="current-password"
                                  value={loginPassword}
                                  onFocus={() => setPasswordFocused(true)}
                                  onBlur={() => setPasswordFocused(false)}
                                  onChange={(e) => setLoginPassword(e.target.value)}
                                  placeholder="Masukkan kata sandi akun"
                                  className="vista-input w-full pl-9 pr-10 py-2.5 rounded-xl text-sm"
                                />
                                <button
                                  type="button"
                                  aria-label={showLoginPass ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                                  onClick={() => setShowLoginPass((prev) => !prev)}
                                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7c8c82] hover:text-[#18201b] cursor-pointer"
                                >
                                  {showLoginPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                              </div>
                            </div>

                            <button
                              type="submit"
                              disabled={authLoading}
                              className="w-full vista-btn-primary py-2.5 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                            >
                              <LogIn className="w-4 h-4 text-[#a3e635]" />
                              <span>
                                {authLoading ? 'Memverifikasi Akun...' : `Masuk sebagai ${ROLE_DISPLAY[selectedRole]}`}
                              </span>
                            </button>
                          </form>

                          <div className="relative py-0.5">
                            <div className="absolute inset-0 flex items-center">
                              <div className="w-full border-t border-[#e5ede7]" />
                            </div>
                            <div className="relative flex justify-center">
                              <span className="bg-white px-3 text-xs text-[#6f7d74]">Atau sinkronisasi Google</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={googleLoading}
                            onClick={() => onGoogleLogin(selectedRole)}
                            className="w-full vista-btn-secondary py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                          >
                            <LogIn className="w-3.5 h-3.5 text-[#4d7c0f]" />
                            <span>
                              {googleLoading ? 'Menghubungkan ke Google...' : 'Masuk dengan Akun Google (Cloud)'}
                            </span>
                          </button>
                        </>
                      )}

                      <div className="pt-2 border-t border-[#e5ede7] flex items-center justify-between text-xs text-[#5d6b62]">
                        <span>Belum punya akun sekolah?</span>
                        <button
                          type="button"
                          onClick={() => setMode('register')}
                          className="font-semibold text-[#3f6212] hover:underline cursor-pointer"
                        >
                          Daftar Pengguna Baru
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {mode === 'register' && (
                <form onSubmit={handleRegisterSubmit} className="space-y-3">
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#18201b]">
                      Pendaftaran Pengguna Baru
                    </h2>
                    <p className="text-xs text-[#5d6b62] mt-0.5">
                      Input Kode Sekolah / NPSN Anda sendiri — jika belum terdaftar, sistem otomatis membuatkannya sebagai patokan bersama rekan satu sekolah.
                    </p>
                  </div>

                  {(regError || authError) && (
                    <div role="alert" className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                      {regError || authError}
                    </div>
                  )}

                  {backendAuthAvailable && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label htmlFor="reg-username" className="block text-xs font-semibold text-[#3f4e45]">
                          Username Login
                        </label>
                        <input
                          id="reg-username"
                          type="text"
                          required={backendAuthAvailable}
                          value={regUsername}
                          onChange={(e) => setRegUsername(e.target.value)}
                          placeholder="Buat username unik"
                          className="vista-input w-full px-3 py-2 rounded-lg text-sm font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="reg-password" className="block text-xs font-semibold text-[#3f4e45]">
                          Kata Sandi (Min. 6 Karakter)
                        </label>
                        <input
                          id="reg-password"
                          type="password"
                          required={backendAuthAvailable}
                          minLength={6}
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder="Buat kata sandi aman"
                          className="vista-input w-full px-3 py-2 rounded-lg text-sm"
                        />
                      </div>
                    </div>
                  )}

                  <div className={`grid grid-cols-1 ${backendAuthAvailable ? 'sm:grid-cols-2' : ''} gap-2.5`}>
                    <div className="space-y-1">
                      <label htmlFor="reg-name" className="block text-xs font-semibold text-[#3f4e45]">
                        Nama Lengkap &amp; Gelar
                      </label>
                      <input
                        id="reg-name"
                        type="text"
                        required={backendAuthAvailable}
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Contoh: Budi Hartono, S.Pd."
                        className="vista-input w-full px-3 py-2 rounded-lg text-sm"
                      />
                    </div>
                    {backendAuthAvailable && (
                      <div className="space-y-1">
                        <label htmlFor="reg-email" className="block text-xs font-semibold text-[#3f4e45]">
                          Email Sekolah / Pribadi
                        </label>
                        <input
                          id="reg-email"
                          type="email"
                          required={backendAuthAvailable}
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          placeholder="email@sekolah.sch.id"
                          className="vista-input w-full px-3 py-2 rounded-lg text-sm"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label htmlFor="reg-jabatan-key" className="block text-xs font-semibold text-[#3f4e45]">
                        Jabatan (Key Indikator Akses)
                      </label>
                      <select
                        id="reg-jabatan-key"
                        data-testid="reg-jabatan-select"
                        value={regJabatanKey}
                        onChange={(e) => setRegJabatanKey(e.target.value as JabatanKey)}
                        className="vista-input w-full px-3 py-2 rounded-lg text-sm font-semibold"
                      >
                        {JABATAN_KEY_OPTIONS.map((opt) => (
                          <option key={opt.jabatan} value={opt.jabatan}>
                            {opt.jabatan}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="reg-nip" className="block text-xs font-semibold text-[#3f4e45]">
                        NIP / NUPTK / NISN
                      </label>
                      <input
                        id="reg-nip"
                        type="text"
                        value={regNip}
                        onChange={(e) => setRegNip(e.target.value)}
                        placeholder="Opsional"
                        className="vista-input w-full px-3 py-2 rounded-lg text-sm font-mono"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-[#4b6052] bg-[#f4faec] border border-[#d6e8bf] rounded-lg px-3 py-2">
                    <strong>Indikator {regJabatanKey}:</strong>{' '}
                    {JABATAN_KEY_OPTIONS.find((o) => o.jabatan === regJabatanKey)?.description}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label htmlFor="reg-school" className="block text-xs font-semibold text-[#3f4e45]">
                        Pilih Sekolah Terdaftar
                      </label>
                      <select
                        id="reg-school"
                        value={regSchoolId}
                        disabled={Boolean(regSchoolCodeInput.trim())}
                        onChange={(e) => setRegSchoolId(e.target.value)}
                        className="vista-input w-full px-3 py-2 rounded-lg text-sm disabled:opacity-60"
                      >
                        {schools.map((s) => (
                          <option key={s.id} value={s.id}>
                            [{s.educationLevel || inferEducationLevelFromName(s.name)}] {s.name} ({s.npsn || s.schoolCode})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="reg-code" className="block text-xs font-semibold text-[#3f4e45]">
                        Atau Input Kode Sekolah / NPSN
                      </label>
                      <input
                        id="reg-code"
                        type="text"
                        value={regSchoolCodeInput}
                        onChange={(e) => setRegSchoolCodeInput(e.target.value)}
                        placeholder="Contoh: 20201699"
                        className="vista-input w-full px-3 py-2 rounded-lg text-sm font-mono"
                      />
                    </div>
                  </div>

                  {/* Dynamic Smart Feedback for User-Entered NPSN / School Code */}
                  {regSchoolCodeInput.trim() && (
                    <div
                      className={`p-2.5 rounded-xl border text-xs space-y-2 ${
                        matchedSchoolByCode
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-[#f4faec] border-[#cde6ad] text-[#2c4414]'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <Building2 className="w-4 h-4 shrink-0 mt-0.5 text-[#4d7c0f]" />
                        <span>
                          {matchedSchoolByCode ? (
                            <>
                              Cocok dengan sekolah terdaftar:{' '}
                              <strong>
                                [{matchedSchoolByCode.educationLevel || inferEducationLevelFromName(matchedSchoolByCode.name)}]{' '}
                                {matchedSchoolByCode.name}
                              </strong>{' '}
                              (Key <span className="font-mono">{matchedSchoolByCode.id}</span>). Akun Anda otomatis selaras pada urat data sekolah ini.
                            </>
                          ) : (
                            <>
                              NPSN / Kode <strong>{regSchoolCodeInput.trim().toUpperCase()}</strong> akan dibuat dengan ID Key{' '}
                              <strong className="font-mono">
                                {buildCanonicalSchoolIdFromNpsn(regSchoolCodeInput)}
                              </strong>{' '}
                              sebagai patokan bersama rekan satu sekolah.
                            </>
                          )}
                        </span>
                      </div>
                      {isNewSchoolCode && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="sm:col-span-2">
                            <label htmlFor="reg-new-school-name" className="block text-[11px] font-semibold mb-1">
                              Nama Sekolah (Opsional)
                            </label>
                            <input
                              id="reg-new-school-name"
                              type="text"
                              value={regNewSchoolName}
                              onChange={(e) => {
                                const next = e.target.value;
                                setRegNewSchoolName(next);
                                if (/\b(SD|SDN|SDS|MI|SMP|SMPN|MTS|SMA|SMAN|MAN|SMK)\b/i.test(next)) {
                                  setRegNewSchoolLevel(inferEducationLevelFromName(next));
                                }
                              }}
                              placeholder={`Contoh: SDN 1 Nusantara (default: Sekolah NPSN ${regSchoolCodeInput.trim().toUpperCase()})`}
                              className="vista-input w-full px-3 py-1.5 rounded-lg text-xs"
                            />
                          </div>
                          <div>
                            <label htmlFor="reg-new-school-level" className="block text-[11px] font-semibold mb-1">
                              Jenjang Sekolah
                            </label>
                            <select
                              id="reg-new-school-level"
                              data-testid="reg-school-level-select"
                              value={regNewSchoolLevel}
                              onChange={(e) => setRegNewSchoolLevel(e.target.value as EducationLevel)}
                              className="vista-input w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold"
                            >
                              {EDUCATION_LEVEL_OPTIONS.map((opt) => (
                                <option key={opt.level} value={opt.level}>
                                  {opt.shortLabel} ({opt.gradeRangeLabel})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="space-y-1">
                    <label htmlFor="reg-jabatan" className="block text-xs font-semibold text-[#3f4e45]">
                      Keterangan Mapel / Kelas / Bidang Eskul (Opsional)
                    </label>
                    <input
                      id="reg-jabatan"
                      type="text"
                      value={regJabatanDetail}
                      onChange={(e) => setRegJabatanDetail(e.target.value)}
                      placeholder="Contoh: Kelas VI B, Seni Budaya, PJOK, Pramuka & Futsal"
                      className="vista-input w-full px-3 py-2 rounded-lg text-sm"
                    />
                  </div>

                  <div className="space-y-2 pt-1">
                    {!backendAuthAvailable ? (
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          disabled={googleLoading}
                          data-testid="google-cloud-register-btn"
                          onClick={handleGoogleRegisterClick}
                          className="flex-1 vista-btn-primary py-2.5 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                        >
                          <UserPlus className="w-4 h-4 text-[#a3e635]" />
                          <span>
                            {googleLoading
                              ? 'Menghubungkan ke Google...'
                              : 'Daftar & Masuk dengan Google (Cloud)'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setMode('login')}
                          className="vista-btn-secondary py-2.5 px-4 rounded-xl text-sm font-semibold cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="submit"
                            disabled={authLoading}
                            className="flex-1 vista-btn-primary py-2.5 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                          >
                            <UserPlus className="w-4 h-4 text-[#a3e635]" />
                            <span>
                              {authLoading ? 'Mengirim Pendaftaran...' : 'Ajukan Pendaftaran (Approval Admin)'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setMode('login')}
                            className="vista-btn-secondary py-2.5 px-4 rounded-xl text-sm font-semibold cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                        <button
                          type="button"
                          disabled={googleLoading}
                          data-testid="google-cloud-register-btn"
                          onClick={handleGoogleRegisterClick}
                          className="w-full vista-btn-secondary py-2 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                        >
                          <LogIn className="w-3.5 h-3.5 text-[#4d7c0f]" />
                          <span>
                            {googleLoading
                              ? 'Menghubungkan ke Google...'
                              : 'Daftar & Sinkron Langsung via Akun Google (Cloud)'}
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                </form>
              )}

              {mode === 'cbt' && (
                <form onSubmit={handleQuickCbtSubmit} className="space-y-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#18201b]">
                      Masuk Ujian CBT Siswa
                    </h2>
                    <p className="text-xs text-[#5d6b62] mt-1">
                      Masukkan kode ujian CBT dari guru Anda (contoh aktif:{' '}
                      <span className="font-mono font-semibold text-[#3f6212]">MAT-VII202</span>).
                    </p>
                  </div>

                  {cbtError && (
                    <div role="alert" className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                      {cbtError}
                    </div>
                  )}

                  <div className="space-y-1">
                    <label htmlFor="cbt-name" className="block text-xs font-semibold text-[#3f4e45]">
                      Nama Lengkap Siswa
                    </label>
                    <input
                      id="cbt-name"
                      type="text"
                      required
                      value={cbtStudentName}
                      onChange={(e) => setCbtStudentName(e.target.value)}
                      placeholder="Masukkan nama lengkap siswa"
                      className="vista-input w-full px-3 py-2.5 rounded-xl text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="cbt-class" className="block text-xs font-semibold text-[#3f4e45]">
                        Kelas / Rombel
                      </label>
                      <input
                        id="cbt-class"
                        type="text"
                        value={cbtStudentClass}
                        onChange={(e) => setCbtStudentClass(e.target.value)}
                        placeholder="VII A"
                        className="vista-input w-full px-3 py-2.5 rounded-xl text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="cbt-code" className="block text-xs font-semibold text-[#3f4e45]">
                        Kode Ujian CBT
                      </label>
                      <input
                        id="cbt-code"
                        type="text"
                        required
                        value={cbtCode}
                        onChange={(e) => setCbtCode(e.target.value.toUpperCase())}
                        placeholder="MAT-VII202"
                        className="vista-input w-full px-3 py-2.5 rounded-xl text-sm font-mono uppercase tracking-wider"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full vista-btn-lime py-3 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>Mulai Ujian CBT Sekarang</span>
                  </button>
                </form>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Minimal Bright Footer */}
      <footer className="bg-white/85 backdrop-blur-md border-t border-[#dde6df] fixed bottom-0 inset-x-0 h-10 px-5 flex items-center justify-between text-xs text-[#5d6b62]">
        <div className="flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-[#4d7c0f]" />
          <span className="font-display font-semibold text-[#18201b]">KapurAero</span>
          <span className="hidden sm:inline text-[#6f7d74]">
            · Administrasi Guru AI, Absensi QR, WhatsApp Wali &amp; CBT Multi-Sekolah
          </span>
        </div>
        <span className="font-mono text-[#4a5b50]">TA 2026/2027</span>
      </footer>
    </div>
  );
};
