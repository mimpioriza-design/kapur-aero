import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  adminDeleteUserInCloud,
  adminUpsertUserInCloud,
  backfillPublicSchoolsCatalog,
  deleteCloudDoc,
  fetchPublicSchoolsFromCloud,
  fetchUserProfileFromCloud,
  loadIndexedDbState,
  loadLocalState,
  persistAttemptToCloud,
  persistClassroomToCloud,
  persistDocumentToCloud,
  persistExamToCloud,
  persistExtracurricularToCloud,
  persistJournalToCloud,
  persistSchoolToCloud,
  persistSupervisionNoteToCloud,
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
  deleteSchoolsOnServer,
  exchangeFirebaseSession,
  fetchAuthStatus,
  fetchWorkspaceFromServer,
  loginWithUsernamePassword,
  registerUserAccount,
  saveWorkspaceToServer,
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
  formatFirebaseAuthError,
  mergeRecordsById,
  mergeSchoolsSafely,
  resolveAuthoritativeCloudUsers,
  resolveAuthoritativeGoogleProfile,
  type GoogleRegistrationPreset,
} from './utils/persistenceLogic';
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

function mergeSchoolLists(
  existing: School[],
  incoming?: School[],
  preferIncoming = true
): School[] {
  return mergeSchoolsSafely(existing, incoming, { preferIncoming });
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
      users: Array.isArray(raw?.users) ? raw.users : SEED_USERS,
      classrooms: Array.isArray(raw?.classrooms) ? raw.classrooms : SEED_CLASSROOMS,
      documents: Array.isArray(raw?.documents) ? raw.documents : SEED_DOCUMENTS,
      journals: Array.isArray(raw?.journals) ? raw.journals : SEED_JOURNALS,
      exams: Array.isArray(raw?.exams) ? raw.exams : SEED_EXAMS,
      attempts: Array.isArray(raw?.attempts) ? raw.attempts : SEED_ATTEMPTS,
      supervisionNotes: Array.isArray(raw?.supervisionNotes)
        ? raw.supervisionNotes
        : SEED_SUPERVISION,
      extracurriculars: Array.isArray(raw?.extracurriculars)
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
  const [backendAuthAvailable, setBackendAuthAvailable] = useState<boolean>(true);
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

  const idbHydratedRef = useRef(false);
  const pendingGoogleRoleRef = useRef<UserRole>('guru');
  const pendingGoogleSetupRef = useRef<{
    preset: GoogleRegistrationPreset;
    newSchool?: School;
  } | null>(null);
  const schoolsRef = useRef<School[]>(schools);

  useEffect(() => {
    schoolsRef.current = schools;
  }, [schools]);
  const serverSyncReadyRef = useRef(false);
  const skipNextServerPushRef = useRef(false);

  const refreshServerAuthStatus = async () => {
    try {
      const status = await fetchAuthStatus();
      setBackendAuthAvailable(true);
      setNeedsAdminSetup(status.needsAdminSetup);
      setPendingCount(status.pendingCount);
      if (status.schools?.length) {
        // Never let unauthenticated seed defaults overwrite edited local schools
        setSchools((prev) => mergeSchoolLists(prev, status.schools, false));
      }
    } catch (err) {
      if (err instanceof AuthRequestError && err.status === 404) {
        setBackendAuthAvailable(false);
      }
    }
  };

  useEffect(() => {
    refreshServerAuthStatus();
    // Always fetch registered NPSN schools directly from Firestore public catalog (works before login & on Vercel)
    fetchPublicSchoolsFromCloud()
      .then((cloudSchools) => {
        if (cloudSchools.length > 0) {
          setSchools((prev) => {
            const merged = mergeSchoolLists(prev, cloudSchools, false);
            const cloudIds = new Set(cloudSchools.map((s) => s.id));
            return [
              ...merged.filter((s) => cloudIds.has(s.id)),
              ...merged.filter((s) => !cloudIds.has(s.id)),
            ];
          });
        }
      })
      .catch(() => {});
  }, []);

  // Hydrate full-capacity IndexedDB snapshot on mount (recovers logos/photos & large datasets safely)
  useEffect(() => {
    let active = true;
    loadIndexedDbState()
      .then((idbData) => {
        if (!active || !idbData) return;
        const normalized = normalizeDatasetSchoolKeys({
          schools: idbData.schools?.length ? idbData.schools : [],
          users: idbData.users?.length ? idbData.users : [],
          classrooms: idbData.classrooms?.length ? idbData.classrooms : [],
          documents: idbData.documents?.length ? idbData.documents : [],
          journals: idbData.journals?.length ? idbData.journals : [],
          exams: idbData.exams?.length ? idbData.exams : [],
          attempts: idbData.attempts?.length ? idbData.attempts : [],
          supervisionNotes: idbData.supervisionNotes?.length ? idbData.supervisionNotes : [],
          extracurriculars: idbData.extracurriculars?.length ? idbData.extracurriculars : [],
        });
        if (normalized.schools.length) {
          setSchools((prev) => mergeSchoolsSafely(prev, normalized.schools, { preferIncoming: true }));
        }
        if (normalized.classrooms.length) {
          setClassrooms((prev) => mergeRecordsById(prev, normalized.classrooms, { preferRemote: true }));
        }
        if (normalized.documents.length) {
          setDocuments((prev) => mergeRecordsById(prev, normalized.documents, { preferRemote: true }));
        }
        if (normalized.journals.length) {
          setJournals((prev) => mergeRecordsById(prev, normalized.journals, { preferRemote: true }));
        }
        if (normalized.exams.length) {
          setExams((prev) => mergeRecordsById(prev, normalized.exams, { preferRemote: true }));
        }
        if (normalized.attempts.length) {
          setAttempts((prev) => mergeRecordsById(prev, normalized.attempts, { preferRemote: true }));
        }
        if (normalized.supervisionNotes.length) {
          setSupervisionNotes((prev) =>
            mergeRecordsById(prev, normalized.supervisionNotes, { preferRemote: true })
          );
        }
        if (normalized.extracurriculars.length) {
          setExtracurriculars((prev) =>
            mergeRecordsById(prev, normalized.extracurriculars, { preferRemote: true })
          );
        }
      })
      .finally(() => {
        idbHydratedRef.current = true;
      });
    return () => {
      active = false;
    };
  }, []);

  // Load durable server-persisted workspace whenever an authenticated session starts
  useEffect(() => {
    if (!authToken) {
      serverSyncReadyRef.current = false;
      return;
    }
    let cancelled = false;
    fetchWorkspaceFromServer(authToken)
      .then((ws) => {
        if (cancelled) return;
        skipNextServerPushRef.current = true;
        if (ws.schools?.length) {
          setSchools((prev) => mergeSchoolsSafely(prev, ws.schools, { preferIncoming: true }));
        }
        if (Array.isArray(ws.classrooms) && ws.classrooms.length > 0) {
          setClassrooms((prev) =>
            mergeRecordsById(prev, ws.classrooms as Classroom[], { preferRemote: true })
          );
        }
        if (Array.isArray(ws.documents) && ws.documents.length > 0) {
          setDocuments((prev) =>
            mergeRecordsById(prev, ws.documents as AdminDocument[], { preferRemote: true })
          );
        }
        if (Array.isArray(ws.journals) && ws.journals.length > 0) {
          setJournals((prev) =>
            mergeRecordsById(prev, ws.journals as TeachingJournal[], { preferRemote: true })
          );
        }
        if (Array.isArray(ws.exams) && ws.exams.length > 0) {
          setExams((prev) =>
            mergeRecordsById(prev, ws.exams as ExamPackage[], { preferRemote: true })
          );
        }
        if (Array.isArray(ws.attempts) && ws.attempts.length > 0) {
          setAttempts((prev) =>
            mergeRecordsById(prev, ws.attempts as CbtAttempt[], { preferRemote: true })
          );
        }
        if (Array.isArray(ws.supervisionNotes) && ws.supervisionNotes.length > 0) {
          setSupervisionNotes((prev) =>
            mergeRecordsById(prev, ws.supervisionNotes as SupervisionNote[], { preferRemote: true })
          );
        }
        if (Array.isArray(ws.extracurriculars) && ws.extracurriculars.length > 0) {
          setExtracurriculars((prev) =>
            mergeRecordsById(prev, ws.extracurriculars as ExtracurricularProgram[], {
              preferRemote: true,
            })
          );
        }
      })
      .catch((err) => {
        console.warn('Server workspace hydrate skipped:', err);
      })
      .finally(() => {
        if (!cancelled) {
          serverSyncReadyRef.current = true;
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authToken]);

  // Persist domain data snapshot cleanly to IndexedDB + localStorage on changes (never stores authToken or passwords)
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

  // Debounced durable server workspace backup for authenticated sessions (survives server restarts & browser cache clears)
  useEffect(() => {
    if (!authToken || !currentUser || !serverSyncReadyRef.current) return;
    if (skipNextServerPushRef.current) {
      skipNextServerPushRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      const isAdminUser = currentUser.role === 'admin';
      const sid = currentUser.schoolId;
      saveWorkspaceToServer(authToken, {
        classrooms: isAdminUser ? classrooms : classrooms.filter((c) => c.schoolId === sid),
        documents: isAdminUser ? documents : documents.filter((d) => d.ownerId === currentUser.uid),
        journals: isAdminUser ? journals : journals.filter((j) => j.ownerId === currentUser.uid),
        exams: isAdminUser ? exams : exams.filter((e) => e.ownerId === currentUser.uid),
        attempts: isAdminUser
          ? attempts
          : currentUser.role === 'siswa'
            ? attempts.filter((a) => a.studentUid === currentUser.uid)
            : attempts.filter((a) => a.schoolId === sid),
        supervisionNotes: isAdminUser
          ? supervisionNotes
          : supervisionNotes.filter((n) => n.schoolId === sid),
        extracurriculars: isAdminUser
          ? extracurriculars
          : extracurriculars.filter((p) => p.schoolId === sid),
      }).catch((err) => {
        console.warn('Server workspace autosave warning:', err);
      });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    authToken,
    currentUser,
    classrooms,
    documents,
    journals,
    exams,
    attempts,
    supervisionNotes,
    extracurriculars,
  ]);

  // Ensure every teacher who logs in has an isolated personal classroom owned strictly by ownerId === uid
  const ensurePersonalClassroom = (
    profile: UserProfile,
    schoolPool?: School[],
    remoteClassrooms?: Classroom[]
  ) => {
    if (profile.role !== 'guru') return;
    setClassrooms((prev) => {
      const combined = remoteClassrooms?.length
        ? mergeRecordsById(prev, remoteClassrooms, { preferRemote: true })
        : prev;
      if (combined.some((c) => c.ownerId === profile.uid)) {
        return combined;
      }
      const list = schoolPool?.length ? schoolPool : schoolsRef.current;
      const sch = list.find((s) => s.id === profile.schoolId) || list[0] || SEED_SCHOOLS[0];
      return [buildStarterClassroomForTeacher(profile, sch, combined), ...combined];
    });
  };

  // Listen to Firebase Auth state changes (Google Cloud Sign-In)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) return;
      try {
        // 1. Always read permanent Firestore cloud profile FIRST so non-admin users from any school
        //    never lose their saved role/schoolId/teacherType after a server restart or Vercel deploy.
        let cloudProfile: UserProfile | null = null;
        try {
          cloudProfile = await fetchUserProfileFromCloud(fbUser.uid);
        } catch (cloudProfileErr) {
          console.warn('Firestore profile lookup warning:', cloudProfileErr);
        }

        const pendingSetup = pendingGoogleSetupRef.current;
        pendingGoogleSetupRef.current = null;
        const preferredRole = pendingSetup?.preset.role || pendingGoogleRoleRef.current;
        const safeHintRole: UserRole =
          preferredRole === 'kepala_sekolah' || preferredRole === 'siswa' || preferredRole === 'guru'
            ? preferredRole
            : 'guru';

        // 2. Exchange Firebase ID token for optional backend session, hinting cloudProfile if present
        let serverProfile: UserProfile | null = null;
        let serverTokenObtained = false;
        let syncedSchools = schoolsRef.current;
        if (pendingSetup?.newSchool) {
          syncedSchools = mergeSchoolLists(syncedSchools, [pendingSetup.newSchool], true);
          setSchools(syncedSchools);
        }
        try {
          const idToken = await fbUser.getIdToken();
          const serverSession = await exchangeFirebaseSession(
            idToken,
            pendingSetup?.preset
              ? {
                  role: pendingSetup.preset.role,
                  schoolId: pendingSetup.preset.schoolId,
                  schoolName: pendingSetup.preset.schoolName,
                  teacherType: pendingSetup.preset.teacherType,
                  displayName: pendingSetup.preset.displayName,
                  nipOrNisn: pendingSetup.preset.nipOrNisn,
                  subject: pendingSetup.preset.subject,
                }
              : cloudProfile
                ? {
                    role: cloudProfile.role,
                    schoolId: cloudProfile.schoolId,
                    schoolName: cloudProfile.schoolName,
                    teacherType: cloudProfile.teacherType,
                    displayName: cloudProfile.displayName,
                    nipOrNisn: cloudProfile.nipOrNisn,
                    subject: cloudProfile.subject,
                  }
                : { role: safeHintRole }
          );
          serverTokenObtained = true;
          setBackendAuthAvailable(true);
          setAuthToken(serverSession.token);
          serverProfile = serverSession.user;
          if (serverSession.users?.length) {
            setUsers(serverSession.users);
            setPendingCount(serverSession.users.filter((u) => u.status === 'pending').length);
          }
          if (serverSession.schools?.length) {
            syncedSchools = mergeSchoolLists(syncedSchools, serverSession.schools);
            setSchools(syncedSchools);
          }
        } catch (sessionErr) {
          if (sessionErr instanceof AuthRequestError && sessionErr.status === 404) {
            setBackendAuthAvailable(false);
          }
          console.warn('Server Firebase session exchange fallback:', sessionErr);
        }

        // 3. Resolve authoritative profile (Firestore cloudProfile > registrationPreset > serverProfile > fresh identity)
        const defaultSchool = syncedSchools[0] || SEED_SCHOOLS[0];
        const { profile, shouldPersistToCloud } = resolveAuthoritativeGoogleProfile({
          fbUser: {
            uid: fbUser.uid,
            email: fbUser.email,
            displayName: fbUser.displayName,
            photoURL: fbUser.photoURL,
          },
          cloudProfile,
          serverProfile,
          preferredRole: safeHintRole,
          registrationPreset: pendingSetup?.preset || null,
          defaultSchool,
          bootstrappedAdminEmail: BOOTSTRAPPED_ADMIN_EMAIL,
        });

        // 4. Guarantee `users/{uid}` exists in Firestore BEFORE school-scoped queries run
        //    so Firestore rules (`getUserDoc`, `isSchoolEducator`, `isSchoolPrincipal`) succeed immediately.
        if (shouldPersistToCloud) {
          await saveUserProfileToCloud(profile);
        }
        if (pendingSetup?.newSchool) {
          await persistSchoolToCloud(pendingSetup.newSchool, false).catch((err) => {
            console.warn('Cloud new school create warning:', err);
          });
        }

        setCurrentUser(profile);
        setTeacherTab(profile.teacherType === 'guru_eskul' ? 'eskul' : 'overview');
        setUsers((prev) =>
          prev.some((u) => u.uid === profile.uid)
            ? prev.map((u) => (u.uid === profile.uid ? profile : u))
            : [profile, ...prev]
        );

        // 5. Pull all permanent Firestore data owned by this user or shared within their school NPSN
        const cloudData = await syncCloudDataForUser(profile);
        const isCloudOnlyAdmin = profile.role === 'admin' && !serverTokenObtained;

        if (cloudData.schools?.length) {
          syncedSchools = isCloudOnlyAdmin
            ? cloudData.schools
            : mergeSchoolLists(syncedSchools, cloudData.schools, true);
          setSchools(syncedSchools);
          // Only backfill schools that actually exist in Firestore /schools so deleted schools are never recreated
          void backfillPublicSchoolsCatalog(cloudData.schools, {
            isAdmin: profile.role === 'admin',
            activeSchoolId: profile.schoolId,
            isDemo: profile.isDemo,
          });
        }

        if (isCloudOnlyAdmin) {
          const hasCloudFootprint =
            (cloudData.schools?.length || 0) > 0 ||
            (cloudData.users?.length || 0) > 0 ||
            (cloudData.classrooms?.length || 0) > 0 ||
            (cloudData.documents?.length || 0) > 0 ||
            (cloudData.journals?.length || 0) > 0 ||
            (cloudData.exams?.length || 0) > 0;
          if (hasCloudFootprint) {
            setClassrooms(cloudData.classrooms || []);
            setDocuments(cloudData.documents || []);
            setJournals(cloudData.journals || []);
            setExams(cloudData.exams || []);
            setAttempts(cloudData.attempts || []);
            setExtracurriculars(cloudData.extracurriculars || []);
            setSupervisionNotes(cloudData.supervisionNotes || []);
          }
        } else {
          if (cloudData.classrooms?.length) {
            setClassrooms((prev) =>
              mergeRecordsById(prev, cloudData.classrooms, { preferRemote: true })
            );
          }
          if (cloudData.documents?.length) {
            setDocuments((prev) =>
              mergeRecordsById(prev, cloudData.documents, { preferRemote: true })
            );
          }
          if (cloudData.journals?.length) {
            setJournals((prev) =>
              mergeRecordsById(prev, cloudData.journals, { preferRemote: true })
            );
          }
          if (cloudData.exams?.length) {
            setExams((prev) => mergeRecordsById(prev, cloudData.exams, { preferRemote: true }));
          }
          if (cloudData.attempts?.length) {
            setAttempts((prev) =>
              mergeRecordsById(prev, cloudData.attempts, { preferRemote: true })
            );
          }
          if (cloudData.extracurriculars?.length) {
            setExtracurriculars((prev) =>
              mergeRecordsById(prev, cloudData.extracurriculars, { preferRemote: true })
            );
          }
          if (cloudData.supervisionNotes?.length) {
            setSupervisionNotes((prev) =>
              mergeRecordsById(prev, cloudData.supervisionNotes, { preferRemote: true })
            );
          }
        }
        // Only create a starter classroom if neither local nor Firestore has a classroom for this teacher
        ensurePersonalClassroom(profile, syncedSchools, cloudData.classrooms);

        if (cloudData.users?.length) {
          const cloudUsers = cloudData.users;
          if (isCloudOnlyAdmin) {
            const resolvedUsers = resolveAuthoritativeCloudUsers(cloudUsers, profile);
            setUsers(resolvedUsers);
            setPendingCount(resolvedUsers.filter((u) => u.status === 'pending').length);
          } else if (profile.role === 'admin') {
            setUsers((prev) => {
              const merged = mergeRecordsById(
                prev.map((u) => ({ ...u, id: u.uid })),
                cloudUsers.map((u) => ({ ...u, id: u.uid })),
                { preferRemote: true }
              ).map(({ id: _id, ...rest }) => rest as UserProfile);
              setPendingCount(merged.filter((u) => u.status === 'pending').length);
              return merged;
            });
          } else {
            setUsers(cloudUsers);
          }
        }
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

  const handleGoogleLogin = async (preferredRole?: UserRole) => {
    setAuthError('');
    setAuthErrorActualRole(null);
    setAuthSuccess('');
    pendingGoogleSetupRef.current = null;
    if (preferredRole) {
      pendingGoogleRoleRef.current = preferredRole;
    }
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        formatFirebaseAuthError(
          err,
          typeof window !== 'undefined' ? window.location.hostname : undefined
        )
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGoogleRegister = async (payload: {
    displayName?: string;
    role: UserRole;
    schoolId: string;
    schoolCodeOrNpsn?: string;
    schoolName?: string;
    educationLevel?: EducationLevel;
    nipOrNisn: string;
    subject: string;
    teacherType?: TeacherAssignmentType;
  }) => {
    setAuthError('');
    setAuthErrorActualRole(null);
    setAuthSuccess('');

    let resolvedSchool: School | undefined = schools.find((s) => s.id === payload.schoolId);
    let createdSchool: School | undefined;
    if (payload.schoolCodeOrNpsn?.trim()) {
      const localRes = resolveOrCreateSchoolByCode(
        schools,
        payload.schoolCodeOrNpsn,
        payload.schoolId,
        payload.schoolName,
        payload.educationLevel
      );
      resolvedSchool = localRes.school;
      if (localRes.isNew) {
        createdSchool = localRes.school;
      }
    }
    if (!resolvedSchool) {
      resolvedSchool = schools[0] || SEED_SCHOOLS[0];
    }

    pendingGoogleRoleRef.current = payload.role;
    pendingGoogleSetupRef.current = {
      preset: {
        role: payload.role,
        teacherType: payload.teacherType,
        schoolId: resolvedSchool.id,
        schoolName: resolvedSchool.name,
        displayName: payload.displayName,
        nipOrNisn: payload.nipOrNisn,
        subject: payload.subject,
      },
      newSchool: createdSchool,
    };

    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      pendingGoogleSetupRef.current = null;
      setAuthError(
        formatFirebaseAuthError(
          err,
          typeof window !== 'undefined' ? window.location.hostname : undefined
        )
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

  // Admin User Management actions (supports both local Express Bearer session AND direct Firebase Cloud Admin across devices)
  const isCloudAdminSession = Boolean(currentUser?.role === 'admin' && auth.currentUser);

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
    if (!authToken && !isCloudAdminSession) {
      throw new Error('Sesi Admin diperlukan. Silakan masuk ulang menggunakan akun Admin.');
    }
    const normalizedPayload =
      payload.role === 'admin'
        ? { ...payload, schoolId: 'ALL', schoolName: '' }
        : payload;

    if (authToken) {
      const res = await adminCreateUser(authToken, normalizedPayload);
      setUsers(res.users);
      setPendingCount(res.users.filter((u) => u.status === 'pending').length);
      if (auth.currentUser && res.user) {
        await adminUpsertUserInCloud(res.user).catch(console.error);
      }
      return;
    }

    const newProfile: UserProfile = {
      uid: `usr-cloud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      username: normalizedPayload.username.trim().toLowerCase() || normalizedPayload.email.split('@')[0],
      displayName: normalizedPayload.displayName.trim(),
      email: normalizedPayload.email.trim().toLowerCase(),
      role: normalizedPayload.role,
      schoolId: normalizedPayload.schoolId,
      schoolName: normalizedPayload.schoolName,
      nipOrNisn: normalizedPayload.nipOrNisn.trim() || '-',
      subject: normalizedPayload.subject.trim() || '-',
      teacherType: normalizedPayload.teacherType,
      status: normalizedPayload.status,
    };
    await adminUpsertUserInCloud(newProfile);
    setUsers((prev) => {
      const next = [newProfile, ...prev.filter((u) => u.uid !== newProfile.uid)];
      setPendingCount(next.filter((u) => u.status === 'pending').length);
      return next;
    });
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
    if (!authToken && !isCloudAdminSession) {
      throw new Error('Sesi Admin diperlukan. Silakan masuk ulang menggunakan akun Admin.');
    }
    const normalizedPatch =
      patch.role === 'admin' ? { ...patch, schoolId: 'ALL', schoolName: '' } : patch;

    if (authToken) {
      const res = await adminUpdateUser(authToken, uid, normalizedPatch);
      setUsers(res.users);
      setPendingCount(res.users.filter((u) => u.status === 'pending').length);
      const updated = res.users.find((u) => u.uid === uid);
      if (auth.currentUser && updated) {
        await adminUpsertUserInCloud(updated).catch(console.error);
      }
      return;
    }

    const existing = users.find((u) => u.uid === uid);
    if (!existing) {
      throw new Error('Pengguna tidak ditemukan.');
    }
    const { newPassword: _unusedPassword, ...profilePatch } = normalizedPatch;
    const updatedProfile: UserProfile = {
      ...existing,
      ...profilePatch,
    };
    await adminUpsertUserInCloud(updatedProfile);
    setUsers((prev) => {
      const next = prev.map((u) => (u.uid === uid ? updatedProfile : u));
      setPendingCount(next.filter((u) => u.status === 'pending').length);
      return next;
    });
  };

  const handleAdminDeleteUser = async (uid: string) => {
    if (!authToken && !isCloudAdminSession) {
      throw new Error('Sesi Admin diperlukan. Silakan masuk ulang menggunakan akun Admin.');
    }
    if (uid === currentUser?.uid) {
      throw new Error('Akun Admin yang sedang aktif tidak dapat dihapus.');
    }
    if (authToken) {
      const res = await adminDeleteUser(authToken, uid);
      setUsers(res.users);
      setPendingCount(res.users.filter((u) => u.status === 'pending').length);
      if (auth.currentUser) {
        await adminDeleteUserInCloud(uid).catch(console.error);
      }
      return;
    }

    await adminDeleteUserInCloud(uid);
    setUsers((prev) => {
      const next = prev.filter((u) => u.uid !== uid);
      setPendingCount(next.filter((u) => u.status === 'pending').length);
      return next;
    });
  };

  const handleAdminBulkDeleteUsers = async (uids: string[]) => {
    if (!authToken && !isCloudAdminSession) {
      throw new Error('Sesi Admin diperlukan. Silakan masuk ulang menggunakan akun Admin.');
    }
    const safeUids = uids.filter((id) => id !== currentUser?.uid);
    if (safeUids.length === 0) return 0;

    if (authToken) {
      const res = await adminBulkDeleteUsers(authToken, safeUids);
      setUsers(res.users);
      setPendingCount(res.users.filter((u) => u.status === 'pending').length);
      if (auth.currentUser) {
        await Promise.all(
          safeUids.map((id) => adminDeleteUserInCloud(id).catch(console.error))
        );
      }
      return res.deletedCount;
    }

    await Promise.all(safeUids.map((id) => adminDeleteUserInCloud(id)));
    const idSet = new Set(safeUids);
    setUsers((prev) => {
      const next = prev.filter((u) => !idSet.has(u.uid));
      setPendingCount(next.filter((u) => u.status === 'pending').length);
      return next;
    });
    return safeUids.length;
  };

  const handleDeleteSchools = (ids: string[]) => {
    const idSet = new Set(ids);
    const remaining = schools.filter((s) => !idSet.has(s.id));
    if (remaining.length === 0) {
      return;
    }
    setSchools(remaining);
    if (authToken) {
      deleteSchoolsOnServer(authToken, ids).catch(console.error);
    }
    ids.forEach((id) => {
      deleteCloudDoc('schools', id, currentUser?.isDemo).catch(console.error);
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
      const target = classrooms.find((c) => c.id === id);
      const updated = target ? { ...target, subject: cleanTitle } : null;
      setClassrooms((prev) =>
        prev.map((c) => (c.id === id ? { ...c, subject: cleanTitle } : c))
      );
      if (updated) {
        persistClassroomToCloud(updated, currentUser?.isDemo).catch(console.error);
      }
    } else if (category === 'documents') {
      const target = documents.find((d) => d.id === id);
      const updated = target
        ? { ...target, title: cleanTitle, updatedAt: new Date().toISOString().slice(0, 10) }
        : null;
      setDocuments((prev) =>
        prev.map((d) => (d.id === id && updated ? updated : d))
      );
      if (updated) {
        persistDocumentToCloud(updated, currentUser?.isDemo).catch(console.error);
      }
    } else if (category === 'exams') {
      const target = exams.find((e) => e.id === id);
      const updated = target
        ? { ...target, title: cleanTitle, updatedAt: new Date().toISOString().slice(0, 10) }
        : null;
      setExams((prev) =>
        prev.map((e) => (e.id === id && updated ? updated : e))
      );
      if (updated) {
        persistExamToCloud(updated, currentUser?.isDemo).catch(console.error);
      }
    } else if (category === 'journals') {
      const target = journals.find((j) => j.id === id);
      const updated = target ? { ...target, topic: cleanTitle } : null;
      setJournals((prev) =>
        prev.map((j) => (j.id === id && updated ? updated : j))
      );
      if (updated) {
        persistJournalToCloud(updated, currentUser?.isDemo).catch(console.error);
      }
    } else if (category === 'attempts') {
      const target = attempts.find((a) => a.id === id);
      const updated = target ? { ...target, examTitle: cleanTitle } : null;
      setAttempts((prev) =>
        prev.map((a) => (a.id === id && updated ? updated : a))
      );
      if (updated) {
        persistAttemptToCloud(updated, currentUser?.isDemo).catch(console.error);
      }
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

    if (authToken) {
      saveWorkspaceToServer(authToken, {
        deletedClassroomIds: Array.from(clsIds),
        deletedDocumentIds: Array.from(docIds),
        deletedExamIds: Array.from(examIds),
        deletedJournalIds: Array.from(journalIds),
        deletedAttemptIds: Array.from(attemptIds),
      }).catch(console.error);
    }
    clsIds.forEach((id) => deleteCloudDoc('classrooms', id, currentUser?.isDemo).catch(console.error));
    docIds.forEach((id) => deleteCloudDoc('documents', id, currentUser?.isDemo).catch(console.error));
    examIds.forEach((id) => deleteCloudDoc('exams', id, currentUser?.isDemo).catch(console.error));
    journalIds.forEach((id) => deleteCloudDoc('journals', id, currentUser?.isDemo).catch(console.error));
    attemptIds.forEach((id) => deleteCloudDoc('cbtAttempts', id, currentUser?.isDemo).catch(console.error));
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
    if (authToken) {
      saveWorkspaceToServer(authToken, { deletedExamIds: [examId] }).catch(console.error);
    }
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
      const nextUser: UserProfile = {
        ...currentUser,
        schoolId: newSchoolId,
        schoolName: nextSchoolName,
      };
      setCurrentUser(nextUser);

      // Persist updated schoolId to Firestore user profile & re-sync school data for Google-authenticated users
      if (auth.currentUser && !nextUser.isDemo) {
        const activeUid = auth.currentUser.uid;
        void (async () => {
          try {
            await saveUserProfileToCloud(nextUser);
            if (oldSchoolId !== newSchoolId) {
              // Re-persist this user's own cloud records with the new NPSN schoolId
              for (const cls of nextBundle.classrooms) {
                if (cls.ownerId === activeUid && cls.schoolId === newSchoolId) {
                  await persistClassroomToCloud(cls, false);
                }
              }
              for (const d of nextBundle.documents) {
                if (d.ownerId === activeUid && d.schoolId === newSchoolId) {
                  await persistDocumentToCloud(d, false);
                }
              }
              for (const j of nextBundle.journals) {
                if (j.ownerId === activeUid && j.schoolId === newSchoolId) {
                  await persistJournalToCloud(j, false);
                }
              }
              for (const ex of nextBundle.exams) {
                if (ex.ownerId === activeUid && ex.schoolId === newSchoolId) {
                  await persistExamToCloud(ex, false);
                }
              }
              for (const esk of nextBundle.extracurriculars) {
                if (esk.coachUid === activeUid && esk.schoolId === newSchoolId) {
                  await persistExtracurricularToCloud(esk, false);
                }
              }
              // Pull any existing cloud records already uploaded by colleagues at this NPSN school
              const synced = await syncCloudDataForUser(nextUser);
              if (synced.schools?.length) {
                setSchools((prev) => mergeSchoolLists(prev, synced.schools, true));
              }
              if (synced.classrooms?.length) {
                setClassrooms((prev) =>
                  mergeRecordsById(prev, synced.classrooms, { preferRemote: true })
                );
              }
              if (synced.extracurriculars?.length) {
                setExtracurriculars((prev) =>
                  mergeRecordsById(prev, synced.extracurriculars, { preferRemote: true })
                );
              }
            }
          } catch (err) {
            console.warn('Cloud school rekey sync warning:', err);
          }
        })();
      }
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
    persistSchoolToCloud(res.updatedSchool, currentUser?.isDemo).catch(console.error);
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
    persistSchoolToCloud(res.updatedSchool, currentUser?.isDemo).catch(console.error);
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
    persistExtracurricularToCloud(program, currentUser?.isDemo).catch(console.error);
  };

  const handleDeleteExtracurricular = (programId: string) => {
    setExtracurriculars((prev) => prev.filter((p) => p.id !== programId));
    if (authToken) {
      saveWorkspaceToServer(authToken, { deletedExtracurricularIds: [programId] }).catch(
        console.error
      );
    }
    deleteCloudDoc('extracurriculars', programId, currentUser?.isDemo).catch(console.error);
  };

  // Unauthenticated view
  if (!currentUser) {
    return (
      <>
        <AuthScreen
          schools={schools}
          exams={exams}
          needsAdminSetup={needsAdminSetup}
          backendAuthAvailable={backendAuthAvailable}
          pendingCount={pendingCount}
          googleLoading={googleLoading}
          authLoading={authLoading}
          authError={authError}
          authErrorActualRole={authErrorActualRole}
          authSuccess={authSuccess}
          onClaimAdmin={handleClaimAdmin}
          onUsernameLogin={handleUsernameLogin}
          onGoogleLogin={handleGoogleLogin}
          onGoogleRegister={handleGoogleRegister}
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
            onSaveSupervisionNote={(note) => {
              setSupervisionNotes((prev) => {
                const idx = prev.findIndex((n) => n.id === note.id);
                if (idx >= 0) {
                  const copy = [...prev];
                  copy[idx] = note;
                  return copy;
                }
                return [note, ...prev];
              });
              persistSupervisionNoteToCloud(note, currentUser?.isDemo).catch(console.error);
            }}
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
              onAddJournal={(j) => {
                setJournals((prev) => [j, ...prev]);
                persistJournalToCloud(j, currentUser?.isDemo).catch(console.error);
              }}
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
