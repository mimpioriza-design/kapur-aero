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
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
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
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota overflow in localStorage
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
  const path = `users/${profile.uid}`;
  try {
    const ref = doc(db, 'users', profile.uid);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      const safeRole = profile.role === 'siswa' ? 'siswa' : 'guru';
      await setDoc(ref, {
        uid: profile.uid.slice(0, 128),
        displayName: profile.displayName.slice(0, 120),
        email: profile.email.slice(0, 160),
        role: safeRole,
        schoolId: profile.schoolId.slice(0, 80),
        schoolName: profile.schoolName.slice(0, 140),
        nipOrNisn: profile.nipOrNisn.slice(0, 40),
        subject: profile.subject.slice(0, 80),
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: profile.displayName.slice(0, 120),
        schoolId: profile.schoolId.slice(0, 80),
        schoolName: profile.schoolName.slice(0, 140),
        nipOrNisn: profile.nipOrNisn.slice(0, 40),
        subject: profile.subject.slice(0, 80),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncCloudDataForUser(user: UserProfile): Promise<Partial<AppDataSnapshot>> {
  if (!auth.currentUser || user.isDemo) return {};

  const result: Partial<AppDataSnapshot> = {};
  const uid = auth.currentUser.uid;

  try {
    const schoolSnap = await getDocs(
      query(collection(db, 'schools'), where('status', '==', 'active'), limit(30))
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
    const clsQuery =
      user.role === 'admin'
        ? query(collection(db, 'classrooms'), limit(40))
        : query(collection(db, 'classrooms'), where('ownerId', '==', uid), limit(20));
    const clsSnap = await getDocs(clsQuery);
    if (!clsSnap.empty) {
      result.classrooms = clsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Classroom, 'id'>),
      }));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'classrooms');
  }

  try {
    const docQuery =
      user.role === 'admin'
        ? query(collection(db, 'documents'), limit(50))
        : query(collection(db, 'documents'), where('ownerId', '==', uid), limit(40));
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
    const examQuery =
      user.role === 'siswa'
        ? query(collection(db, 'exams'), where('isPublishedCbt', '==', true), limit(40))
        : user.role === 'admin'
          ? query(collection(db, 'exams'), limit(40))
          : query(collection(db, 'exams'), where('ownerId', '==', uid), limit(40));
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

  if (user.role === 'admin') {
    try {
      const usersSnap = await getDocs(query(collection(db, 'users'), limit(60)));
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

export async function persistClassroomToCloud(classroom: Classroom, isDemo?: boolean): Promise<void> {
  if (!auth.currentUser || isDemo) return;
  const path = `classrooms/${classroom.id}`;
  try {
    const ref = doc(db, 'classrooms', classroom.id);
    const snap = await getDoc(ref);
    const mutableFields = {
      schoolId: classroom.schoolId.slice(0, 80),
      schoolName: classroom.schoolName.slice(0, 140),
      gradeLevel: classroom.gradeLevel.slice(0, 20),
      fase: classroom.fase.slice(0, 30),
      rombelList: classroom.rombelList.slice(0, 12),
      activeRombel: classroom.activeRombel.slice(0, 30),
      subject: classroom.subject.slice(0, 80),
      academicYear: classroom.academicYear.slice(0, 20),
      semester: classroom.semester,
      kktp: Math.max(0, Math.min(100, classroom.kktp)),
      cpText: classroom.cpText.slice(0, 2500),
      tpList: classroom.tpList.slice(0, 20),
      promesGrid: classroom.promesGrid,
      students: classroom.students.slice(0, 60),
      updatedAt: serverTimestamp(),
    };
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
  const path = `documents/${docItem.id}`;
  try {
    const ref = doc(db, 'documents', docItem.id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        title: docItem.title.slice(0, 180),
        tpCode: docItem.tpCode.slice(0, 20),
        content: docItem.content.slice(0, 20000),
        status: docItem.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: auth.currentUser.uid,
        schoolId: docItem.schoolId.slice(0, 80),
        classroomId: docItem.classroomId.slice(0, 80),
        docType: docItem.docType,
        title: docItem.title.slice(0, 180),
        tpCode: docItem.tpCode.slice(0, 20),
        content: docItem.content.slice(0, 20000),
        status: docItem.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistExamToCloud(exam: ExamPackage, isDemo?: boolean): Promise<void> {
  if (!auth.currentUser || isDemo) return;
  const path = `exams/${exam.id}`;
  try {
    const ref = doc(db, 'exams', exam.id);
    const snap = await getDoc(ref);
    const mutableFields = {
      title: exam.title.slice(0, 180),
      examType: exam.examType,
      subject: exam.subject.slice(0, 80),
      gradeLevel: exam.gradeLevel.slice(0, 20),
      cbtCode: exam.cbtCode.slice(0, 20),
      durationMinutes: Math.max(5, Math.min(240, exam.durationMinutes)),
      isPublishedCbt: Boolean(exam.isPublishedCbt),
      shuffleQuestions: Boolean(exam.shuffleQuestions),
      questions: exam.questions.slice(0, 40),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        ownerId: auth.currentUser.uid,
        ownerName: exam.ownerName.slice(0, 120),
        schoolId: exam.schoolId.slice(0, 80),
        schoolName: exam.schoolName.slice(0, 140),
        classroomId: exam.classroomId.slice(0, 80),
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
  const path = `cbtAttempts/${attempt.id}`;
  try {
    await setDoc(doc(db, 'cbtAttempts', attempt.id), {
      studentUid: auth.currentUser.uid,
      studentName: attempt.studentName.slice(0, 120),
      studentClass: attempt.studentClass.slice(0, 30),
      examId: attempt.examId.slice(0, 80),
      examTitle: attempt.examTitle.slice(0, 180),
      examOwnerId: attempt.examOwnerId.slice(0, 128),
      schoolId: attempt.schoolId.slice(0, 80),
      cbtCode: attempt.cbtCode.slice(0, 20),
      answers: attempt.answers,
      score: Math.max(0, Math.min(100, attempt.score)),
      correctCount: attempt.correctCount,
      totalQuestions: attempt.totalQuestions,
      status: 'submitted',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudDoc(colName: string, id: string, isDemo?: boolean): Promise<void> {
  if (!auth.currentUser || isDemo) return;
  const path = `${colName}/${id}`;
  try {
    await deleteDoc(doc(db, colName, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
