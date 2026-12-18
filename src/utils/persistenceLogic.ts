import type { School, TeacherAssignmentType, UserProfile, UserRole } from '../types';

/**
 * Merges two entity arrays keyed by `id` without wiping out unsynced local records.
 * When `preferRemote` is true, matching IDs take the remote item while preserving
 * local-only items; when false, local edits win for matching IDs.
 */
export function mergeRecordsById<T extends { id: string }>(
  local: T[],
  remote?: T[],
  options: { preferRemote?: boolean } = {}
): T[] {
  if (!remote || remote.length === 0) return local;
  const preferRemote = options.preferRemote ?? true;
  const map = new Map<string, T>();

  if (preferRemote) {
    for (const item of local) {
      if (item?.id) map.set(item.id, item);
    }
    for (const item of remote) {
      if (item?.id) map.set(item.id, item);
    }
  } else {
    for (const item of remote) {
      if (item?.id) map.set(item.id, item);
    }
    for (const item of local) {
      if (item?.id) map.set(item.id, item);
    }
  }

  return Array.from(map.values());
}

/**
 * Safely merges school lists without clobbering local edits or uploaded Kop Surat logos
 * with stale default seed records from unauthenticated status checks.
 */
export function mergeSchoolsSafely(
  localSchools: School[],
  incomingSchools?: School[],
  options: { preferIncoming?: boolean } = {}
): School[] {
  if (!incomingSchools || incomingSchools.length === 0) return localSchools;
  const preferIncoming = options.preferIncoming ?? false;
  const map = new Map<string, School>();

  for (const s of localSchools) {
    if (s?.id) map.set(s.id, s);
  }

  for (const incoming of incomingSchools) {
    if (!incoming?.id) continue;
    const prev = map.get(incoming.id);
    if (!prev) {
      map.set(incoming.id, incoming);
      continue;
    }

    if (preferIncoming) {
      map.set(incoming.id, {
        ...prev,
        ...incoming,
        logoUrl: incoming.logoUrl || prev.logoUrl,
        educationLevel: incoming.educationLevel || prev.educationLevel,
        activeGradingPeriod: incoming.activeGradingPeriod || prev.activeGradingPeriod,
        gradingDeadline: incoming.gradingDeadline || prev.gradingDeadline,
      });
    } else {
      // Keep local edited fields, filling in any missing metadata from incoming
      map.set(incoming.id, {
        ...incoming,
        ...prev,
        logoUrl: prev.logoUrl || incoming.logoUrl,
        educationLevel: prev.educationLevel || incoming.educationLevel,
        activeGradingPeriod: prev.activeGradingPeriod || incoming.activeGradingPeriod,
        gradingDeadline: prev.gradingDeadline || incoming.gradingDeadline,
      });
    }
  }

  return Array.from(map.values());
}

/**
 * Recursively strips `undefined` properties so Firestore setDoc/updateDoc calls
 * never reject optional fields.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    // Preserve special SDK objects (like FieldValue / Timestamp) untouched
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Produces a lightweight copy of a serializable snapshot with heavy base64 data URLs
 * (> 16 KB) stripped so localStorage fallback never silently fails on the 5 MB browser cap.
 */
export function stripHeavyBase64ForLocalStorage<T>(value: T, maxDataUrlLen = 16000): T {
  if (typeof value === 'string') {
    if (value.startsWith('data:image/') && value.length > maxDataUrlLen) {
      return '' as unknown as T;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripHeavyBase64ForLocalStorage(item, maxDataUrlLen)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = stripHeavyBase64ForLocalStorage(v, maxDataUrlLen);
    }
    return out as T;
  }
  return value;
}

export interface GoogleAccountIdentity {
  uid: string;
  email?: string | null;
  displayName?: string | null;
  photoURL?: string | null;
}

export interface GoogleRegistrationPreset {
  role: UserRole;
  teacherType?: TeacherAssignmentType;
  schoolId: string;
  schoolName: string;
  displayName?: string;
  nipOrNisn?: string;
  subject?: string;
}

/**
 * Formats Firebase Auth client errors (especially `auth/unauthorized-domain` on Vercel/custom hosts)
 * into clear, actionable Indonesian messages.
 */
export function formatFirebaseAuthError(error: unknown, hostname?: string): string {
  const raw = error instanceof Error ? error.message : String(error || '');
  if (raw.includes('auth/unauthorized-domain')) {
    const hostLabel = hostname || 'domain ini';
    return `Domain "${hostLabel}" belum diizinkan untuk Login Google di Firebase. Buka Firebase Console → Authentication → Settings → Authorized domains, lalu tambahkan "${hostLabel}".`;
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Jendela login Google ditutup sebelum selesai. Silakan klik tombol Masuk dengan Google kembali.';
  }
  if (raw.includes('auth/popup-blocked')) {
    return 'Popup login Google diblokir oleh browser. Izinkan popup untuk situs ini lalu coba kembali.';
  }
  return raw ? `Gagal masuk dengan Google: ${raw}` : 'Gagal masuk dengan Google.';
}

/**
 * Resolves the authoritative profile when a user signs in with Google (Firebase Auth).
 * Priority for non-admin users:
 *   1. Existing Firestore `users/{uid}` document (`cloudProfile`) — survives server restarts & Vercel deploys.
 *      If an explicit `registrationPreset` was submitted from "Daftar Baru", safe mutable fields
 *      (schoolId, schoolName, teacherType, nipOrNisn, subject, displayName) are updated while keeping `role` immutable.
 *   2. Explicit `registrationPreset` or server session profile (`serverProfile`) — when `cloudProfile` does not exist yet.
 *   3. Fresh profile constructed from Google identity + selected non-admin role.
 * Never allows non-bootstrapped accounts to escalate to `admin`.
 */
export function resolveAuthoritativeGoogleProfile(params: {
  fbUser: GoogleAccountIdentity;
  cloudProfile: UserProfile | null;
  serverProfile: UserProfile | null;
  preferredRole?: UserRole;
  registrationPreset?: GoogleRegistrationPreset | null;
  defaultSchool: School;
  bootstrappedAdminEmail: string;
}): { profile: UserProfile; shouldPersistToCloud: boolean } {
  const {
    fbUser,
    cloudProfile,
    serverProfile,
    preferredRole,
    registrationPreset,
    defaultSchool,
    bootstrappedAdminEmail,
  } = params;
  const emailLower = (fbUser.email || '').trim().toLowerCase();
  const isBootAdmin =
    Boolean(emailLower) && emailLower === bootstrappedAdminEmail.trim().toLowerCase();

  const rawRequestedRole = registrationPreset?.role || preferredRole;
  const safePreferredRole: UserRole =
    rawRequestedRole === 'kepala_sekolah' ||
    rawRequestedRole === 'siswa' ||
    rawRequestedRole === 'guru'
      ? rawRequestedRole
      : 'guru';

  const usernameFallback =
    (fbUser.email?.split('@')[0] || 'guru').replace(/[^a-zA-Z0-9._-]/g, '').toLowerCase() ||
    `user_${fbUser.uid.slice(0, 6)}`;

  if (isBootAdmin) {
    const base = cloudProfile || serverProfile;
    const profile: UserProfile = {
      uid: fbUser.uid,
      username: base?.username || usernameFallback,
      displayName: base?.displayName || fbUser.displayName || usernameFallback,
      email: fbUser.email || base?.email || '',
      role: 'admin',
      schoolId: 'ALL',
      schoolName: '',
      nipOrNisn: base?.nipOrNisn || '-',
      subject: base?.subject || 'Administrator Sistem',
      status: 'active',
      avatarUrl: base?.avatarUrl || fbUser.photoURL || undefined,
      isDemo: false,
    };
    const shouldPersistToCloud =
      !cloudProfile || cloudProfile.role !== 'admin' || cloudProfile.schoolId !== 'ALL';
    return { profile, shouldPersistToCloud };
  }

  // Non-admin user: Firestore cloudProfile ALWAYS wins over transient server defaults
  if (cloudProfile) {
    const safeRole: UserRole =
      cloudProfile.role === 'kepala_sekolah' ||
      cloudProfile.role === 'siswa' ||
      cloudProfile.role === 'guru'
        ? cloudProfile.role
        : safePreferredRole;
    const presetSchoolId =
      registrationPreset?.schoolId && registrationPreset.schoolId !== 'ALL'
        ? registrationPreset.schoolId
        : '';
    const resolvedSchoolId =
      presetSchoolId ||
      (cloudProfile.schoolId && cloudProfile.schoolId !== 'ALL'
        ? cloudProfile.schoolId
        : serverProfile?.schoolId && serverProfile.schoolId !== 'ALL'
          ? serverProfile.schoolId
          : defaultSchool.id);
    const resolvedSchoolName =
      (presetSchoolId ? registrationPreset?.schoolName : '') ||
      cloudProfile.schoolName ||
      serverProfile?.schoolName ||
      defaultSchool.name;
    const profile: UserProfile = {
      ...cloudProfile,
      uid: fbUser.uid,
      email: fbUser.email || cloudProfile.email || '',
      displayName:
        registrationPreset?.displayName?.trim() ||
        cloudProfile.displayName ||
        fbUser.displayName ||
        usernameFallback,
      username: cloudProfile.username || usernameFallback,
      role: safeRole,
      schoolId: resolvedSchoolId,
      schoolName: resolvedSchoolName,
      nipOrNisn: registrationPreset?.nipOrNisn?.trim() || cloudProfile.nipOrNisn || '-',
      subject: registrationPreset?.subject?.trim() || cloudProfile.subject || 'Umum',
      teacherType: registrationPreset?.teacherType || cloudProfile.teacherType,
      status: cloudProfile.status === 'inactive' ? 'inactive' : 'active',
      avatarUrl: cloudProfile.avatarUrl || serverProfile?.avatarUrl || fbUser.photoURL || undefined,
      isDemo: false,
    };
    const shouldPersistToCloud =
      Boolean(registrationPreset) ||
      cloudProfile.role === 'admin' ||
      cloudProfile.schoolId === 'ALL' ||
      !cloudProfile.schoolId;
    return { profile, shouldPersistToCloud };
  }

  // No cloudProfile yet — initialize from registrationPreset / serverProfile / fresh identity, and persist to Firestore
  const source = serverProfile;
  const rawRole = registrationPreset?.role || source?.role;
  const safeRole: UserRole =
    rawRole === 'kepala_sekolah' || rawRole === 'siswa' || rawRole === 'guru'
      ? rawRole
      : safePreferredRole;
  const resolvedSchoolId =
    (registrationPreset?.schoolId && registrationPreset.schoolId !== 'ALL'
      ? registrationPreset.schoolId
      : '') ||
    (source?.schoolId && source.schoolId !== 'ALL' ? source.schoolId : defaultSchool.id);
  const resolvedSchoolName =
    registrationPreset?.schoolName || source?.schoolName || defaultSchool.name;
  const defaultSubject =
    safeRole === 'kepala_sekolah'
      ? 'Kepala Sekolah'
      : safeRole === 'siswa'
        ? 'Peserta Didik'
        : 'Guru Mata Pelajaran';

  const profile: UserProfile = {
    uid: fbUser.uid,
    username: source?.username || usernameFallback,
    displayName:
      registrationPreset?.displayName?.trim() ||
      source?.displayName ||
      fbUser.displayName ||
      usernameFallback,
    email: fbUser.email || source?.email || '',
    role: safeRole,
    schoolId: resolvedSchoolId,
    schoolName: resolvedSchoolName,
    nipOrNisn: registrationPreset?.nipOrNisn?.trim() || source?.nipOrNisn || '-',
    subject: registrationPreset?.subject?.trim() || source?.subject || defaultSubject,
    teacherType: registrationPreset?.teacherType || source?.teacherType,
    status: 'active',
    avatarUrl: source?.avatarUrl || fbUser.photoURL || undefined,
    isDemo: false,
  };

  return { profile, shouldPersistToCloud: true };
}

/**
 * Matches a school by NPSN, schoolCode, or canonical `sch-npsn-<npsn>` ID,
 * ignoring spaces/hyphens/case so users entering the same NPSN always land in the same school tenant.
 */
export function findSchoolByNpsnOrCode(schools: School[], rawInput: string): School | null {
  const clean = rawInput.trim().toUpperCase().replace(/[\s-]+/g, '');
  if (!clean) return null;
  const strippedPrefix = clean.replace(/^SCHNPSN/, '');
  return (
    schools.find((s) => {
      const npsnNorm = (s.npsn || '').trim().toUpperCase().replace(/[\s-]+/g, '');
      const codeNorm = (s.schoolCode || '').trim().toUpperCase().replace(/[\s-]+/g, '');
      const idNorm = (s.id || '').trim().toUpperCase().replace(/[\s-]+/g, '').replace(/^SCHNPSN/, '');
      return (
        (npsnNorm && (npsnNorm === clean || npsnNorm === strippedPrefix)) ||
        (codeNorm && (codeNorm === clean || codeNorm === strippedPrefix)) ||
        (idNorm && (idNorm === clean || idNorm === strippedPrefix))
      );
    }) || null
  );
}

/**
 * Merges cloud Firestore users with the current signed-in user for Admin cross-device sessions
 * without resurrecting deleted seed users.
 */
export function resolveAuthoritativeCloudUsers(
  cloudUsers: UserProfile[] | undefined,
  currentUser: UserProfile
): UserProfile[] {
  const map = new Map<string, UserProfile>();
  for (const u of cloudUsers || []) {
    if (u?.uid) map.set(u.uid, u);
  }
  map.set(currentUser.uid, {
    ...(map.get(currentUser.uid) || currentUser),
    ...currentUser,
  });
  return Array.from(map.values());
}
