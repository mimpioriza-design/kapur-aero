import type {
  EducationLevel,
  School,
  TeacherAssignmentType,
  UserAccountStatus,
  UserProfile,
  UserRole,
} from '../types';

export interface AuthStatusResponse {
  needsAdminSetup: boolean;
  envAdminConfigured: boolean;
  pendingCount: number;
  schools?: School[];
}

export interface AuthLoginResponse {
  token: string;
  user: UserProfile;
  users?: UserProfile[];
  schools?: School[];
}

export class AuthRequestError extends Error {
  actualRole?: UserRole;
  status?: number;
  constructor(message: string, actualRole?: UserRole, status?: number) {
    super(message);
    this.actualRole = actualRole;
    this.status = status;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => ({}))) as { error?: string; actualRole?: UserRole };
  if (!res.ok) {
    if (res.status === 404 && url.startsWith('/api/auth/')) {
      throw new AuthRequestError(
        'Login username/password tidak tersedia di hosting statis (seperti Vercel). Gunakan tombol "Masuk dengan Akun Google (Cloud)" di bawah agar akun dan data sekolah tersinkron di semua perangkat.',
        undefined,
        404
      );
    }
    throw new AuthRequestError(
      data.error || `Permintaan gagal (${res.status})`,
      data.actualRole,
      res.status
    );
  }
  return data as T;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return requestJson<AuthStatusResponse>('/api/auth/status');
}

export async function exchangeFirebaseSession(
  idToken: string,
  profileHint?: {
    role?: UserRole;
    schoolId?: string;
    schoolName?: string;
    teacherType?: TeacherAssignmentType;
    displayName?: string;
    nipOrNisn?: string;
    subject?: string;
  }
): Promise<AuthLoginResponse> {
  return requestJson<AuthLoginResponse>('/api/auth/firebase-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken, profileHint }),
  });
}

export async function claimInitialAdminPassword(password: string): Promise<AuthLoginResponse> {
  return requestJson<AuthLoginResponse>('/api/auth/claim-admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
}

export async function loginWithUsernamePassword(
  username: string,
  password: string,
  role?: UserRole
): Promise<AuthLoginResponse> {
  return requestJson<AuthLoginResponse>('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, role }),
  });
}

export async function registerUserAccount(payload: {
  username: string;
  password: string;
  displayName: string;
  email: string;
  role: UserRole;
  schoolId: string;
  schoolName: string;
  schoolCodeOrNpsn?: string;
  educationLevel?: EducationLevel;
  nipOrNisn: string;
  subject: string;
  teacherType?: TeacherAssignmentType;
}): Promise<{ message: string; user: UserProfile; school?: School; schools?: School[] }> {
  return requestJson<{ message: string; user: UserProfile; school?: School; schools?: School[] }>(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
}

export async function adminFetchUsers(token: string): Promise<UserProfile[]> {
  const res = await requestJson<{ users: UserProfile[] }>('/api/admin/users', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.users;
}

export async function adminCreateUser(
  token: string,
  payload: {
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
    status?: UserAccountStatus;
  }
): Promise<{ user: UserProfile; users: UserProfile[] }> {
  return requestJson<{ user: UserProfile; users: UserProfile[] }>('/api/admin/users', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
}

export async function adminUpdateUser(
  token: string,
  uid: string,
  patch: {
    role?: UserRole;
    schoolId?: string;
    schoolName?: string;
    status?: UserAccountStatus;
    newPassword?: string;
    displayName?: string;
    email?: string;
    nipOrNisn?: string;
    subject?: string;
    teacherType?: TeacherAssignmentType;
  }
): Promise<{ user: UserProfile; users: UserProfile[] }> {
  return requestJson<{ user: UserProfile; users: UserProfile[] }>(`/api/admin/users/${encodeURIComponent(uid)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
}

export async function adminDeleteUser(
  token: string,
  uid: string
): Promise<{ ok: boolean; users: UserProfile[] }> {
  return requestJson<{ ok: boolean; users: UserProfile[] }>(`/api/admin/users/${encodeURIComponent(uid)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function adminBulkDeleteUsers(
  token: string,
  uids: string[]
): Promise<{ ok: boolean; deletedCount: number; users: UserProfile[] }> {
  return requestJson<{ ok: boolean; deletedCount: number; users: UserProfile[] }>(
    '/api/admin/users/bulk-delete',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ uids }),
    }
  );
}

export async function updateMyAvatar(
  token: string,
  avatarUrl: string
): Promise<{ user: UserProfile }> {
  return requestJson<{ user: UserProfile }>('/api/auth/profile', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ avatarUrl }),
  });
}

export async function upsertSchoolOnServer(
  token: string,
  payload: Partial<School> & { targetSchoolId?: string }
): Promise<{ school: School; schools: School[]; users?: UserProfile[] }> {
  return requestJson<{ school: School; schools: School[]; users?: UserProfile[] }>(
    '/api/schools/upsert',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteSchoolsOnServer(
  token: string,
  ids: string[]
): Promise<{ ok: boolean; schools: School[] }> {
  return requestJson<{ ok: boolean; schools: School[] }>('/api/schools/delete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ ids }),
  });
}

export interface WorkspaceSyncPayload {
  schools?: School[];
  classrooms?: unknown[];
  documents?: unknown[];
  journals?: unknown[];
  exams?: unknown[];
  attempts?: unknown[];
  supervisionNotes?: unknown[];
  extracurriculars?: unknown[];
  deletedClassroomIds?: string[];
  deletedDocumentIds?: string[];
  deletedJournalIds?: string[];
  deletedExamIds?: string[];
  deletedAttemptIds?: string[];
  deletedExtracurricularIds?: string[];
}

export async function fetchWorkspaceFromServer(token: string): Promise<WorkspaceSyncPayload> {
  return requestJson<WorkspaceSyncPayload>('/api/workspace/sync', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function saveWorkspaceToServer(
  token: string,
  payload: WorkspaceSyncPayload
): Promise<{ ok: boolean; savedAt: string }> {
  return requestJson<{ ok: boolean; savedAt: string }>('/api/workspace/sync', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
}

