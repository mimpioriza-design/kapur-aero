import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../firebase';
import {
  mergeRecordsById,
  stripHeavyBase64ForLocalStorage,
  stripUndefinedDeep,
} from '../utils/persistenceLogic';
import type {
  AdminDocument,
  CbtAttempt,
  Classroom,
  ExamPackage,
  ExtracurricularProgram,
  School,
  SupervisionNote,
  TeachingJournal,
  UserProfile,
} from '../types';

const STORAGE_KEY = 'kapuraero_local_state_v2';
const IDB_NAME = 'kapuraero_persistent_db';
const IDB_STORE = 'snapshots';
const IDB_KEY = 'main_snapshot_v1';

export interface AppDataSnapshot {
  schools: School[];
  users: UserProfile[];
  classrooms: Classroom[];
  documents: AdminDocument[];
  journals: TeachingJournal[];
  exams: ExamPackage[];
  attempts: CbtAttempt[];
  supervisionNotes: SupervisionNote[];
  extracurriculars?: ExtracurricularProgram[];
}

function openSnapshotDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadIndexedDbState(): Promise<Partial<AppDataSnapshot> | null> {
  const database = await openSnapshotDb();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        database.close();
        resolve((req.result as Partial<AppDataSnapshot> | undefined) ?? null);
      };
      req.onerror = () => {
        database.close();
        resolve(null);
      };
    } catch {
      database.close();
      resolve(null);
    }
  });
}

export async function saveIndexedDbState(state: AppDataSnapshot): Promise<void> {
  const database = await openSnapshotDb();
  if (!database) return;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(state, IDB_KEY);
      tx.oncomplete = () => {
        database.close();
        resolve();
      };
      tx.onerror = () => {
        database.close();
        resolve();
      };
    } catch {
      database.close();
      resolve();
    }
  });
}

export function loadLocalState(): Partial<AppDataSnapshot> | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<AppDataSnapshot>;
  } catch {
    return null;
  }
}

export function saveLocalState(state: AppDataSnapshot): void {
  // Always persist full high-capacity snapshot (including logos & eskul photos) in IndexedDB
  void saveIndexedDbState(state);

  // Also keep synchronous localStorage snapshot for instant reload hydration
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Fallback if base64 images push JSON past browser 5 MB localStorage quota:
    // save full structured academic records without heavy base64 strings
    try {
      const compact = stripHeavyBase64ForLocalStorage(state);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // IndexedDB still retains full data
    }
  }
}

function toSafeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || `doc-${Date.now()}`;
}

/**
 * Loads the non-PII public school catalog directly from Firestore before sign-in
 * so users on any laptop, phone, or static Vercel deployment immediately see all registered NPSN schools.
 */
export async function fetchPublicSchoolsFromCloud(): Promise<School[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'publicSchools'), where('status', '==', 'active'), limit(80))
    );
    if (snap.empty) return [];
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name || 'Sekolah'),
        npsn: String(data.npsn || ''),
        schoolCode: String(data.schoolCode || data.npsn || ''),
        educationLevel: data.educationLevel as School['educationLevel'],
        regencyHeader: 'DINAS PENDIDIKAN',
        address: '-',
        principalName: '-',
        principalNip: '-',
        academicYear: String(data.academicYear || '2026/2027'),
        semester: data.semester === 'Genap' ? 'Genap' : 'Ganjil',
        status: data.status === 'inactive' ? 'inactive' : 'active',
      };
    });
  } catch (error) {
    console.warn('Public school catalog lookup warning:', error);
    return [];
  }
}

export async function persistPublicSchoolSummaryToCloud(
  school: School,
  isDemo?: boolean
): Promise<void> {
  if (!auth.currentUser || isDemo) return;
  const safeId = toSafeFirestoreId(school.id);
  try {
    const ref = doc(db, 'publicSchools', safeId);
    const snap = await getDoc(ref);
    const payload = stripUndefinedDeep({
      name: (school.name || 'Sekolah').slice(0, 140),
      npsn: (school.npsn || '00000').padEnd(5, '0').slice(0, 20),
      schoolCode: (school.schoolCode || school.npsn || 'SCH1').padEnd(4, '0').slice(0, 24),
      ...(school.educationLevel ? { educationLevel: school.educationLevel } : {}),
      academicYear: (school.academicYear || '2026/2027').slice(0, 20),
      semester: school.semester === 'Genap' ? 'Genap' : 'Ganjil',
      status: school.status === 'inactive' ? 'inactive' : 'active',
      updatedAt: serverTimestamp(),
    });
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    console.warn('Public school catalog sync warning:', error);
  }
}

export async function backfillPublicSchoolsCatalog(
  schoolsToSync: School[],
  options: { isAdmin: boolean; activeSchoolId?: string; isDemo?: boolean }
): Promise<void> {
  if (!auth.currentUser || options.isDemo || schoolsToSync.length === 0) return;
  const targets = options.isAdmin
    ? schoolsToSync.filter((s) => s.status !== 'inactive')
    : schoolsToSync.filter((s) => s.id === options.activeSchoolId && s.status !== 'inactive');

  for (const sch of targets.slice(0, 30)) {
    try {
      await persistPublicSchoolSummaryToCloud(sch, false);
    } catch {
      // Skip schools this user does not own
    }
  }
}

export async function adminUpsertUserInCloud(profile: UserProfile): Promise<void> {
  if (!auth.currentUser || profile.isDemo) return;
  const safeUid = toSafeFirestoreId(profile.uid);
  const path = `users/${safeUid}`;
  try {
    const ref = doc(db, 'users', safeUid);
    const existing = await getDoc(ref);
    const payload = stripUndefinedDeep({
      uid: safeUid.slice(0, 128),
      username: (profile.username || profile.email.split('@')[0] || 'user').slice(0, 40),
      displayName: (profile.displayName || 'Pengguna').slice(0, 120),
      email: (profile.email || `${safeUid}@sekolah.sch.id`).slice(0, 160),
      role: profile.role,
      schoolId: (profile.role === 'admin' ? 'ALL' : profile.schoolId || '').slice(0, 80),
      schoolName: (profile.role === 'admin' ? '' : profile.schoolName || '').slice(0, 140),
      nipOrNisn: (profile.nipOrNisn || '-').slice(0, 40),
      subject: (profile.subject || 'Umum').slice(0, 80),
      ...(profile.teacherType ? { teacherType: profile.teacherType } : {}),
      status:
        profile.status === 'pending'
          ? 'pending'
          : profile.status === 'inactive'
            ? 'inactive'
            : 'active',
      updatedAt: serverTimestamp(),
    });
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminDeleteUserInCloud(uid: string): Promise<void> {
  if (!auth.currentUser) return;
  const safeUid = toSafeFirestoreId(uid);
  const path = `users/${safeUid}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserProfileFromCloud(uid: string): Promise<UserProfile | null> {
  if (!auth.currentUser) return null;
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid || uid),
      username: String(data.username || String(data.email || uid).split('@')[0]),
      displayName: String(data.displayName || ''),
      email: String(data.email || ''),
      role: (data.role as UserProfile['role']) || 'guru',
      schoolId: String(data.schoolId || ''),
      schoolName: String(data.schoolName || ''),
      nipOrNisn: String(data.nipOrNisn || ''),
      subject: String(data.subject || ''),
      teacherType: data.teacherType as UserProfile['teacherType'],
      status:
        data.status === 'pending'
          ? 'pending'
          : data.status === 'inactive'
            ? 'inactive'
            : 'active',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserProfileToCloud(profile: UserProfile): Promise<void> {
  if (!auth.currentUser || profile.isDemo) return;
  const uid = auth.currentUser.uid;
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const existing = await getDoc(ref);
    const isBootAdmin =
      (auth.currentUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    if (!existing.exists()) {
      const safeRole: UserProfile['role'] =
        isBootAdmin && profile.role === 'admin'
          ? 'admin'
          : profile.role === 'kepala_sekolah' || profile.role === 'siswa' || profile.role === 'guru'
            ? profile.role
            : 'guru';
      await setDoc(
        ref,
        stripUndefinedDeep({
          uid: uid.slice(0, 128),
          username: (profile.username || profile.email.split('@')[0] || 'user').slice(0, 40),
          displayName: (profile.displayName || 'Pengguna').slice(0, 120),
          email: (auth.currentUser.email || profile.email || 'user@sekolah.sch.id').slice(0, 160),
          role: safeRole,
          schoolId: (profile.schoolId || '').slice(0, 80),
          schoolName: (profile.schoolName || '').slice(0, 140),
          nipOrNisn: (profile.nipOrNisn || '-').slice(0, 40),
          subject: (profile.subject || 'Umum').slice(0, 80),
          ...(profile.teacherType ? { teacherType: profile.teacherType } : {}),
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      await updateDoc(
        ref,
        stripUndefinedDeep({
          username: (profile.username || profile.email.split('@')[0] || 'user').slice(0, 40),
          displayName: (profile.displayName || 'Pengguna').slice(0, 120),
          schoolId: (profile.schoolId || '').slice(0, 80),
          schoolName: (profile.schoolName || '').slice(0, 140),
          nipOrNisn: (profile.nipOrNisn || '-').slice(0, 40),
          subject: (profile.subject || 'Umum').slice(0, 80),
          ...(profile.teacherType ? { teacherType: profile.teacherType } : {}),
          updatedAt: serverTimestamp(),
        })
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncCloudDataForUser(user: UserProfile): Promise<Partial<AppDataSnapshot>> {
  if (!auth.currentUser || user.isDemo) return {};

  const result: Partial<AppDataSnapshot> = {};
  const uid = auth.currentUser.uid;
  const isAdmin = user.role === 'admin';
  const isPrincipal = user.role === 'kepala_sekolah';
  const isEducator = user.role === 'guru' || isPrincipal;
  const hasSchoolScope = Boolean(user.schoolId && user.schoolId !== 'ALL');

  try {
    const schoolSnap = await getDocs(
      isAdmin
        ? query(collection(db, 'schools'), limit(80))
        : query(collection(db, 'schools'), where('status', '==', 'active'), limit(60))
    );
    if (!schoolSnap.empty) {
      result.schools = schoolSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<School, 'id'>),
      }));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'schools');
  }

  try {
    let loadedClassrooms: Classroom[] = [];
    if (isAdmin) {
      const clsSnap = await getDocs(query(collection(db, 'classrooms'), limit(80)));
      loadedClassrooms = clsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Classroom, 'id'>),
      }));
    } else if (isEducator) {
      const ownSnap = await getDocs(
        query(collection(db, 'classrooms'), where('ownerId', '==', uid), limit(30))
      );
      loadedClassrooms = ownSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Classroom, 'id'>),
      }));
      if (hasSchoolScope) {
        const schoolSnap = await getDocs(
          query(collection(db, 'classrooms'), where('schoolId', '==', user.schoolId), limit(60))
        );
        const schoolItems = schoolSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Classroom, 'id'>),
        }));
        loadedClassrooms = mergeRecordsById(loadedClassrooms, schoolItems, { preferRemote: true });
      }
    }
    if (loadedClassrooms.length > 0) {
      result.classrooms = loadedClassrooms;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'classrooms');
  }

  try {
    const docQuery = isAdmin
      ? query(collection(db, 'documents'), limit(100))
      : isPrincipal && hasSchoolScope
        ? query(collection(db, 'documents'), where('schoolId', '==', user.schoolId), limit(80))
        : query(collection(db, 'documents'), where('ownerId', '==', uid), limit(60));
    const docSnap = await getDocs(docQuery);
    if (!docSnap.empty) {
      result.documents = docSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AdminDocument, 'id'>),
      }));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'documents');
  }

  try {
    const journalQuery = isAdmin
      ? query(collection(db, 'journals'), limit(100))
      : isPrincipal && hasSchoolScope
        ? query(collection(db, 'journals'), where('schoolId', '==', user.schoolId), limit(80))
        : query(collection(db, 'journals'), where('ownerId', '==', uid), limit(60));
    const journalSnap = await getDocs(journalQuery);
    if (!journalSnap.empty) {
      result.journals = journalSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<TeachingJournal, 'id'>),
      }));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'journals');
  }

  try {
    const examQuery =
      user.role === 'siswa'
        ? query(collection(db, 'exams'), where('isPublishedCbt', '==', true), limit(60))
        : isAdmin
          ? query(collection(db, 'exams'), limit(80))
          : isPrincipal && hasSchoolScope
            ? query(collection(db, 'exams'), where('schoolId', '==', user.schoolId), limit(60))
            : query(collection(db, 'exams'), where('ownerId', '==', uid), limit(60));
    const examSnap = await getDocs(examQuery);
    if (!examSnap.empty) {
      result.exams = examSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ExamPackage, 'id'>),
      }));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'exams');
  }

  try {
    const attemptQuery = isAdmin
      ? query(collection(db, 'cbtAttempts'), limit(120))
      : user.role === 'siswa'
        ? query(collection(db, 'cbtAttempts'), where('studentUid', '==', uid), limit(60))
        : isPrincipal && hasSchoolScope
          ? query(collection(db, 'cbtAttempts'), where('schoolId', '==', user.schoolId), limit(100))
          : query(collection(db, 'cbtAttempts'), where('examOwnerId', '==', uid), limit(80));
    const attemptSnap = await getDocs(attemptQuery);
    if (!attemptSnap.empty) {
      result.attempts = attemptSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CbtAttempt, 'id'>),
      }));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'cbtAttempts');
  }

  try {
    let loadedEskuls: ExtracurricularProgram[] = [];
    if (isAdmin) {
      const eskulSnap = await getDocs(query(collection(db, 'extracurriculars'), limit(80)));
      loadedEskuls = eskulSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ExtracurricularProgram, 'id'>),
      }));
    } else if (isEducator) {
      const ownSnap = await getDocs(
        query(collection(db, 'extracurriculars'), where('ownerId', '==', uid), limit(40))
      );
      loadedEskuls = ownSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ExtracurricularProgram, 'id'>),
      }));
      if (hasSchoolScope) {
        const schoolSnap = await getDocs(
          query(collection(db, 'extracurriculars'), where('schoolId', '==', user.schoolId), limit(60))
        );
        const schoolItems = schoolSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ExtracurricularProgram, 'id'>),
        }));
        loadedEskuls = mergeRecordsById(loadedEskuls, schoolItems, { preferRemote: true });
      }
    }
    if (loadedEskuls.length > 0) {
      result.extracurriculars = loadedEskuls;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'extracurriculars');
  }

  try {
    if (isAdmin || isEducator) {
      const supQuery = isAdmin
        ? query(collection(db, 'supervisionNotes'), limit(80))
        : hasSchoolScope
          ? query(collection(db, 'supervisionNotes'), where('schoolId', '==', user.schoolId), limit(60))
          : query(collection(db, 'supervisionNotes'), where('ownerId', '==', uid), limit(40));
      const supSnap = await getDocs(supQuery);
      if (!supSnap.empty) {
        result.supervisionNotes = supSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SupervisionNote, 'id'>),
        }));
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'supervisionNotes');
  }

  if (isAdmin) {
    try {
      const usersSnap = await getDocs(query(collection(db, 'users'), limit(100)));
      if (!usersSnap.empty) {
        result.users = usersSnap.docs.map((d) => ({
          uid: d.id,
          ...(d.data() as Omit<UserProfile, 'uid'>),
        }));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }
  }

  return result;
}

export async function persistSchoolToCloud(school: School, isDemo?: boolean): Promise<void> {
  if (!auth.currentUser || isDemo) return;
  const safeId = toSafeFirestoreId(school.id);
  const path = `schools/${safeId}`;
  try {
    const ref = doc(db, 'schools', safeId);
    const snap = await getDoc(ref);
    const baseFields = stripUndefinedDeep({
      name: (school.name || 'Sekolah').slice(0, 140),
      npsn: (school.npsn || '00000').padEnd(5, '0').slice(0, 20),
      schoolCode: (school.schoolCode || school.npsn || 'SCH1').padEnd(4, '0').slice(0, 24),
      ...(school.educationLevel ? { educationLevel: school.educationLevel } : {}),
      regencyHeader: (school.regencyHeader || '').slice(0, 180),
      address: (school.address || '').slice(0, 250),
      principalName: (school.principalName || '').slice(0, 120),
      principalNip: (school.principalNip || '').slice(0, 40),
      academicYear: (school.academicYear || '2026/2027').slice(0, 20),
      semester: school.semester === 'Genap' ? 'Genap' : 'Ganjil',
      ...(school.activeGradingPeriod ? { activeGradingPeriod: school.activeGradingPeriod } : {}),
      ...(school.gradingDeadline ? { gradingDeadline: school.gradingDeadline.slice(0, 40) } : {}),
      status: school.status === 'inactive' ? 'inactive' : 'active',
      updatedAt: serverTimestamp(),
    });
    if (snap.exists()) {
      await updateDoc(ref, baseFields);
    } else {
      await setDoc(ref, {
        ownerId: auth.currentUser.uid,
        ...baseFields,
        createdAt: serverTimestamp(),
      });
    }
    await persistPublicSchoolSummaryToCloud(school, isDemo);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistClassroomToCloud(classroom: Classroom, isDemo?: boolean): Promise<void> {
  if (!auth.currentUser || isDemo) return;
  const safeId = toSafeFirestoreId(classroom.id);
  const path = `classrooms/${safeId}`;
  try {
    const ref = doc(db, 'classrooms', safeId);
    const snap = await getDoc(ref);
    const mutableFields = stripUndefinedDeep({
      schoolId: (classroom.schoolId || '').slice(0, 80),
      schoolName: (classroom.schoolName || '').slice(0, 140),
      gradeLevel: (classroom.gradeLevel || '').slice(0, 20),
      fase: (classroom.fase || '').slice(0, 30),
      rombelList: (classroom.rombelList || []).slice(0, 24),
      activeRombel: (classroom.activeRombel || '').slice(0, 30),
      subject: (classroom.subject || '').slice(0, 80),
      ...(classroom.teacherType ? { teacherType: classroom.teacherType } : {}),
      ...(Array.isArray(classroom.subjects) ? { subjects: classroom.subjects.slice(0, 20) } : {}),
      ...(classroom.subjectWorkspaces ? { subjectWorkspaces: classroom.subjectWorkspaces } : {}),
      academicYear: (classroom.academicYear || '2026/2027').slice(0, 20),
      semester: classroom.semester === 'Genap' ? 'Genap' : 'Ganjil',
      kktp: Math.max(0, Math.min(100, Number(classroom.kktp) || 75)),
      cpText: (classroom.cpText || '').slice(0, 4000),
      tpList: (classroom.tpList || []).slice(0, 30),
      promesGrid: classroom.promesGrid || {},
      students: (classroom.students || []).slice(0, 200),
      ...(classroom.attendanceLog ? { attendanceLog: classroom.attendanceLog } : {}),
      ...(classroom.gradeSubmissions ? { gradeSubmissions: classroom.gradeSubmissions } : {}),
      updatedAt: serverTimestamp(),
    });
    if (snap.exists()) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        ownerId: auth.currentUser.uid,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistDocumentToCloud(docItem: AdminDocument, isDemo?: boolean): Promise<void> {
  if (!auth.currentUser || isDemo) return;
  const safeId = toSafeFirestoreId(docItem.id);
  const path = `documents/${safeId}`;
  try {
    const ref = doc(db, 'documents', safeId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        title: (docItem.title || '').slice(0, 180),
        tpCode: (docItem.tpCode || '').slice(0, 20),
        content: (docItem.content || '').slice(0, 25000),
        status: docItem.status === 'draft' ? 'draft' : 'ready',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: auth.currentUser.uid,
        schoolId: (docItem.schoolId || '').slice(0, 80),
        classroomId: (docItem.classroomId || '').slice(0, 80),
        docType: docItem.docType,
        title: (docItem.title || '').slice(0, 180),
        tpCode: (docItem.tpCode || '').slice(0, 20),
        content: (docItem.content || '').slice(0, 25000),
        status: docItem.status === 'draft' ? 'draft' : 'ready',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistJournalToCloud(journal: TeachingJournal, isDemo?: boolean): Promise<void> {
  if (!auth.currentUser || isDemo) return;
  const safeId = toSafeFirestoreId(journal.id);
  const path = `journals/${safeId}`;
  try {
    const ref = doc(db, 'journals', safeId);
    const snap = await getDoc(ref);
    const mutableFields = {
      rombel: (journal.rombel || '').slice(0, 30),
      date: (journal.date || '').slice(0, 20),
      topic: (journal.topic || '').slice(0, 200),
      activity: (journal.activity || '').slice(0, 1000),
      notes: (journal.notes || '').slice(0, 1000),
      hadirCount: Math.max(0, Math.min(500, Number(journal.hadirCount) || 0)),
      izinCount: Math.max(0, Math.min(500, Number(journal.izinCount) || 0)),
      sakitCount: Math.max(0, Math.min(500, Number(journal.sakitCount) || 0)),
      alpaCount: Math.max(0, Math.min(500, Number(journal.alpaCount) || 0)),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        ownerId: auth.currentUser.uid,
        schoolId: (journal.schoolId || '').slice(0, 80),
        classroomId: (journal.classroomId || '').slice(0, 80),
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistExamToCloud(exam: ExamPackage, isDemo?: boolean): Promise<void> {
  if (!auth.currentUser || isDemo) return;
  const safeId = toSafeFirestoreId(exam.id);
  const path = `exams/${safeId}`;
  try {
    const ref = doc(db, 'exams', safeId);
    const snap = await getDoc(ref);
    const mutableFields = stripUndefinedDeep({
      title: (exam.title || '').slice(0, 180),
      examType: exam.examType,
      subject: (exam.subject || '').slice(0, 80),
      gradeLevel: (exam.gradeLevel || '').slice(0, 20),
      cbtCode: (exam.cbtCode || '').slice(0, 20),
      durationMinutes: Math.max(5, Math.min(240, Number(exam.durationMinutes) || 60)),
      isPublishedCbt: Boolean(exam.isPublishedCbt),
      shuffleQuestions: Boolean(exam.shuffleQuestions),
      questions: (exam.questions || []).slice(0, 40),
      updatedAt: serverTimestamp(),
    });
    if (snap.exists()) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        ownerId: auth.currentUser.uid,
        ownerName: (exam.ownerName || '').slice(0, 120),
        schoolId: (exam.schoolId || '').slice(0, 80),
        schoolName: (exam.schoolName || '').slice(0, 140),
        classroomId: (exam.classroomId || '').slice(0, 80),
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistAttemptToCloud(attempt: CbtAttempt, isDemo?: boolean): Promise<void> {
  if (!auth.currentUser || isDemo) return;
  const safeId = toSafeFirestoreId(attempt.id);
  const path = `cbtAttempts/${safeId}`;
  try {
    await setDoc(doc(db, 'cbtAttempts', safeId), {
      studentUid: auth.currentUser.uid,
      studentName: (attempt.studentName || '').slice(0, 120),
      studentClass: (attempt.studentClass || '').slice(0, 30),
      examId: (attempt.examId || '').slice(0, 80),
      examTitle: (attempt.examTitle || '').slice(0, 180),
      examOwnerId: (attempt.examOwnerId || '').slice(0, 128),
      schoolId: (attempt.schoolId || '').slice(0, 80),
      cbtCode: (attempt.cbtCode || '').slice(0, 20),
      answers: attempt.answers || {},
      score: Math.max(0, Math.min(100, Number(attempt.score) || 0)),
      correctCount: Math.max(0, Number(attempt.correctCount) || 0),
      totalQuestions: Math.max(0, Number(attempt.totalQuestions) || 0),
      status: 'submitted',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function persistExtracurricularToCloud(
  program: ExtracurricularProgram,
  isDemo?: boolean
): Promise<void> {
  if (!auth.currentUser || isDemo) return;
  const safeId = toSafeFirestoreId(program.id);
  const path = `extracurriculars/${safeId}`;
  try {
    const ref = doc(db, 'extracurriculars', safeId);
    const snap = await getDoc(ref);
    // Keep base64 activity photos strictly in IndexedDB / local store (Firestore 1MB doc limit)
    const mutableFields = stripUndefinedDeep({
      name: (program.name || 'Ekstrakurikuler').slice(0, 120),
      category: program.category,
      coachUid: (program.coachUid || auth.currentUser.uid).slice(0, 128),
      coachName: (program.coachName || '').slice(0, 120),
      ...(program.coachNip ? { coachNip: program.coachNip.slice(0, 40) } : {}),
      schedule: (program.schedule || '').slice(0, 120),
      location: (program.location || '').slice(0, 120),
      description: (program.description || '').slice(0, 1000),
      ...(Array.isArray(program.targetGrades) ? { targetGrades: program.targetGrades.slice(0, 12) } : {}),
      ...(program.curriculum ? { curriculum: program.curriculum } : {}),
      ...(program.attendanceLog ? { attendanceLog: program.attendanceLog } : {}),
      members: (program.members || []).slice(0, 200),
      ...(program.gradeSubmissions ? { gradeSubmissions: program.gradeSubmissions } : {}),
      updatedAt: serverTimestamp(),
    });
    if (snap.exists()) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        ownerId: auth.currentUser.uid,
        schoolId: (program.schoolId || '').slice(0, 80),
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistSupervisionNoteToCloud(
  note: SupervisionNote,
  isDemo?: boolean
): Promise<void> {
  if (!auth.currentUser || isDemo) return;
  const safeId = toSafeFirestoreId(note.id);
  const path = `supervisionNotes/${safeId}`;
  try {
    const ref = doc(db, 'supervisionNotes', safeId);
    const snap = await getDoc(ref);
    const mutableFields = {
      teacherName: (note.teacherName || '').slice(0, 120),
      reviewerName: (note.reviewerName || '').slice(0, 120),
      status: note.status,
      note: (note.note || '').slice(0, 2000),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        ownerId: auth.currentUser.uid,
        schoolId: (note.schoolId || '').slice(0, 80),
        teacherUid: (note.teacherUid || '').slice(0, 128),
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudDoc(colName: string, id: string, isDemo?: boolean): Promise<void> {
  if (!auth.currentUser || isDemo) return;
  const safeId = toSafeFirestoreId(id);
  const path = `${colName}/${safeId}`;
  try {
    await deleteDoc(doc(db, colName, safeId));
    if (colName === 'schools') {
      await deleteDoc(doc(db, 'publicSchools', safeId)).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
