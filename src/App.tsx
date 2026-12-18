import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  signInWithGoogle,
  signOutFirebase,
} from './firebase';
import {
  SEED_ATTEMPTS,
  SEED_CLASSROOMS,
  SEED_DOCUMENTS,
  SEED_EXAMS,
  SEED_EXTRACURRICULARS,
  SEED_JOURNALS,
  SEED_SCHOOLS,
  SEED_SUPERVISION,
  SEED_USERS,
} from './data/seedData';
import {
  deleteCloudDoc,
  fetchUserProfileFromCloud,
  loadLocalState,
  persistAttemptToCloud,
  persistClassroomToCloud,
  persistDocumentToCloud,
  persistExamToCloud,
  saveLocalState,
  saveUserProfileToCloud,
  syncCloudDataForUser,
} from './services/dataStore';
import {
  AuthRequestError,
  adminBulkDeleteUsers,
  adminCreateUser,
  adminDeleteUser,
  adminUpdateUser,
  claimInitialAdminPassword,
  exchangeFirebaseSession,
  fetchAuthStatus,
  loginWithUsernamePassword,
  registerUserAccount,
  updateMyAvatar,
  upsertSchoolOnServer,
} from './services/authClient';
import {
  normalizeDatasetSchoolKeys,
  rekeySchoolAcrossDataset,
  resolveOrCreateSchoolByCode,
  upsertSchoolByNpsn,
} from './utils/academicLogic';
import {
  getDefaultGradeForEducationLevel,
  getHomeroomSubjectsByFase,
  getOfficialCpPreset,
  inferEducationLevelFromName,
} from './utils/kurikulum2026';
import {
  propagateWaliKelasBiodataToSchool,
  syncStudentsFromSchoolMaster,
} from './utils/studentExcelAndLeger';
import type {
  AdminDocument,
  CbtAttempt,
  Classroom,
  EducationLevel,
  ExamPackage,
  ExtracurricularProgram,
  School,
  SupervisionNote,
  TeacherAssignmentType,
  TeachingJournal,
  UserAccountStatus,
  UserProfile,
  UserRole,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { NavIcons, VistaShell, type NavItem } from './components/VistaShell';
import { TeacherWorkspace, type TeacherTabId } from './components/TeacherWorkspace';
import { ExamCbtStudio } from './components/ExamCbtStudio';
import { CbtRunnerModal } from './components/CbtRunnerModal';
import {
  AdminDashboard,
  type AdminTabId,
  type GrabbedDataCategory,
} from './components/AdminDashboard';
import { PrincipalDashboard, type PrincipalTabId } from './components/PrincipalDashboard';
import { StudentPortal, type StudentTabId } from './components/StudentPortal';

function mergeSchoolLists(existing: School[], incoming?: School[]): School[] {
  if (!incoming || incoming.length === 0) return existing;
  const map = new Map<string, School>();
  for (const s of existing) map.set(s.id, s);
  for (const s of incoming) {
    const prev = map.get(s.id);
    map.set(s.id, prev ? { ...s, logoUrl: prev.logoUrl || s.logoUrl } : s);
  }
  return Array.from(map.values());
}

function buildStarterClassroomForTeacher(
  teacher: UserProfile,
  school: School,
  existingClassrooms: Classroom[] = []
): Classroom {
  const schoolLevel = school.educationLevel || inferEducationLevelFromName(school.name);
  const levelDefault = getDefaultGradeForEducationLevel(schoolLevel);
  const isSd = schoolLevel === 'SD' || teacher.teacherType === 'guru_kelas';
  const grade = levelDefault.gradeLevel;
  const fase = levelDefault.fase;
  const teacherType: TeacherAssignmentType =
    teacher.teacherType || (isSd ? 'guru_kelas' : 'guru_mapel');
  const sdSubjects = teacherType === 'guru_kelas' ? getHomeroomSubjectsByFase(fase) : undefined;
  const defaultSubject =
    teacherType === 'guru_kelas'
      ? sdSubjects?.[0] || 'Matematika'
      : teacher.subject?.trim() || 'Matematika';
  const officialPreset = getOfficialCpPreset(defaultSubject, fase, grade);

  const starter: Classroom = {
    id: `cls-user-${teacher.uid}`,
    ownerId: teacher.uid,
    schoolId: school.id,
    schoolName: school.name,
    subject: defaultSubject,
    teacherType,
    subjects: sdSubjects || [defaultSubject],
    subjectWorkspaces: {},
    gradeLevel: grade,
    fase,
    rombelList: [`${grade} A`],
    activeRombel: `${grade} A`,
    academicYear: school.academicYear,
    semester: 'Ganjil',
    kktp: 75,
    cpText: officialPreset.cpText,
    tpList: officialPreset.tpList.map((tp, idx) => ({
      ...tp,
      id: `tp-${teacher.uid}-${idx + 1}`,
    })),
    promesGrid: {},
    students: [],
  };

  // Guru Mapel automatically inherits the Master Data Siswa Sekolah from Wali Kelas
  // so they NEVER have to re-input student biodata manually.
  if (teacherType === 'guru_mapel' && existingClassrooms.length > 0) {
    const synced = syncStudentsFromSchoolMaster(starter, existingClassrooms, ['ALL']);
    return synced.updatedClassroom;
  }

  return starter;
}

function InnerApp() {
  const initialLocal = useMemo(() => {
    const raw = loadLocalState();
    return normalizeDatasetSchoolKeys({
      schools: raw?.schools?.length ? raw.schools : SEED_SCHOOLS,
      users: raw?.users?.length ? raw.users : SEED_USERS,
      classrooms: raw?.classrooms?.length ? raw.classrooms : SEED_CLASSROOMS,
      documents: raw?.documents?.length ? raw.documents : SEED_DOCUMENTS,
      journals: raw?.journals?.length ? raw.journals : SEED_JOURNALS,
      exams: raw?.exams?.length ? raw.exams : SEED_EXAMS,
      attempts: raw?.attempts?.length ? raw.attempts : SEED_ATTEMPTS,
      supervisionNotes: raw?.supervisionNotes?.length ? raw.supervisionNotes : SEED_SUPERVISION,
      extracurriculars:
        raw?.extracurriculars && raw.extracurriculars.length > 0
          ? raw.extracurriculars
          : SEED_EXTRACURRICULARS,
    });
  }, []);

  const [schools, setSchools] = useState<School[]>(initialLocal.schools);
  const [users, setUsers] = useState<UserProfile[]>(initialLocal.users);
  const [classrooms, setClassrooms] = useState<Classroom[]>(initialLocal.classrooms);
  const [documents, setDocuments] = useState<AdminDocument[]>(initialLocal.documents);
  const [journals, setJournals] = useState<TeachingJournal[]>(initialLocal.journals);
  const [exams, setExams] = useState<ExamPackage[]>(initialLocal.exams);
  const [attempts, setAttempts] = useState<CbtAttempt[]>(initialLocal.attempts);
  const [supervisionNotes, setSupervisionNotes] = useState<SupervisionNote[]>(
    initialLocal.supervisionNotes
  );
  const [extracurriculars, setExtracurriculars] = useState<ExtracurricularProgram[]>(
    initialLocal.extracurriculars
  );

  // Session state: Bearer token lives strictly in React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string>('');
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [needsAdminSetup, setNeedsAdminSetup] = useState<boolean>(false);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [googleLoading, setGoogleLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>('');
  const [authErrorActualRole, setAuthErrorActualRole] = useState<UserRole | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string>('');

  // Role active tab state
  const [teacherTab, setTeacherTab] = useState<TeacherTabId>('overview');
  const [adminTab, setAdminTab] = useState<AdminTabId>('overview');
  const [principalTab, setPrincipalTab] = useState<PrincipalTabId>('overview');
  const [studentTab, setStudentTab] = useState<StudentTabId>('exams');

  // Active CBT Runner Modal
  const [activeCbtSession, setActiveCbtSession] = useState<{
    exam: ExamPackage;
    studentUid: string;
    studentName: string;
    studentClass: string;
  } | null>(null);

  const refreshServerAuthStatus = async () => {
    try {
      const status = await fetchAuthStatus();
      setNeedsAdminSetup(status.needsAdminSetup);
      setPendingCount(status.pendingCount);
      if (status.schools?.length) {
        setSchools((prev) => mergeSchoolLists(prev, status.schools));
      }
    } catch {
      // Server status fallback if offline
    }
  };

  useEffect(() => {
    refreshServerAuthStatus();
  }, []);

  // Persist domain data snapshot cleanly on changes (never stores authToken or passwords)
  useEffect(() => {
    saveLocalState({
      schools,
      users,
      classrooms,
      documents,
      journals,
      exams,
      attempts,
      supervisionNotes,
      extracurriculars,
    });
  }, [
    schools,
    users,
    classrooms,
    documents,
    journals,
    exams,
    attempts,
    supervisionNotes,
    extracurriculars,
  ]);

  // Ensure every teacher who logs in has an isolated personal classroom owned strictly by ownerId === uid
  const ensurePersonalClassroom = (profile: UserProfile) => {
    if (profile.role !== 'guru') return;
    setClassrooms((prev) => {
      if (prev.some((c) => c.ownerId === profile.uid)) {
        return prev;
      }
      const sch = schools.find((s) => s.id === profile.schoolId) || schools[0] || SEED_SCHOOLS[0];
      return [buildStarterClassroomForTeacher(profile, sch, prev), ...prev];
    });
  };

  // Listen to Firebase Auth state changes (Google Cloud Sign-In)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) return;
      try {
        let profile: UserProfile | null = null;
        try {
          const idToken = await fbUser.getIdToken();
          const serverSession = await exchangeFirebaseSession(idToken);
          setAuthToken(serverSession.token);
          profile = serverSession.user;
          if (serverSession.users?.length) {
            setUsers(serverSession.users);
            setPendingCount(serverSession.users.filter((u) => u.status === 'pending').length);
          }
          if (serverSession.schools?.length) {
            setSchools((prev) => mergeSchoolLists(prev, serverSession.schools));
          }
        } catch (sessionErr) {
          console.warn('Server Firebase session exchange fallback:', sessionErr);
        }

        if (!profile) {
          profile = await fetchUserProfileFromCloud(fbUser.uid);
        }
        if (!profile) {
          const isBootAdmin =
            fbUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
          const defaultSchool = schools[0] || SEED_SCHOOLS[0];
          const usernameBase =
            (fbUser.email?.split('@')[0] || 'guru').replace(/[^a-zA-Z0-9._-]/g, '').toLowerCase() ||
            `user_${fbUser.uid.slice(0, 6)}`;
          profile = {
            uid: fbUser.uid,
            username: usernameBase,
            displayName: fbUser.displayName || usernameBase,
            email: fbUser.email || '',
            role: isBootAdmin ? 'admin' : 'guru',
            schoolId: isBootAdmin ? 'ALL' : defaultSchool.id,
            schoolName: isBootAdmin ? '' : defaultSchool.name,
            nipOrNisn: '-',
            subject: isBootAdmin ? 'Administrator Sistem' : 'Guru Mata Pelajaran',
            status: 'active',
            isDemo: false,
          };
          await saveUserProfileToCloud(profile);
        }
        setCurrentUser(profile);
        ensurePersonalClassroom(profile);
        setUsers((prev) =>
          prev.some((u) => u.uid === profile!.uid) ? prev : [profile!, ...prev]
        );
        const cloudData = await syncCloudDataForUser(profile);
        if (cloudData.schools?.length) setSchools((prev) => mergeSchoolLists(prev, cloudData.schools));
        if (cloudData.classrooms?.length) setClassrooms(cloudData.classrooms);
        if (cloudData.documents?.length) setDocuments(cloudData.documents);
        if (cloudData.exams?.length) setExams(cloudData.exams);
        if (cloudData.users?.length && profile.role !== 'admin') setUsers(cloudData.users);
      } catch (err) {
        console.error('Auth profile sync warning:', err);
      }
    });
    return unsub;
  }, []);

  const handleClaimAdmin = async (password: string) => {
    setAuthError('');
    setAuthErrorActualRole(null);
    setAuthSuccess('');
    setAuthLoading(true);
    try {
      const res = await claimInitialAdminPassword(password);
      setAuthToken(res.token);
      setCurrentUser(res.user);
      if (res.users?.length) {
        setUsers(res.users);
        setPendingCount(res.users.filter((u) => u.status === 'pending').length);
      }
      if (res.schools?.length) {
        setSchools((prev) => mergeSchoolLists(prev, res.schools));
      }
      setNeedsAdminSetup(false);
      setAdminTab('overview');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Gagal menetapkan sandi Admin.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleUsernameLogin = async (username: string, password: string, role: UserRole) => {
    setAuthError('');
    setAuthErrorActualRole(null);
    setAuthSuccess('');
    setAuthLoading(true);
    try {
      const res = await loginWithUsernamePassword(username, password, role);
      setAuthToken(res.token);
      setCurrentUser(res.user);
      ensurePersonalClassroom(res.user);
      if (res.schools?.length) {
        setSchools((prev) => mergeSchoolLists(prev, res.schools));
      }
      if (res.users?.length) {
        setUsers(res.users);
        setPendingCount(res.users.filter((u) => u.status === 'pending').length);
      } else {
        setUsers((prev) =>
          prev.some((u) => u.uid === res.user.uid)
            ? prev.map((u) => (u.uid === res.user.uid ? res.user : u))
            : [res.user, ...prev]
        );
      }
      setTeacherTab(res.user.teacherType === 'guru_eskul' ? 'eskul' : 'overview');
      setAdminTab('overview');
      setPrincipalTab('overview');
      setStudentTab('exams');
    } catch (err) {
      if (err instanceof AuthRequestError && err.actualRole) {
        setAuthErrorActualRole(err.actualRole);
      }
      setAuthError(err instanceof Error ? err.message : 'Gagal masuk dengan username & password.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError('');
    setAuthErrorActualRole(null);
    setAuthSuccess('');
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? `Gagal masuk dengan Google: ${err.message}`
          : 'Gagal masuk dengan Google.'
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleRegisterAccount = async (payload: {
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
  }): Promise<boolean> => {
    setAuthError('');
    setAuthErrorActualRole(null);
    setAuthSuccess('');
    setAuthLoading(true);
    try {
      let resolvedSchool: School | undefined = schools.find((s) => s.id === payload.schoolId);
      if (payload.schoolCodeOrNpsn?.trim()) {
        const localRes = resolveOrCreateSchoolByCode(
          schools,
          payload.schoolCodeOrNpsn,
          payload.schoolId,
          payload.schoolName,
          payload.educationLevel
        );
        resolvedSchool = localRes.school;
      }
      if (!resolvedSchool) {
        resolvedSchool = schools[0] || SEED_SCHOOLS[0];
      }

      const res = await registerUserAccount({
        username: payload.username,
        password: payload.password,
        displayName: payload.displayName,
        email: payload.email,
        role: payload.role,
        schoolId: resolvedSchool.id,
        schoolName: payload.schoolName?.trim() || resolvedSchool.name,
        schoolCodeOrNpsn: payload.schoolCodeOrNpsn?.trim() || undefined,
        educationLevel: payload.educationLevel || resolvedSchool.educationLevel,
        nipOrNisn: payload.nipOrNisn,
        subject: payload.subject,
        teacherType: payload.teacherType,
      });

      if (res.schools?.length) {
        setSchools((prev) => mergeSchoolLists(prev, res.schools));
      } else if (res.school) {
        setSchools((prev) => mergeSchoolLists(prev, [res.school!]));
      }
      setUsers((prev) =>
        prev.some((u) => u.uid === res.user.uid) ? prev : [res.user, ...prev]
      );
      setPendingCount((c) => c + 1);
      setAuthSuccess(res.message);
      return true;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Gagal mendaftarkan akun baru.');
      return false;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    setActiveCbtSession(null);
    setAuthToken('');
    setCurrentUser(null);
    setAuthError('');
    setAuthErrorActualRole(null);
    setAuthSuccess('');
    try {
      if (auth.currentUser) {
        await signOutFirebase();
      }
    } catch {
      // Ignore signout error when not signed in via Firebase
    }
    await refreshServerAuthStatus();
  };

  // Admin User Management API actions (Bearer token protected on server)
  const handleAdminCreateUser = async (payload: {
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
  }) => {
    if (!authToken) {
      throw new Error('Sesi Admin diperlukan. Silakan masuk ulang menggunakan akun Admin.');
    }
    const normalizedPayload =
      payload.role === 'admin'
        ? { ...payload, schoolId: 'ALL', schoolName: '' }
        : payload;
    const res = await adminCreateUser(authToken, normalizedPayload);
    setUsers(res.users);
    setPendingCount(res.users.filter((u) => u.status === 'pending').length);
  };

  const handleAdminUpdateUser = async (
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
  ) => {
    if (!authToken) {
      throw new Error('Sesi Admin diperlukan. Silakan masuk ulang menggunakan akun Admin.');
    }
    const normalizedPatch =
      patch.role === 'admin' ? { ...patch, schoolId: 'ALL', schoolName: '' } : patch;
    const res = await adminUpdateUser(authToken, uid, normalizedPatch);
    setUsers(res.users);
    setPendingCount(res.users.filter((u) => u.status === 'pending').length);
  };

  const handleAdminDeleteUser = async (uid: string) => {
    if (!authToken) {
      throw new Error('Sesi Admin diperlukan. Silakan masuk ulang menggunakan akun Admin.');
    }
    const res = await adminDeleteUser(authToken, uid);
    setUsers(res.users);
    setPendingCount(res.users.filter((u) => u.status === 'pending').length);
  };

  const handleAdminBulkDeleteUsers = async (uids: string[]) => {
    if (!authToken) {
      throw new Error('Sesi Admin diperlukan. Silakan masuk ulang menggunakan akun Admin.');
    }
    const res = await adminBulkDeleteUsers(authToken, uids);
    setUsers(res.users);
    setPendingCount(res.users.filter((u) => u.status === 'pending').length);
    return res.deletedCount;
  };

  const handleDeleteSchools = (ids: string[]) => {
    const idSet = new Set(ids);
    setSchools((prev) => {
      const remaining = prev.filter((s) => !idSet.has(s.id));
      return remaining.length > 0 ? remaining : prev;
    });
  };

  const handleUpdateGrabbedItem = (
    category: GrabbedDataCategory,
    id: string,
    newTitle: string
  ) => {
    const cleanTitle = newTitle.trim();
    if (!cleanTitle) return;
    if (category === 'classrooms') {
      setClassrooms((prev) =>
        prev.map((c) => (c.id === id ? { ...c, subject: cleanTitle } : c))
      );
    } else if (category === 'documents') {
      setDocuments((prev) =>
        prev.map((d) =>
          d.id === id
            ? { ...d, title: cleanTitle, updatedAt: new Date().toISOString().slice(0, 10) }
            : d
        )
      );
    } else if (category === 'exams') {
      setExams((prev) =>
        prev.map((e) =>
          e.id === id
            ? { ...e, title: cleanTitle, updatedAt: new Date().toISOString().slice(0, 10) }
            : e
        )
      );
    } else if (category === 'journals') {
      setJournals((prev) =>
        prev.map((j) => (j.id === id ? { ...j, topic: cleanTitle } : j))
      );
    } else if (category === 'attempts') {
      setAttempts((prev) =>
        prev.map((a) => (a.id === id ? { ...a, examTitle: cleanTitle } : a))
      );
    }
  };

  const handleDeleteGrabbedItems = (
    items: Array<{ category: GrabbedDataCategory; id: string }>
  ) => {
    const clsIds = new Set(items.filter((i) => i.category === 'classrooms').map((i) => i.id));
    const docIds = new Set(items.filter((i) => i.category === 'documents').map((i) => i.id));
    const examIds = new Set(items.filter((i) => i.category === 'exams').map((i) => i.id));
    const journalIds = new Set(items.filter((i) => i.category === 'journals').map((i) => i.id));
    const attemptIds = new Set(items.filter((i) => i.category === 'attempts').map((i) => i.id));

    if (clsIds.size) setClassrooms((prev) => prev.filter((c) => !clsIds.has(c.id)));
    if (docIds.size) setDocuments((prev) => prev.filter((d) => !docIds.has(d.id)));
    if (examIds.size) setExams((prev) => prev.filter((e) => !examIds.has(e.id)));
    if (journalIds.size) setJournals((prev) => prev.filter((j) => !journalIds.has(j.id)));
    if (attemptIds.size) setAttempts((prev) => prev.filter((a) => !attemptIds.has(a.id)));
  };

  const handleUpdateAvatar = (avatarUrl: string) => {
    if (!currentUser) return;
    const updatedUser: UserProfile = { ...currentUser, avatarUrl };
    setCurrentUser(updatedUser);
    setUsers((prev) => prev.map((u) => (u.uid === updatedUser.uid ? { ...u, avatarUrl } : u)));
    if (authToken) {
      updateMyAvatar(authToken, avatarUrl).catch(console.error);
    }
  };

  const activeSchool = useMemo(() => {
    if (!currentUser) return schools[0] || SEED_SCHOOLS[0];
    return schools.find((s) => s.id === currentUser.schoolId) || schools[0] || SEED_SCHOOLS[0];
  }, [currentUser, schools]);

  // Strict per-user data isolation for Guru (ownerId === currentUser.uid)
  const teacherClassroom = useMemo(() => {
    if (!currentUser || currentUser.role !== 'guru') {
      return classrooms[0] || SEED_CLASSROOMS[0];
    }
    return (
      classrooms.find((c) => c.ownerId === currentUser.uid) ||
      buildStarterClassroomForTeacher(currentUser, activeSchool)
    );
  }, [currentUser, classrooms, activeSchool]);

  const teacherDocuments = useMemo(() => {
    if (!currentUser) return [];
    return documents.filter((d) => d.ownerId === currentUser.uid);
  }, [documents, currentUser]);

  const teacherJournals = useMemo(() => {
    if (!currentUser) return [];
    return journals.filter((j) => j.ownerId === currentUser.uid);
  }, [journals, currentUser]);

  const teacherExams = useMemo(() => {
    if (!currentUser) return [];
    return exams.filter((e) => e.ownerId === currentUser.uid);
  }, [exams, currentUser]);

  const teacherAttempts = useMemo(() => {
    const ownedExamIds = new Set(teacherExams.map((e) => e.id));
    return attempts.filter((a) => ownedExamIds.has(a.examId));
  }, [attempts, teacherExams]);

  // Strict per-school data scoping for Kepala Sekolah
  const schoolUsers = useMemo(
    () => users.filter((u) => u.schoolId === activeSchool.id),
    [users, activeSchool.id]
  );
  const schoolClassrooms = useMemo(
    () => classrooms.filter((c) => c.schoolId === activeSchool.id),
    [classrooms, activeSchool.id]
  );
  const schoolDocuments = useMemo(
    () => documents.filter((d) => d.schoolId === activeSchool.id),
    [documents, activeSchool.id]
  );
  const schoolJournals = useMemo(
    () => journals.filter((j) => j.schoolId === activeSchool.id),
    [journals, activeSchool.id]
  );
  const schoolExams = useMemo(
    () => exams.filter((e) => e.schoolId === activeSchool.id),
    [exams, activeSchool.id]
  );
  const schoolAttempts = useMemo(() => {
    const examIds = new Set(schoolExams.map((e) => e.id));
    return attempts.filter((a) => examIds.has(a.examId));
  }, [attempts, schoolExams]);
  const schoolSupervisionNotes = useMemo(
    () => supervisionNotes.filter((n) => n.schoolId === activeSchool.id),
    [supervisionNotes, activeSchool.id]
  );
  const schoolExtracurriculars = useMemo(
    () => extracurriculars.filter((p) => p.schoolId === activeSchool.id),
    [extracurriculars, activeSchool.id]
  );

  // Scoped data for Siswa
  const studentAttempts = useMemo(() => {
    if (!currentUser) return [];
    return attempts.filter(
      (a) =>
        a.studentUid === currentUser.uid ||
        a.studentName.toLowerCase() === currentUser.displayName.toLowerCase()
    );
  }, [attempts, currentUser]);

  // Handlers with Cloud Firestore sync + automatic Wali Kelas Master Student propagation
  const handleUpdateClassroom = (updated: Classroom) => {
    const isAuthoritativeMaster =
      updated.teacherType === 'guru_kelas' || currentUser?.teacherType === 'guru_kelas';

    if (isAuthoritativeMaster) {
      let propagatedEskuls: ExtracurricularProgram[] | null = null;
      setClassrooms((prev) => {
        const exists = prev.some((c) => c.id === updated.id);
        const baseList = exists
          ? prev.map((c) => (c.id === updated.id ? updated : c))
          : [updated, ...prev];
        const propagated = propagateWaliKelasBiodataToSchool(updated, baseList, extracurriculars);
        propagatedEskuls = propagated.extracurriculars;
        return propagated.classrooms;
      });
      if (propagatedEskuls) {
        setExtracurriculars(propagatedEskuls);
      }
    } else {
      setClassrooms((prev) => {
        const exists = prev.some((c) => c.id === updated.id);
        return exists ? prev.map((c) => (c.id === updated.id ? updated : c)) : [updated, ...prev];
      });
    }
    persistClassroomToCloud(updated, currentUser?.isDemo).catch(console.error);
  };

  const handleSaveDocument = (docItem: AdminDocument) => {
    setDocuments((prev) => {
      const idx = prev.findIndex((d) => d.id === docItem.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = docItem;
        return copy;
      }
      return [docItem, ...prev];
    });
    persistDocumentToCloud(docItem, currentUser?.isDemo).catch(console.error);
  };

  const handleSaveExam = (exam: ExamPackage) => {
    setExams((prev) => {
      const idx = prev.findIndex((e) => e.id === exam.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = exam;
        return copy;
      }
      return [exam, ...prev];
    });
    persistExamToCloud(exam, currentUser?.isDemo).catch(console.error);
  };

  const handleDeleteExam = (examId: string) => {
    setExams((prev) => prev.filter((e) => e.id !== examId));
    deleteCloudDoc('exams', examId, currentUser?.isDemo).catch(console.error);
  };

  const handleCompleteCbtAttempt = (attempt: CbtAttempt) => {
    setAttempts((prev) => [attempt, ...prev]);
    persistAttemptToCloud(attempt, currentUser?.isDemo).catch(console.error);
  };

  const applyRekeyedBundle = (
    nextBundle: ReturnType<typeof rekeySchoolAcrossDataset>['bundle'],
    oldSchoolId: string,
    newSchoolId: string,
    nextSchoolName: string
  ) => {
    setSchools(nextBundle.schools);
    setUsers(nextBundle.users);
    setClassrooms(nextBundle.classrooms);
    setDocuments(nextBundle.documents);
    setJournals(nextBundle.journals);
    setExams(nextBundle.exams);
    setAttempts(nextBundle.attempts);
    setSupervisionNotes(nextBundle.supervisionNotes);
    setExtracurriculars(nextBundle.extracurriculars);
    if (
      currentUser &&
      currentUser.schoolId !== 'ALL' &&
      (currentUser.schoolId === oldSchoolId || currentUser.schoolId === newSchoolId)
    ) {
      setCurrentUser({ ...currentUser, schoolId: newSchoolId, schoolName: nextSchoolName });
    }
  };

  const handleAddSchoolByNpsn = (sch: School) => {
    const res = upsertSchoolByNpsn(
      {
        schools,
        users,
        classrooms,
        documents,
        journals,
        exams,
        attempts,
        supervisionNotes,
        extracurriculars,
      },
      sch
    );
    applyRekeyedBundle(res.bundle, res.oldSchoolId, res.newSchoolId, res.updatedSchool.name);
    if (authToken) {
      upsertSchoolOnServer(authToken, {
        ...res.updatedSchool,
        targetSchoolId: res.oldSchoolId,
      }).catch(console.error);
    }
  };

  const handleUpdateSchoolByNpsn = (targetSchoolId: string, patch: Partial<School>) => {
    const res = rekeySchoolAcrossDataset(
      {
        schools,
        users,
        classrooms,
        documents,
        journals,
        exams,
        attempts,
        supervisionNotes,
        extracurriculars,
      },
      targetSchoolId,
      patch
    );
    applyRekeyedBundle(res.bundle, res.oldSchoolId, res.newSchoolId, res.updatedSchool.name);
    if (authToken) {
      upsertSchoolOnServer(authToken, {
        ...res.updatedSchool,
        targetSchoolId: res.oldSchoolId,
      }).catch(console.error);
    }
  };

  const handleUpdateSchoolHeader = (patch: Partial<School>) => {
    handleUpdateSchoolByNpsn(activeSchool.id, patch);
  };

  const handleSaveExtracurricular = (program: ExtracurricularProgram) => {
    setExtracurriculars((prev) => {
      const idx = prev.findIndex((p) => p.id === program.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = program;
        return copy;
      }
      return [program, ...prev];
    });
  };

  const handleDeleteExtracurricular = (programId: string) => {
    setExtracurriculars((prev) => prev.filter((p) => p.id !== programId));
  };

  // Unauthenticated view
  if (!currentUser) {
    return (
      <>
        <AuthScreen
          schools={schools}
          exams={exams}
          needsAdminSetup={needsAdminSetup}
          pendingCount={pendingCount}
          googleLoading={googleLoading}
          authLoading={authLoading}
          authError={authError}
          authErrorActualRole={authErrorActualRole}
          authSuccess={authSuccess}
          onClaimAdmin={handleClaimAdmin}
          onUsernameLogin={handleUsernameLogin}
          onGoogleLogin={handleGoogleLogin}
          onRegisterAccount={handleRegisterAccount}
          onQuickStudentCbt={(studentName, studentClass, cbtCode) => {
            const target = exams.find(
              (e) => e.cbtCode.toUpperCase() === cbtCode.toUpperCase() && e.isPublishedCbt
            );
            if (target) {
              setActiveCbtSession({
                exam: target,
                studentUid: `guest-${Date.now()}`,
                studentName,
                studentClass,
              });
            }
          }}
        />
        {activeCbtSession && (
          <CbtRunnerModal
            exam={activeCbtSession.exam}
            studentUid={activeCbtSession.studentUid}
            studentName={activeCbtSession.studentName}
            studentClass={activeCbtSession.studentClass}
            onClose={() => setActiveCbtSession(null)}
            onComplete={handleCompleteCbtAttempt}
          />
        )}
      </>
    );
  }

  // Build role-specific navigation
  let navItems: NavItem[] = [];
  let activeNavId = '';
  let onSelectNav: (id: string) => void = () => {};
  let windowTitle = '';

  if (currentUser.role === 'admin') {
    const pendingBadge = users.filter((u) => u.status === 'pending').length;
    navItems = [
      {
        id: 'overview',
        label: 'Diagram & Mutu',
        section: 'Pemantauan Mutu Pendidikan',
        icon: <NavIcons.BarChart3 className="w-4 h-4" />,
      },
      {
        id: 'users',
        label: pendingBadge > 0 ? `Manajemen User (${pendingBadge})` : 'Manajemen Pengguna',
        section: 'Kendali Akun & Sekolah',
        icon: <NavIcons.Users className="w-4 h-4" />,
      },
      {
        id: 'schools',
        label: 'Sekolah & Kop NPSN',
        section: 'Kendali Akun & Sekolah',
        icon: <NavIcons.Building2 className="w-4 h-4" />,
      },
      {
        id: 'data_grab',
        label: 'Grab Semua Data User',
        section: 'Pengambilan Data',
        icon: <NavIcons.Database className="w-4 h-4" />,
      },
    ];
    activeNavId = adminTab;
    onSelectNav = (id) => setAdminTab(id as AdminTabId);
    windowTitle = 'Konsol Admin Multi-Sekolah & Mutu Pendidikan';
  } else if (currentUser.role === 'kepala_sekolah') {
    navItems = [
      {
        id: 'overview',
        label: 'Dashboard Sekolah',
        section: 'Pimpinan Sekolah',
        icon: <NavIcons.BarChart3 className="w-4 h-4" />,
      },
      {
        id: 'supervision',
        label: 'Supervisi Guru',
        section: 'Pimpinan Sekolah',
        icon: <NavIcons.ClipboardCheck className="w-4 h-4" />,
      },
      {
        id: 'students',
        label: 'Monitoring Siswa',
        section: 'Pimpinan Sekolah',
        icon: <NavIcons.GraduationCap className="w-4 h-4" />,
      },
      {
        id: 'downloads',
        label: 'Pusat Unduh Data',
        section: 'Laporan & Kop',
        icon: <NavIcons.Download className="w-4 h-4" />,
      },
      {
        id: 'school_format',
        label: 'Kop Surat Sekolah',
        section: 'Laporan & Kop',
        icon: <NavIcons.Building2 className="w-4 h-4" />,
      },
    ];
    activeNavId = principalTab;
    onSelectNav = (id) => setPrincipalTab(id as PrincipalTabId);
    windowTitle = `Dashboard Kepala Sekolah — ${activeSchool.name}`;
  } else if (currentUser.role === 'siswa') {
    navItems = [
      {
        id: 'exams',
        label: 'Daftar Ujian CBT',
        section: 'Portal Siswa',
        icon: <NavIcons.MonitorPlay className="w-4 h-4" />,
      },
      {
        id: 'history',
        label: 'Riwayat Nilai',
        section: 'Portal Siswa',
        icon: <NavIcons.GraduationCap className="w-4 h-4" />,
      },
    ];
    activeNavId = studentTab;
    onSelectNav = (id) => setStudentTab(id as StudentTabId);
    windowTitle = `Portal Ujian CBT — ${currentUser.displayName}`;
  } else if (currentUser.teacherType === 'guru_eskul') {
    // Guru Eskul: NO CBT, focused on Extracurricular Programs/Curriculum, Grade-Level Student Roster, Attendance, Assessment & Activity Photos
    navItems = [
      {
        id: 'eskul',
        label: `Ekstrakurikuler (${schoolExtracurriculars.length})`,
        section: 'Pembina Ekstrakurikuler',
        icon: <NavIcons.Trophy className="w-4 h-4" />,
      },
      {
        id: 'supervisi',
        label: 'Kop & Format Sekolah',
        section: 'Administrasi Sekolah',
        icon: <NavIcons.ShieldCheck className="w-4 h-4" />,
      },
    ];
    activeNavId = teacherTab === 'supervisi' ? 'supervisi' : 'eskul';
    onSelectNav = (id) => setTeacherTab(id as TeacherTabId);
    windowTitle = `Guru Ekstrakurikuler — ${activeSchool.name}`;
  } else {
    const isGuruMapel = currentUser.teacherType === 'guru_mapel';
    navItems = [
      {
        id: 'overview',
        label: isGuruMapel ? 'Ringkasan Guru Mapel' : 'Ringkasan Wali Kelas',
        section: 'Persiapan & Identitas',
        icon: <NavIcons.LayoutGrid className="w-4 h-4" />,
      },
      {
        id: 'data_kelas',
        label: 'Data Kelas & Rombel',
        section: 'Persiapan & Identitas',
        icon: <NavIcons.BookOpen className="w-4 h-4" />,
      },
      {
        id: 'cp_tp',
        label: 'CP & TP (AI)',
        section: 'Persiapan & Identitas',
        icon: <NavIcons.FileText className="w-4 h-4" />,
      },
      {
        id: 'semester_plan',
        label: 'ATP, Prota, Promes',
        section: 'Perangkat Semester',
        icon: <NavIcons.FileSpreadsheet className="w-4 h-4" />,
      },
      {
        id: 'perangkat_ajar',
        label: 'Modul Ajar & LKPD',
        section: 'Perangkat Semester',
        icon: <NavIcons.FileText className="w-4 h-4" />,
      },
      {
        id: 'studio_soal',
        label: isGuruMapel ? 'PR & Ulangan (CBT)' : 'Studio Soal & CBT',
        section: 'Asesmen & Latihan',
        icon: <NavIcons.MonitorPlay className="w-4 h-4" />,
      },
      {
        id: 'harian',
        label: isGuruMapel ? 'Presensi QR, Jurnal, Nilai' : 'Presensi QR, Nilai & Leger',
        section: 'Harian & Rapor',
        icon: <NavIcons.ClipboardCheck className="w-4 h-4" />,
      },
      {
        id: 'rapor',
        label: 'Deskripsi & Rekap Rapor',
        section: 'Harian & Rapor',
        icon: <NavIcons.FileSpreadsheet className="w-4 h-4" />,
      },
      {
        id: 'eskul',
        label: `Ekstrakurikuler (${schoolExtracurriculars.length})`,
        section: 'Ekstrakurikuler & Bakat',
        icon: <NavIcons.Trophy className="w-4 h-4" />,
      },
      {
        id: 'supervisi',
        label: 'Supervisi & Kop Sekolah',
        section: 'Harian & Rapor',
        icon: <NavIcons.ShieldCheck className="w-4 h-4" />,
      },
    ];
    activeNavId = teacherTab;
    onSelectNav = (id) => setTeacherTab(id as TeacherTabId);
    windowTitle = `${teacherClassroom.subject} ${teacherClassroom.activeRombel} — ${activeSchool.name}`;
  }

  return (
    <>
      <VistaShell
        user={currentUser}
        school={activeSchool}
        navItems={navItems}
        activeTab={activeNavId}
        onSelectTab={onSelectNav}
        windowTitle={windowTitle}
        onLogout={handleLogout}
        onUpdateAvatar={handleUpdateAvatar}
      >
        {currentUser.role === 'admin' && (
          <AdminDashboard
            activeTab={adminTab}
            currentUser={currentUser}
            school={activeSchool}
            schools={schools}
            users={users}
            classrooms={classrooms}
            documents={documents}
            journals={journals}
            exams={exams}
            attempts={attempts}
            supervisionNotes={supervisionNotes}
            currentUserUid={currentUser.uid}
            onNavigateTab={setAdminTab}
            onUpdateAvatar={handleUpdateAvatar}
            onAddSchool={handleAddSchoolByNpsn}
            onUpdateSchool={handleUpdateSchoolByNpsn}
            onDeleteSchools={handleDeleteSchools}
            onCreateUser={handleAdminCreateUser}
            onUpdateUser={handleAdminUpdateUser}
            onDeleteUser={handleAdminDeleteUser}
            onBulkDeleteUsers={handleAdminBulkDeleteUsers}
            onUpdateGrabbedItem={handleUpdateGrabbedItem}
            onDeleteGrabbedItems={handleDeleteGrabbedItems}
          />
        )}

        {currentUser.role === 'kepala_sekolah' && (
          <PrincipalDashboard
            activeTab={principalTab}
            user={currentUser}
            school={activeSchool}
            teachers={schoolUsers}
            classrooms={schoolClassrooms}
            extracurriculars={schoolExtracurriculars}
            documents={schoolDocuments}
            journals={schoolJournals}
            exams={schoolExams}
            attempts={schoolAttempts}
            supervisionNotes={schoolSupervisionNotes}
            onNavigateTab={setPrincipalTab}
            onUpdateAvatar={handleUpdateAvatar}
            onSaveSupervisionNote={(note) =>
              setSupervisionNotes((prev) => {
                const idx = prev.findIndex((n) => n.id === note.id);
                if (idx >= 0) {
                  const copy = [...prev];
                  copy[idx] = note;
                  return copy;
                }
                return [note, ...prev];
              })
            }
            onUpdateSchoolHeader={handleUpdateSchoolHeader}
          />
        )}

        {currentUser.role === 'siswa' && (
          <StudentPortal
            activeTab={studentTab}
            user={currentUser}
            school={activeSchool}
            exams={schoolExams}
            attempts={studentAttempts}
            onSelectTab={setStudentTab}
            onUpdateAvatar={handleUpdateAvatar}
            onStartExam={(exam) =>
              setActiveCbtSession({
                exam,
                studentUid: currentUser.uid,
                studentName: currentUser.displayName,
                studentClass: currentUser.subject || 'VII A',
              })
            }
          />
        )}

        {currentUser.role === 'guru' &&
          (teacherTab === 'studio_soal' && currentUser.teacherType !== 'guru_eskul' ? (
            <ExamCbtStudio
              user={currentUser}
              school={activeSchool}
              classroom={teacherClassroom}
              exams={teacherExams}
              attempts={teacherAttempts}
              onSaveExam={handleSaveExam}
              onDeleteExam={handleDeleteExam}
              onLaunchCbtPreview={(exam) =>
                setActiveCbtSession({
                  exam,
                  studentUid: currentUser.uid,
                  studentName: `${currentUser.displayName} (Pratinjau Guru)`,
                  studentClass: teacherClassroom.activeRombel,
                })
              }
            />
          ) : (
            <TeacherWorkspace
              activeTab={
                currentUser.teacherType === 'guru_eskul' && teacherTab !== 'supervisi'
                  ? 'eskul'
                  : teacherTab
              }
              onSelectTab={setTeacherTab}
              user={currentUser}
              school={activeSchool}
              classroom={teacherClassroom}
              schoolClassrooms={schoolClassrooms}
              schoolExtracurriculars={schoolExtracurriculars}
              documents={teacherDocuments}
              journals={teacherJournals}
              exams={teacherExams}
              onUpdateAvatar={handleUpdateAvatar}
              onUpdateClassroom={handleUpdateClassroom}
              onSaveDocument={handleSaveDocument}
              onAddJournal={(j) => setJournals((prev) => [j, ...prev])}
              onUpdateSchoolHeader={handleUpdateSchoolHeader}
              onSaveExtracurricular={handleSaveExtracurricular}
              onDeleteExtracurricular={handleDeleteExtracurricular}
            />
          ))}
      </VistaShell>

      {activeCbtSession && (
        <CbtRunnerModal
          exam={activeCbtSession.exam}
          studentUid={activeCbtSession.studentUid}
          studentName={activeCbtSession.studentName}
          studentClass={activeCbtSession.studentClass}
          onClose={() => setActiveCbtSession(null)}
          onComplete={handleCompleteCbtAttempt}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <InnerApp />
    </ErrorBoundary>
  );
}
