import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  executeGeminiWithRetryAndFallback,
  formatFriendlyGeminiError,
} from './src/utils/geminiRetry';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '16mb' }));

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, '.kapuraero-data');
const DATA_FILE = path.join(DATA_DIR, 'store.json');
let SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ENV_ADMIN_PASSWORD = (process.env.ADMIN_PASSWORD || '').trim();

type UserRole = 'admin' | 'kepala_sekolah' | 'guru' | 'siswa';
type AccountStatus = 'active' | 'pending' | 'inactive';

type TeacherAssignmentType = 'guru_kelas' | 'guru_mapel' | 'guru_eskul';
type EducationLevel = 'SD' | 'SMP' | 'SMA' | 'SMK';

function normalizeServerNpsnKey(raw?: string): string {
  return (raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function buildCanonicalServerSchoolId(npsnOrCode: string): string {
  const clean = normalizeServerNpsnKey(npsnOrCode).slice(0, 24);
  return `sch-npsn-${(clean || 'custom').toLowerCase()}`;
}

function inferServerEducationLevel(name?: string): EducationLevel {
  const upper = (name || '').toUpperCase();
  if (/\bSMK\b/.test(upper) || upper.includes('KEJURUAN')) return 'SMK';
  if (/\bSMA\b|\bSMAN\b|\bMAN\b|\bMA\b/.test(upper)) return 'SMA';
  if (/\bSMP\b|\bSMPN\b|\bMTS\b/.test(upper)) return 'SMP';
  if (/\bSD\b|\bSDN\b|\bSDS\b|\bMI\b|\bMIN\b/.test(upper)) return 'SD';
  return 'SMP';
}

interface ServerUserRecord {
  uid: string;
  username: string;
  passwordSalt: string;
  passwordHash: string;
  displayName: string;
  email: string;
  role: UserRole;
  schoolId: string;
  schoolName: string;
  nipOrNisn: string;
  subject: string;
  teacherType?: TeacherAssignmentType;
  status: AccountStatus;
  avatarUrl?: string;
  createdAt: string;
}

function hashPassword(password: string, existingSalt?: string): { salt: string; hash: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  if (!salt || !expectedHash) return false;
  const computed = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeUser(u: ServerUserRecord) {
  return {
    uid: u.uid,
    username: u.username,
    displayName: u.displayName,
    email: u.email,
    role: u.role,
    schoolId: u.schoolId,
    schoolName: u.schoolName,
    nipOrNisn: u.nipOrNisn,
    subject: u.subject,
    teacherType: u.teacherType,
    status: u.status,
    avatarUrl: u.avatarUrl,
    createdAt: u.createdAt,
  };
}

function isSafeAvatarUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  if (val.length > 2_500_000) return false;
  return (
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val) ||
    /^\/src\/assets\/images\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/.test(val)
  );
}

function createSessionToken(user: ServerUserRecord): string {
  const payload = {
    uid: user.uid,
    username: user.username,
    role: user.role,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(
  token: string
): { uid: string; username: string; role: UserRole; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  if (!safeCompareStrings(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.uid !== 'string' || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface ServerSchoolRecord {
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
  status: 'active' | 'inactive';
  createdAt?: string;
}

const serverSchools: ServerSchoolRecord[] = [
  {
    id: 'sch-npsn-20219901',
    name: 'SMP Contoh Nusantara 1',
    npsn: '20219901',
    schoolCode: 'SMP-202601',
    educationLevel: 'SMP',
    regencyHeader: 'PEMERINTAH KABUPATEN NUSANTARA — DINAS PENDIDIKAN',
    address: 'Jl. Pendidikan Raya No. 14, Kec. Cendekia, Nusantara 40123',
    principalName: 'Drs. Hendra Wijaya, M.Pd.',
    principalNip: '19700412 199512 1 002',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    status: 'active',
  },
  {
    id: 'sch-npsn-20403182',
    name: 'SMA Harapan Bangsa Yogyakarta',
    npsn: '20403182',
    schoolCode: 'SMA-202602',
    educationLevel: 'SMA',
    regencyHeader: 'PEMERINTAH DAERAH ISTIMEWA YOGYAKARTA — DINAS DIKPORA',
    address: 'Jl. Malioboro Selatan No. 88, Yogyakarta 55122',
    principalName: 'Dra. Ratna Kusuma, M.Si.',
    principalNip: '19691108 199403 2 005',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    status: 'active',
  },
  {
    id: 'sch-npsn-20532194',
    name: 'SDN Mentari 04 Surabaya',
    npsn: '20532194',
    schoolCode: 'SDN-202603',
    educationLevel: 'SD',
    regencyHeader: 'PEMERINTAH KOTA SURABAYA — DINAS PENDIDIKAN',
    address: 'Jl. Dharmawangsa Timur No. 21, Surabaya 60286',
    principalName: 'Siti Aminah, S.Pd., M.Pd.',
    principalNip: '19730619 199802 2 001',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    status: 'active',
  },
];

function resolveOrProvisionServerSchool(
  schoolId?: string,
  schoolCodeOrNpsn?: string,
  customSchoolName?: string,
  educationLevel?: EducationLevel
): ServerSchoolRecord {
  const cleanCode = typeof schoolCodeOrNpsn === 'string' ? schoolCodeOrNpsn.trim().toUpperCase() : '';
  const cleanKey = normalizeServerNpsnKey(cleanCode);
  if (cleanCode && cleanKey) {
    const canonicalId = buildCanonicalServerSchoolId(cleanCode);
    const matched = serverSchools.find(
      (s) =>
        s.id === canonicalId ||
        normalizeServerNpsnKey(s.schoolCode) === cleanKey ||
        normalizeServerNpsnKey(s.npsn) === cleanKey
    );
    if (matched) return matched;

    const safeName =
      typeof customSchoolName === 'string' && customSchoolName.trim().length >= 3
        ? customSchoolName.trim().slice(0, 120)
        : `Sekolah NPSN ${cleanCode}`;
    const validLevels: EducationLevel[] = ['SD', 'SMP', 'SMA', 'SMK'];
    const safeLevel: EducationLevel =
      educationLevel && validLevels.includes(educationLevel)
        ? educationLevel
        : inferServerEducationLevel(safeName);
    const created: ServerSchoolRecord = {
      id: canonicalId,
      name: safeName,
      npsn: cleanCode,
      schoolCode: cleanCode,
      educationLevel: safeLevel,
      regencyHeader: 'PEMERINTAH KABUPATEN / KOTA — DINAS PENDIDIKAN',
      address: 'Alamat sekolah dapat dilengkapi melalui menu Kop Surat',
      principalName: 'Kepala Sekolah',
      principalNip: '-',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      status: 'active',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    serverSchools.unshift(created);
    return created;
  }

  if (typeof schoolId === 'string' && schoolId.trim()) {
    const byId = serverSchools.find((s) => s.id === schoolId.trim());
    if (byId) return byId;
  }
  return serverSchools[0];
}

// Initial seeded school directory users (passwords initialized via env or first-run admin claim)
const serverUsers: ServerUserRecord[] = [
  {
    uid: 'demo-admin-01',
    username: 'admin',
    passwordSalt: '',
    passwordHash: '',
    displayName: 'Budi Santoso, M.Kom.',
    email: 'admin@kapuraero.sch.id',
    role: 'admin',
    schoolId: 'ALL',
    schoolName: '',
    nipOrNisn: 'ADM-0001',
    subject: 'Administrator Sistem',
    status: 'active',
    avatarUrl: '/src/assets/images/portrait_admin_budi_1797396217059.jpg',
    createdAt: '2026-10-01',
  },
  {
    uid: 'demo-kepsek-01',
    username: 'kepsek_hendra',
    passwordSalt: '',
    passwordHash: '',
    displayName: 'Drs. Hendra Wijaya, M.Pd.',
    email: 'kepsek@smpnusantara1.sch.id',
    role: 'kepala_sekolah',
    schoolId: 'sch-npsn-20219901',
    schoolName: 'SMP Contoh Nusantara 1',
    nipOrNisn: '19700412 199512 1 002',
    subject: 'Supervisi Akademik',
    status: 'active',
    avatarUrl: '/src/assets/images/portrait_kepsek_hendra_1797396218217.jpg',
    createdAt: '2026-10-02',
  },
  {
    uid: 'demo-guru-01',
    username: 'guru_rina',
    passwordSalt: '',
    passwordHash: '',
    displayName: 'Rina Kartika, S.Pd.',
    email: 'rina.matematika@smpnusantara1.sch.id',
    role: 'guru',
    schoolId: 'sch-npsn-20219901',
    schoolName: 'SMP Contoh Nusantara 1',
    nipOrNisn: '19880521 201402 2 003',
    subject: 'Matematika',
    teacherType: 'guru_mapel',
    status: 'active',
    avatarUrl: '/src/assets/images/portrait_guru_rina_1797396221629.jpg',
    createdAt: '2026-10-03',
  },
  {
    uid: 'demo-guru-eskul-01',
    username: 'guru_eskul',
    passwordSalt: '',
    passwordHash: '',
    displayName: 'Dimas Saputra, S.Pd.',
    email: 'dimas.eskul@smpnusantara1.sch.id',
    role: 'guru',
    schoolId: 'sch-npsn-20219901',
    schoolName: 'SMP Contoh Nusantara 1',
    nipOrNisn: '19910418 201903 1 006',
    subject: 'Pembina Ekstrakurikuler (Pramuka, Futsal & Basket)',
    teacherType: 'guru_eskul',
    status: 'active',
    avatarUrl: '/src/assets/images/portrait_admin_budi_1797396217059.jpg',
    createdAt: '2026-10-03',
  },
  {
    uid: 'demo-guru-02',
    username: 'guru_fauzan',
    passwordSalt: '',
    passwordHash: '',
    displayName: 'Ahmad Fauzan, S.Pd.',
    email: 'fauzan.ipa@smaharapan.sch.id',
    role: 'guru',
    schoolId: 'sch-npsn-20403182',
    schoolName: 'SMA Harapan Bangsa Yogyakarta',
    nipOrNisn: '19900214 201603 1 007',
    subject: 'IPA / Biologi',
    teacherType: 'guru_mapel',
    status: 'active',
    avatarUrl: '/src/assets/images/portrait_admin_budi_1797396217059.jpg',
    createdAt: '2026-10-04',
  },
  {
    uid: 'demo-guru-03',
    username: 'guru_siti',
    passwordSalt: '',
    passwordHash: '',
    displayName: 'Siti Rahmawati, S.Pd.',
    email: 'siti.bindo@sdnmentari04.sch.id',
    role: 'guru',
    schoolId: 'sch-npsn-20532194',
    schoolName: 'SDN Mentari 04 Surabaya',
    nipOrNisn: '19920811 201801 2 004',
    subject: 'Guru Kelas IV SD (Multi-Mapel)',
    teacherType: 'guru_kelas',
    status: 'pending',
    avatarUrl: '/src/assets/images/portrait_guru_rina_1797396221629.jpg',
    createdAt: '2026-10-14',
  },
  {
    uid: 'demo-siswa-01',
    username: 'siswa_andi',
    passwordSalt: '',
    passwordHash: '',
    displayName: 'Andi Pratama',
    email: 'andi.pratama@siswa.smpnusantara1.sch.id',
    role: 'siswa',
    schoolId: 'sch-npsn-20219901',
    schoolName: 'SMP Contoh Nusantara 1',
    nipOrNisn: '0118923401',
    subject: 'Kelas VII A',
    status: 'active',
    avatarUrl: '/src/assets/images/portrait_siswa_andi_1797396219495.jpg',
    createdAt: '2026-10-05',
  },
];

let adminClaimed = false;

interface ServerWorkspaceStore {
  classrooms: Array<Record<string, unknown>>;
  documents: Array<Record<string, unknown>>;
  journals: Array<Record<string, unknown>>;
  exams: Array<Record<string, unknown>>;
  attempts: Array<Record<string, unknown>>;
  supervisionNotes: Array<Record<string, unknown>>;
  extracurriculars: Array<Record<string, unknown>>;
}

const serverWorkspace: ServerWorkspaceStore = {
  classrooms: [],
  documents: [],
  journals: [],
  exams: [],
  attempts: [],
  supervisionNotes: [],
  extracurriculars: [],
};

interface PersistedServerStore {
  version: number;
  adminClaimed: boolean;
  sessionSecret?: string;
  schools: ServerSchoolRecord[];
  users: ServerUserRecord[];
  workspace: ServerWorkspaceStore;
  savedAt: string;
}

function loadServerStoreFromDisk(): void {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    if (!raw.trim()) return;
    const parsed = JSON.parse(raw) as Partial<PersistedServerStore>;
    if (typeof parsed.adminClaimed === 'boolean') {
      adminClaimed = parsed.adminClaimed;
    }
    if (!process.env.SESSION_SECRET && typeof parsed.sessionSecret === 'string' && parsed.sessionSecret.length >= 32) {
      SESSION_SECRET = parsed.sessionSecret;
    }
    if (Array.isArray(parsed.schools) && parsed.schools.length > 0) {
      serverSchools.splice(0, serverSchools.length, ...parsed.schools);
    }
    if (Array.isArray(parsed.users) && parsed.users.length > 0) {
      serverUsers.splice(0, serverUsers.length, ...parsed.users);
    }
    if (parsed.workspace && typeof parsed.workspace === 'object') {
      const ws = parsed.workspace;
      if (Array.isArray(ws.classrooms)) serverWorkspace.classrooms = ws.classrooms;
      if (Array.isArray(ws.documents)) serverWorkspace.documents = ws.documents;
      if (Array.isArray(ws.journals)) serverWorkspace.journals = ws.journals;
      if (Array.isArray(ws.exams)) serverWorkspace.exams = ws.exams;
      if (Array.isArray(ws.attempts)) serverWorkspace.attempts = ws.attempts;
      if (Array.isArray(ws.supervisionNotes)) serverWorkspace.supervisionNotes = ws.supervisionNotes;
      if (Array.isArray(ws.extracurriculars)) serverWorkspace.extracurriculars = ws.extracurriculars;
    }
  } catch (err) {
    console.warn('Could not load persisted server store (using initial defaults):', err);
  }
}

function persistServerStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const payload: PersistedServerStore = {
      version: 1,
      adminClaimed,
      sessionSecret: process.env.SESSION_SECRET ? undefined : SESSION_SECRET,
      schools: serverSchools,
      users: serverUsers,
      workspace: serverWorkspace,
      savedAt: new Date().toISOString(),
    };
    const tmpFile = `${DATA_FILE}.tmp.${process.pid}`;
    fs.writeFileSync(tmpFile, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
  } catch (err) {
    console.warn('Server disk persistence skipped (read-only or restricted fs):', err);
  }
}

loadServerStoreFromDisk();

// If ADMIN_PASSWORD env is configured, initialize primary admin & seeded accounts without hashes
if (ENV_ADMIN_PASSWORD.length > 0) {
  let updatedAny = false;
  for (const u of serverUsers) {
    if (!u.passwordHash) {
      const { salt, hash } = hashPassword(ENV_ADMIN_PASSWORD);
      u.passwordSalt = salt;
      u.passwordHash = hash;
      updatedAny = true;
    }
  }
  adminClaimed = true;
  if (updatedAny) persistServerStore();
}

function getAuthenticatedUser(req: express.Request): ServerUserRecord | null {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const claims = verifySessionToken(token);
  if (!claims) return null;
  const user = serverUsers.find((u) => u.uid === claims.uid);
  if (!user || user.status !== 'active') return null;
  return user;
}

function requireAdmin(req: express.Request, res: express.Response): ServerUserRecord | null {
  const caller = getAuthenticatedUser(req);
  if (!caller) {
    res.status(401).json({ error: 'Sesi login tidak valid atau telah berakhir.' });
    return null;
  }
  if (caller.role !== 'admin') {
    res.status(403).json({ error: 'Akses ditolak. Hanya Admin yang dapat melakukan tindakan ini.' });
    return null;
  }
  return caller;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi pada lingkungan server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function sanitizeSvg(raw: string): string {
  const match = raw.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return '';
  let svg = match[0];
  svg = svg.replace(/<script[\s\S]*?<\/script>/gi, '');
  svg = svg.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  svg = svg.replace(/javascript:/gi, '');
  return svg;
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'KapurAero AI Server' });
});

/* ---------------- AUTH & APPROVAL ROUTES (SCRYPT + BEARER TOKEN) ---------------- */

app.get('/api/auth/status', (_req, res) => {
  res.json({
    needsAdminSetup: !adminClaimed && !ENV_ADMIN_PASSWORD,
    envAdminConfigured: Boolean(ENV_ADMIN_PASSWORD),
    pendingCount: serverUsers.filter((u) => u.status === 'pending').length,
    schools: serverSchools,
  });
});

app.post('/api/auth/firebase-session', async (req, res) => {
  const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
  if (!idToken) {
    res.status(400).json({ error: 'Token Firebase diperlukan.' });
    return;
  }
  try {
    const fs = await import('fs');
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) {
      res.status(500).json({ error: 'Konfigurasi Firebase tidak ditemukan di server.' });
      return;
    }
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
    if (!cfg.apiKey) {
      res.status(500).json({ error: 'Konfigurasi apiKey Firebase belum tersedia.' });
      return;
    }
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(cfg.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupRes.ok) {
      res.status(401).json({ error: 'Verifikasi token Google gagal.' });
      return;
    }
    const data = (await lookupRes.json()) as {
      users?: Array<{ localId?: string; email?: string; displayName?: string; emailVerified?: boolean }>;
    };
    const fb = data.users?.[0];
    if (!fb?.localId || !fb.email) {
      res.status(401).json({ error: 'Akun Google tidak valid.' });
      return;
    }
    const emailLower = fb.email.toLowerCase();
    const isBootAdmin = emailLower === 'mimpioriza@gmail.com';
    const rawHint =
      req.body?.profileHint && typeof req.body.profileHint === 'object' ? req.body.profileHint : {};
    const allowedNonAdminRoles: UserRole[] = ['kepala_sekolah', 'guru', 'siswa'];
    const hintRole: UserRole = allowedNonAdminRoles.includes(rawHint.role) ? rawHint.role : 'guru';
    const allowedTeacherTypes: TeacherAssignmentType[] = ['guru_kelas', 'guru_mapel', 'guru_eskul'];
    const hintTeacherType: TeacherAssignmentType | undefined =
      hintRole === 'guru' && allowedTeacherTypes.includes(rawHint.teacherType)
        ? rawHint.teacherType
        : undefined;
    const hintSchoolId =
      typeof rawHint.schoolId === 'string' && rawHint.schoolId.trim() && rawHint.schoolId !== 'ALL'
        ? rawHint.schoolId.trim().slice(0, 80)
        : serverSchools[0].id;
    const hintSchoolName =
      typeof rawHint.schoolName === 'string' && rawHint.schoolName.trim()
        ? rawHint.schoolName.trim().slice(0, 140)
        : serverSchools.find((s) => s.id === hintSchoolId)?.name || serverSchools[0].name;

    let user = serverUsers.find((u) => u.uid === fb.localId || u.email.toLowerCase() === emailLower);
    if (!user) {
      const usernameBase =
        emailLower.split('@')[0].replace(/[^a-z0-9._-]/g, '').slice(0, 24) || `user_${fb.localId.slice(0, 6)}`;
      const uniqueUsername = serverUsers.some((u) => u.username === usernameBase)
        ? `${usernameBase}_${fb.localId.slice(0, 4).toLowerCase()}`
        : usernameBase;
      user = {
        uid: fb.localId,
        username: uniqueUsername,
        passwordSalt: '',
        passwordHash: '',
        displayName:
          typeof rawHint.displayName === 'string' && rawHint.displayName.trim()
            ? rawHint.displayName.trim().slice(0, 120)
            : fb.displayName || uniqueUsername,
        email: emailLower,
        role: isBootAdmin ? 'admin' : hintRole,
        schoolId: isBootAdmin ? 'ALL' : hintSchoolId,
        schoolName: isBootAdmin ? '' : hintSchoolName,
        nipOrNisn:
          typeof rawHint.nipOrNisn === 'string' && rawHint.nipOrNisn.trim()
            ? rawHint.nipOrNisn.trim().slice(0, 40)
            : '-',
        subject:
          typeof rawHint.subject === 'string' && rawHint.subject.trim()
            ? rawHint.subject.trim().slice(0, 80)
            : isBootAdmin
              ? 'Administrator Sistem'
              : hintRole === 'kepala_sekolah'
                ? 'Kepala Sekolah'
                : hintRole === 'siswa'
                  ? 'Siswa'
                  : 'Guru Mata Pelajaran',
        teacherType: isBootAdmin ? undefined : hintTeacherType,
        status: 'active',
        createdAt: new Date().toISOString().slice(0, 10),
      };
      serverUsers.unshift(user);
      persistServerStore();
    } else if (isBootAdmin) {
      user.role = 'admin';
      user.status = 'active';
      user.schoolId = 'ALL';
      user.schoolName = '';
      persistServerStore();
    } else if (typeof rawHint.schoolId === 'string' && rawHint.schoolId.trim() && rawHint.schoolId !== 'ALL') {
      // Keep server mirror aligned with authoritative Firestore schoolId/schoolName
      if (user.schoolId !== rawHint.schoolId.trim()) {
        user.schoolId = rawHint.schoolId.trim().slice(0, 80);
        if (typeof rawHint.schoolName === 'string' && rawHint.schoolName.trim()) {
          user.schoolName = rawHint.schoolName.trim().slice(0, 140);
        }
        persistServerStore();
      }
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'Akun Anda belum aktif atau menunggu persetujuan Admin.' });
      return;
    }
    const token = createSessionToken(user);
    res.json({
      token,
      user: sanitizeUser(user),
      users:
        user.role === 'admin'
          ? serverUsers.map(sanitizeUser)
          : serverUsers
              .filter((u) => u.schoolId === user!.schoolId || u.uid === user!.uid)
              .map(sanitizeUser),
      schools: serverSchools,
    });
  } catch (err) {
    console.error('Firebase session exchange failed:', err);
    res.status(500).json({ error: 'Gagal memverifikasi sesi Google di server.' });
  }
});

app.post('/api/auth/claim-admin', (req, res) => {
  if (ENV_ADMIN_PASSWORD || adminClaimed) {
    res.status(409).json({ error: 'Kata sandi Admin sudah ditetapkan sebelumnya.' });
    return;
  }
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 6 || password.length > 100) {
    res.status(400).json({ error: 'Kata sandi Admin minimal 6 karakter.' });
    return;
  }

  for (const u of serverUsers) {
    if (!u.passwordHash) {
      const { salt, hash } = hashPassword(password);
      u.passwordSalt = salt;
      u.passwordHash = hash;
    }
  }
  adminClaimed = true;
  persistServerStore();

  const adminUser = serverUsers.find((u) => u.username === 'admin')!;
  const token = createSessionToken(adminUser);
  res.json({
    token,
    user: sanitizeUser(adminUser),
    users: serverUsers.map(sanitizeUser),
    schools: serverSchools,
  });
});

app.post('/api/auth/login', (req, res) => {
  const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const expectedRole = typeof req.body?.role === 'string' ? req.body.role : '';

  if (!rawUsername || !password) {
    res.status(400).json({ error: 'Username dan kata sandi wajib diisi.' });
    return;
  }

  if (!adminClaimed && !ENV_ADMIN_PASSWORD) {
    res.status(409).json({
      error: 'Pengaturan awal kata sandi Admin belum dilakukan. Silakan tetapkan kata sandi Admin terlebih dahulu.',
    });
    return;
  }

  const user = serverUsers.find(
    (u) => u.username.toLowerCase() === rawUsername || u.email.toLowerCase() === rawUsername
  );
  if (!user) {
    res.status(401).json({ error: 'Username atau kata sandi tidak sesuai.' });
    return;
  }

  let passwordMatches = false;
  if (user.username === 'admin' && ENV_ADMIN_PASSWORD) {
    passwordMatches = safeCompareStrings(password, ENV_ADMIN_PASSWORD);
  } else {
    passwordMatches = verifyPassword(password, user.passwordSalt, user.passwordHash);
  }

  if (!passwordMatches) {
    res.status(401).json({ error: 'Username atau kata sandi tidak sesuai.' });
    return;
  }

  if (expectedRole && ['admin', 'kepala_sekolah', 'guru', 'siswa'].includes(expectedRole) && user.role !== expectedRole) {
    const roleNames: Record<UserRole, string> = {
      admin: 'Admin',
      kepala_sekolah: 'Kepala Sekolah',
      guru: 'Guru',
      siswa: 'Siswa',
    };
    res.status(403).json({
      error: `Akun ini terdaftar dengan peran ${roleNames[user.role]}, bukan ${roleNames[expectedRole as UserRole]}. Pilih peran ${roleNames[user.role]} lalu masuk kembali.`,
      actualRole: user.role,
    });
    return;
  }

  if (user.status === 'pending') {
    res.status(403).json({
      error:
        'Pendaftaran Anda berhasil tercatat, namun akun masih menunggu persetujuan (Approve) dari Admin.',
    });
    return;
  }

  if (user.status === 'inactive') {
    res.status(403).json({
      error: 'Akun Anda sedang dinonaktifkan oleh Admin. Silakan hubungi pengelola sekolah.',
    });
    return;
  }

  const token = createSessionToken(user);
  res.json({
    token,
    user: sanitizeUser(user),
    users:
      user.role === 'admin'
        ? serverUsers.map(sanitizeUser)
        : serverUsers
            .filter((u) => u.schoolId === user.schoolId || u.uid === user.uid)
            .map(sanitizeUser),
    schools: serverSchools,
  });
});

app.patch('/api/auth/profile', (req, res) => {
  const caller = getAuthenticatedUser(req);
  if (!caller) {
    res.status(401).json({ error: 'Sesi login tidak valid.' });
    return;
  }
  const { avatarUrl } = req.body ?? {};
  if (!isSafeAvatarUrl(avatarUrl)) {
    res.status(400).json({ error: 'Format foto profil tidak valid (gunakan PNG/JPG/WebP maksimal 2 MB).' });
    return;
  }
  caller.avatarUrl = avatarUrl;
  persistServerStore();
  res.json({ user: sanitizeUser(caller) });
});

app.post('/api/auth/register', (req, res) => {
  const {
    username: rawUsername,
    password,
    displayName,
    email,
    role,
    schoolId,
    schoolName,
    schoolCodeOrNpsn,
    educationLevel,
    nipOrNisn,
    subject,
    teacherType,
  } = req.body ?? {};

  const username = typeof rawUsername === 'string' ? rawUsername.trim().toLowerCase() : '';
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    res.status(400).json({
      error: 'Username harus 3–32 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).',
    });
    return;
  }
  if (typeof password !== 'string' || password.length < 6 || password.length > 100) {
    res.status(400).json({ error: 'Kata sandi minimal 6 karakter.' });
    return;
  }
  if (typeof displayName !== 'string' || displayName.trim().length < 3) {
    res.status(400).json({ error: 'Nama lengkap minimal 3 karakter.' });
    return;
  }
  const allowedSelfRoles: UserRole[] = ['guru', 'kepala_sekolah', 'siswa'];
  const safeRole: UserRole = allowedSelfRoles.includes(role) ? role : 'guru';
  const allowedTeacherTypes: TeacherAssignmentType[] = ['guru_kelas', 'guru_mapel', 'guru_eskul'];
  const safeTeacherType: TeacherAssignmentType | undefined =
    safeRole === 'guru' && allowedTeacherTypes.includes(teacherType) ? teacherType : undefined;

  if (serverUsers.some((u) => u.username.toLowerCase() === username)) {
    res.status(409).json({ error: `Username "${username}" sudah digunakan. Silakan pilih username lain.` });
    return;
  }

  const resolvedSchool = resolveOrProvisionServerSchool(
    schoolId,
    schoolCodeOrNpsn,
    schoolName,
    educationLevel
  );

  const { salt, hash } = hashPassword(password);
  const newUser: ServerUserRecord = {
    uid: `usr-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    username,
    passwordSalt: salt,
    passwordHash: hash,
    displayName: displayName.trim(),
    email: typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : `${username}@sekolah.sch.id`,
    role: safeRole,
    schoolId: resolvedSchool.id,
    schoolName: resolvedSchool.name,
    nipOrNisn: typeof nipOrNisn === 'string' && nipOrNisn.trim() ? nipOrNisn.trim() : '-',
    subject: typeof subject === 'string' && subject.trim() ? subject.trim() : 'Guru Mata Pelajaran',
    teacherType: safeTeacherType,
    status: 'pending',
    createdAt: new Date().toISOString().slice(0, 10),
  };

  serverUsers.unshift(newUser);
  persistServerStore();
  res.status(201).json({
    message: `Pendaftaran berhasil untuk ${resolvedSchool.name} (${resolvedSchool.educationLevel || 'SMP'} · NPSN ${resolvedSchool.npsn})! Akun Anda menunggu persetujuan Admin sebelum dapat masuk.`,
    user: sanitizeUser(newUser),
    school: resolvedSchool,
    schools: serverSchools,
  });
});

app.post('/api/schools/upsert', (req, res) => {
  const caller = getAuthenticatedUser(req);
  if (!caller) {
    res.status(401).json({ error: 'Sesi login tidak valid.' });
    return;
  }
  if (caller.role !== 'admin' && caller.role !== 'kepala_sekolah') {
    res.status(403).json({ error: 'Hanya Admin atau Kepala Sekolah yang dapat mengubah identitas NPSN & Jenjang sekolah.' });
    return;
  }

  const body = req.body ?? {};
  const targetSchoolId =
    caller.role === 'kepala_sekolah'
      ? caller.schoolId
      : typeof body.targetSchoolId === 'string'
        ? body.targetSchoolId.trim()
        : '';

  const rawNpsn = typeof body.npsn === 'string' ? body.npsn.trim() : '';
  const npsnKey = normalizeServerNpsnKey(rawNpsn);
  const existingIdx = serverSchools.findIndex(
    (s) =>
      (targetSchoolId && s.id === targetSchoolId) ||
      (npsnKey.length > 0 && normalizeServerNpsnKey(s.npsn) === npsnKey)
  );
  const existing = existingIdx >= 0 ? serverSchools[existingIdx] : undefined;

  const nextNpsn = rawNpsn || existing?.npsn || '';
  if (!normalizeServerNpsnKey(nextNpsn)) {
    res.status(400).json({ error: 'NPSN sekolah wajib diisi sebagai ID Key urat data sekolah.' });
    return;
  }

  const nextId = buildCanonicalServerSchoolId(nextNpsn);
  const nextName =
    typeof body.name === 'string' && body.name.trim()
      ? body.name.trim().slice(0, 120)
      : existing?.name || `Sekolah NPSN ${nextNpsn}`;
  const validLevels: EducationLevel[] = ['SD', 'SMP', 'SMA', 'SMK'];
  const nextLevel: EducationLevel =
    typeof body.educationLevel === 'string' && validLevels.includes(body.educationLevel as EducationLevel)
      ? (body.educationLevel as EducationLevel)
      : existing?.educationLevel || inferServerEducationLevel(nextName);

  const updated: ServerSchoolRecord = {
    id: nextId,
    name: nextName,
    npsn: nextNpsn,
    schoolCode:
      typeof body.schoolCode === 'string' && body.schoolCode.trim()
        ? body.schoolCode.trim()
        : existing?.schoolCode || nextNpsn,
    educationLevel: nextLevel,
    regencyHeader:
      typeof body.regencyHeader === 'string' && body.regencyHeader.trim()
        ? body.regencyHeader.trim()
        : existing?.regencyHeader || 'PEMERINTAH KABUPATEN / KOTA — DINAS PENDIDIKAN',
    address:
      typeof body.address === 'string' && body.address.trim()
        ? body.address.trim()
        : existing?.address || 'Alamat sekolah dapat dilengkapi melalui menu Kop Surat',
    principalName:
      typeof body.principalName === 'string' && body.principalName.trim()
        ? body.principalName.trim()
        : existing?.principalName || 'Kepala Sekolah',
    principalNip:
      typeof body.principalNip === 'string' && body.principalNip.trim()
        ? body.principalNip.trim()
        : existing?.principalNip || '-',
    logoUrl:
      typeof body.logoUrl === 'string' && isSafeAvatarUrl(body.logoUrl)
        ? body.logoUrl
        : existing?.logoUrl,
    academicYear:
      typeof body.academicYear === 'string' && body.academicYear.trim()
        ? body.academicYear.trim()
        : existing?.academicYear || '2026/2027',
    semester: body.semester === 'Genap' ? 'Genap' : existing?.semester || 'Ganjil',
    status: body.status === 'inactive' ? 'inactive' : existing?.status || 'active',
    createdAt: existing?.createdAt || new Date().toISOString().slice(0, 10),
  };

  const matchIds = new Set<string>([nextId]);
  if (targetSchoolId) matchIds.add(targetSchoolId);
  if (existing?.id) matchIds.add(existing.id);

  // Deduplicate & update serverSchools
  for (let i = serverSchools.length - 1; i >= 0; i--) {
    if (matchIds.has(serverSchools[i].id)) {
      serverSchools.splice(i, 1);
    }
  }
  serverSchools.unshift(updated);

  // Cascade schoolId & schoolName across serverUsers & serverWorkspace so every record stays on the same NPSN key
  for (const u of serverUsers) {
    if (u.schoolId !== 'ALL' && matchIds.has(u.schoolId)) {
      u.schoolId = nextId;
      u.schoolName = nextName;
    }
  }
  const rekeyList = (list: Array<Record<string, unknown>>) => {
    for (const item of list) {
      if (typeof item.schoolId === 'string' && matchIds.has(item.schoolId)) {
        item.schoolId = nextId;
        if ('schoolName' in item) item.schoolName = nextName;
      }
    }
  };
  rekeyList(serverWorkspace.classrooms);
  rekeyList(serverWorkspace.documents);
  rekeyList(serverWorkspace.journals);
  rekeyList(serverWorkspace.exams);
  rekeyList(serverWorkspace.attempts);
  rekeyList(serverWorkspace.supervisionNotes);
  rekeyList(serverWorkspace.extracurriculars);

  persistServerStore();

  res.json({
    school: updated,
    schools: serverSchools,
    users: caller.role === 'admin' ? serverUsers.map(sanitizeUser) : undefined,
  });
});

app.post('/api/schools/delete', (req, res) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((v: unknown) => typeof v === 'string') : [];
  if (ids.length === 0) {
    res.status(400).json({ error: 'Pilih minimal satu sekolah untuk dihapus.' });
    return;
  }
  const idSet = new Set<string>(ids);
  const remaining = serverSchools.filter((s) => !idSet.has(s.id));
  if (remaining.length > 0) {
    serverSchools.splice(0, serverSchools.length, ...remaining);
    persistServerStore();
  }
  res.json({ ok: true, schools: serverSchools });
});

app.get('/api/auth/me', (req, res) => {
  const caller = getAuthenticatedUser(req);
  if (!caller) {
    res.status(401).json({ error: 'Belum masuk.' });
    return;
  }
  res.json({ user: sanitizeUser(caller) });
});

/* ---------------- ADMIN USER MANAGEMENT ROUTES ---------------- */

app.get('/api/admin/users', (req, res) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  res.json({ users: serverUsers.map(sanitizeUser) });
});

app.post('/api/admin/users', (req, res) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const {
    username: rawUsername,
    password,
    displayName,
    email,
    role,
    schoolId,
    schoolName,
    nipOrNisn,
    subject,
    teacherType,
    status,
  } = req.body ?? {};

  const username = typeof rawUsername === 'string' ? rawUsername.trim().toLowerCase() : '';
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    res.status(400).json({ error: 'Username harus 3–32 karakter (huruf kecil, angka, titik, _ atau -).' });
    return;
  }
  if (typeof password !== 'string' || password.length < 6) {
    res.status(400).json({ error: 'Kata sandi awal minimal 6 karakter.' });
    return;
  }
  if (serverUsers.some((u) => u.username.toLowerCase() === username)) {
    res.status(409).json({ error: `Username "${username}" sudah terdaftar.` });
    return;
  }

  const validRoles: UserRole[] = ['admin', 'kepala_sekolah', 'guru', 'siswa'];
  const safeRole: UserRole = validRoles.includes(role) ? role : 'guru';
  const validStatuses: AccountStatus[] = ['active', 'pending', 'inactive'];
  const safeStatus: AccountStatus = validStatuses.includes(status) ? status : 'active';
  const allowedTeacherTypes: TeacherAssignmentType[] = ['guru_kelas', 'guru_mapel', 'guru_eskul'];
  const safeTeacherType: TeacherAssignmentType | undefined =
    safeRole === 'guru' && allowedTeacherTypes.includes(teacherType) ? teacherType : undefined;

  const { salt, hash } = hashPassword(password);
  const created: ServerUserRecord = {
    uid: `usr-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    username,
    passwordSalt: salt,
    passwordHash: hash,
    displayName: typeof displayName === 'string' && displayName.trim() ? displayName.trim() : username,
    email: typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : `${username}@sekolah.sch.id`,
    role: safeRole,
    schoolId: safeRole === 'admin' ? 'ALL' : typeof schoolId === 'string' && schoolId ? schoolId : 'sch-npsn-20219901',
    schoolName: safeRole === 'admin' ? '' : typeof schoolName === 'string' && schoolName ? schoolName : 'SMP Contoh Nusantara 1',
    nipOrNisn: typeof nipOrNisn === 'string' && nipOrNisn.trim() ? nipOrNisn.trim() : '-',
    subject: typeof subject === 'string' && subject.trim() ? subject.trim() : 'Umum',
    teacherType: safeTeacherType,
    status: safeStatus,
    createdAt: new Date().toISOString().slice(0, 10),
  };

  serverUsers.unshift(created);
  persistServerStore();
  res.status(201).json({ user: sanitizeUser(created), users: serverUsers.map(sanitizeUser) });
});

app.patch('/api/admin/users/:uid', (req, res) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const target = serverUsers.find((u) => u.uid === req.params.uid);
  if (!target) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }

  const { role, teacherType, schoolId, schoolName, status, newPassword, displayName, email, nipOrNisn, subject } = req.body ?? {};
  const validRoles: UserRole[] = ['admin', 'kepala_sekolah', 'guru', 'siswa'];
  const validStatuses: AccountStatus[] = ['active', 'pending', 'inactive'];
  const validTeacherTypes: TeacherAssignmentType[] = ['guru_kelas', 'guru_mapel', 'guru_eskul'];

  if (typeof role === 'string' && validRoles.includes(role as UserRole)) {
    if (target.uid === admin.uid && role !== 'admin') {
      res.status(400).json({ error: 'Admin tidak dapat menurunkan perannya sendiri.' });
      return;
    }
    target.role = role as UserRole;
    if (target.role === 'admin') {
      target.schoolId = 'ALL';
      target.schoolName = '';
      target.teacherType = undefined;
    } else if (target.role !== 'guru') {
      target.teacherType = undefined;
    }
  }
  if (target.role === 'guru' && typeof teacherType === 'string' && validTeacherTypes.includes(teacherType as TeacherAssignmentType)) {
    target.teacherType = teacherType as TeacherAssignmentType;
  }
  if (typeof status === 'string' && validStatuses.includes(status as AccountStatus)) {
    if (target.uid === admin.uid && status !== 'active') {
      res.status(400).json({ error: 'Admin tidak dapat menonaktifkan akunnya sendiri.' });
      return;
    }
    target.status = status as AccountStatus;
  }
  if (target.role !== 'admin') {
    if (typeof schoolId === 'string' && schoolId.trim()) {
      target.schoolId = schoolId.trim();
    }
    if (typeof schoolName === 'string' && schoolName.trim()) {
      target.schoolName = schoolName.trim();
    }
  }
  if (typeof displayName === 'string' && displayName.trim().length >= 3) {
    target.displayName = displayName.trim();
  }
  if (typeof email === 'string' && email.trim().includes('@')) {
    target.email = email.trim().toLowerCase();
  }
  if (typeof nipOrNisn === 'string' && nipOrNisn.trim()) {
    target.nipOrNisn = nipOrNisn.trim();
  }
  if (typeof subject === 'string' && subject.trim()) {
    target.subject = subject.trim();
  }
  if (typeof newPassword === 'string' && newPassword.trim().length >= 6) {
    const { salt, hash } = hashPassword(newPassword.trim());
    target.passwordSalt = salt;
    target.passwordHash = hash;
  }

  persistServerStore();
  res.json({ user: sanitizeUser(target), users: serverUsers.map(sanitizeUser) });
});

app.delete('/api/admin/users/:uid', (req, res) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const idx = serverUsers.findIndex((u) => u.uid === req.params.uid);
  if (idx === -1) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  if (serverUsers[idx].uid === admin.uid || serverUsers[idx].username === 'admin') {
    res.status(400).json({ error: 'Akun Admin utama tidak dapat dihapus.' });
    return;
  }

  serverUsers.splice(idx, 1);
  persistServerStore();
  res.json({ ok: true, users: serverUsers.map(sanitizeUser) });
});

app.post('/api/admin/users/bulk-delete', (req, res) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const uids = Array.isArray(req.body?.uids) ? req.body.uids.filter((v: unknown) => typeof v === 'string') : [];
  if (uids.length === 0) {
    res.status(400).json({ error: 'Pilih minimal satu pengguna untuk dihapus.' });
    return;
  }
  const uidSet = new Set<string>(uids);
  let deletedCount = 0;
  for (let i = serverUsers.length - 1; i >= 0; i--) {
    const u = serverUsers[i];
    if (uidSet.has(u.uid) && u.uid !== admin.uid && u.username !== 'admin') {
      serverUsers.splice(i, 1);
      deletedCount++;
    }
  }
  persistServerStore();
  res.json({ ok: true, deletedCount, users: serverUsers.map(sanitizeUser) });
});

/* ---------------- WORKSPACE PERSISTENCE SYNC ROUTES ---------------- */

function mergeRecordsById(
  existingList: Array<Record<string, unknown>>,
  incomingList: Array<Record<string, unknown>>,
  allowedPredicate: (item: Record<string, unknown>) => boolean,
  deletedIds?: string[]
): Array<Record<string, unknown>> {
  const map = new Map<string, Record<string, unknown>>();
  for (const item of existingList) {
    if (typeof item.id === 'string' && item.id) {
      map.set(item.id, item);
    }
  }
  for (const item of incomingList) {
    if (item && typeof item === 'object' && typeof item.id === 'string' && item.id && allowedPredicate(item)) {
      map.set(item.id, item);
    }
  }
  if (Array.isArray(deletedIds)) {
    for (const delId of deletedIds) {
      const current = map.get(delId);
      if (current && allowedPredicate(current)) {
        map.delete(delId);
      }
    }
  }
  return Array.from(map.values());
}

app.get('/api/workspace/sync', (req, res) => {
  const caller = getAuthenticatedUser(req);
  if (!caller) {
    res.status(401).json({ error: 'Sesi login tidak valid.' });
    return;
  }
  const isAdminUser = caller.role === 'admin';
  const sid = caller.schoolId;

  const filterBySchool = (list: Array<Record<string, unknown>>) =>
    isAdminUser ? list : list.filter((item) => item.schoolId === sid);

  res.json({
    schools: serverSchools,
    classrooms: filterBySchool(serverWorkspace.classrooms),
    documents: isAdminUser
      ? serverWorkspace.documents
      : caller.role === 'kepala_sekolah'
        ? filterBySchool(serverWorkspace.documents)
        : serverWorkspace.documents.filter((d) => d.ownerId === caller.uid),
    journals: isAdminUser
      ? serverWorkspace.journals
      : caller.role === 'kepala_sekolah'
        ? filterBySchool(serverWorkspace.journals)
        : serverWorkspace.journals.filter((j) => j.ownerId === caller.uid),
    exams: isAdminUser
      ? serverWorkspace.exams
      : caller.role === 'siswa'
        ? serverWorkspace.exams.filter((e) => e.schoolId === sid && e.isPublishedCbt === true)
        : caller.role === 'kepala_sekolah'
          ? filterBySchool(serverWorkspace.exams)
          : serverWorkspace.exams.filter((e) => e.ownerId === caller.uid || e.schoolId === sid),
    attempts: isAdminUser
      ? serverWorkspace.attempts
      : caller.role === 'siswa'
        ? serverWorkspace.attempts.filter((a) => a.studentUid === caller.uid)
        : filterBySchool(serverWorkspace.attempts),
    supervisionNotes: filterBySchool(serverWorkspace.supervisionNotes),
    extracurriculars: filterBySchool(serverWorkspace.extracurriculars),
  });
});

app.put('/api/workspace/sync', (req, res) => {
  const caller = getAuthenticatedUser(req);
  if (!caller) {
    res.status(401).json({ error: 'Sesi login tidak valid.' });
    return;
  }
  const body = req.body ?? {};
  const isAdminUser = caller.role === 'admin';
  const sid = caller.schoolId;

  const canMutateSchoolItem = (item: Record<string, unknown>) =>
    isAdminUser || (typeof item.schoolId === 'string' && item.schoolId === sid);
  const canMutateOwnedItem = (item: Record<string, unknown>) =>
    isAdminUser ||
    item.ownerId === caller.uid ||
    (caller.role === 'guru' && typeof item.schoolId === 'string' && item.schoolId === sid);

  if (Array.isArray(body.classrooms)) {
    serverWorkspace.classrooms = mergeRecordsById(
      serverWorkspace.classrooms,
      body.classrooms,
      (item) => (caller.role === 'siswa' ? false : canMutateOwnedItem(item)),
      Array.isArray(body.deletedClassroomIds) ? body.deletedClassroomIds : undefined
    );
  }
  if (Array.isArray(body.documents)) {
    serverWorkspace.documents = mergeRecordsById(
      serverWorkspace.documents,
      body.documents,
      (item) => (caller.role === 'siswa' ? false : canMutateOwnedItem(item)),
      Array.isArray(body.deletedDocumentIds) ? body.deletedDocumentIds : undefined
    );
  }
  if (Array.isArray(body.journals)) {
    serverWorkspace.journals = mergeRecordsById(
      serverWorkspace.journals,
      body.journals,
      (item) => (caller.role === 'siswa' ? false : canMutateOwnedItem(item)),
      Array.isArray(body.deletedJournalIds) ? body.deletedJournalIds : undefined
    );
  }
  if (Array.isArray(body.exams)) {
    serverWorkspace.exams = mergeRecordsById(
      serverWorkspace.exams,
      body.exams,
      (item) => (caller.role === 'siswa' ? false : canMutateOwnedItem(item)),
      Array.isArray(body.deletedExamIds) ? body.deletedExamIds : undefined
    );
  }
  if (Array.isArray(body.attempts)) {
    serverWorkspace.attempts = mergeRecordsById(
      serverWorkspace.attempts,
      body.attempts,
      (item) => isAdminUser || item.studentUid === caller.uid || canMutateSchoolItem(item),
      isAdminUser && Array.isArray(body.deletedAttemptIds) ? body.deletedAttemptIds : undefined
    );
  }
  if (Array.isArray(body.supervisionNotes)) {
    serverWorkspace.supervisionNotes = mergeRecordsById(
      serverWorkspace.supervisionNotes,
      body.supervisionNotes,
      (item) => (caller.role === 'admin' || caller.role === 'kepala_sekolah') && canMutateSchoolItem(item)
    );
  }
  if (Array.isArray(body.extracurriculars)) {
    serverWorkspace.extracurriculars = mergeRecordsById(
      serverWorkspace.extracurriculars,
      body.extracurriculars,
      (item) => caller.role !== 'siswa' && canMutateSchoolItem(item),
      Array.isArray(body.deletedExtracurricularIds) ? body.deletedExtracurricularIds : undefined
    );
  }

  persistServerStore();
  res.json({ ok: true, savedAt: new Date().toISOString() });
});

/* ---------------- GEMINI AI ASSISTANT ROUTES ---------------- */

app.post('/api/ai/admin-doc', async (req, res) => {
  try {
    const {
      docType,
      schoolName,
      subject,
      gradeLevel,
      fase,
      semester,
      academicYear,
      cpText,
      tpList,
      selectedTp,
      customPrompt,
    } = req.body ?? {};

    if (!docType || !subject) {
      res.status(400).json({ error: 'Parameter docType dan subject wajib diisi.' });
      return;
    }

    const ai = getAiClient();
    const tpSummary = Array.isArray(tpList)
      ? tpList
          .map((t: { code?: string; title?: string; jp?: number }) => `- ${t.code ?? ''}: ${t.title ?? ''} (${t.jp ?? 0} JP)`)
          .join('\n')
      : '';

    const docPromptMap: Record<string, string> = {
      cp_tp: `Susun Capaian Pembelajaran (CP) resmi Kurikulum Merdeka dan 4 Tujuan Pembelajaran (TP) yang runtut untuk mata pelajaran ${subject} kelas ${gradeLevel} (${fase}), semester ${semester} tahun ajaran ${academicYear}. Format rapi dengan kode TP (misal 7.1, 7.2, 7.3, 7.4) dan estimasi JP per TP.`,
      atp: `Susun dokumen Alur Tujuan Pembelajaran (ATP) lengkap untuk ${subject} kelas ${gradeLevel} (${fase}) di ${schoolName}, semester ${semester} (${academicYear}). Sertakan tabel teks terstruktur berisi Kode TP, Tujuan Pembelajaran, Materi Pokok, Profil Pelajar Pancasila, dan Alokasi JP.`,
      prota: `Susun Program Tahunan (Prota) lengkap untuk ${subject} kelas ${gradeLevel} di ${schoolName} tahun ajaran ${academicYear}. Bagi ke Semester Ganjil dan Genap dengan total JP efektif yang proporsional.`,
      promes: `Susun narasi Program Semester (Promes) untuk ${subject} kelas ${gradeLevel} semester ${semester} (${academicYear}) berdasarkan 16 minggu efektif, lengkap dengan pembagian minggu untuk setiap TP, jadwal Asesmen Sumatif Tengah Semester (STS), dan Sumatif Akhir Semester (SAS).`,
      silabus: `Susun Silabus Mata Pelajaran ${subject} kelas ${gradeLevel} semester ${semester} di ${schoolName}. Cantumkan Identitas, CP, TP, Materi Pembelajaran, Kegiatan Pembelajaran, Asesmen, Alokasi Waktu, dan Sumber Belajar.`,
      modul_ajar: `Susun Modul Ajar / RPP Kurikulum Merdeka yang lengkap dan siap cetak untuk ${subject} kelas ${gradeLevel} (${fase}) di ${schoolName}, fokus pada TP: ${selectedTp || 'sesuai daftar TP'}. Sertakan: (1) Informasi Umum, (2) Kompetensi Awal & Profil Pelajar Pancasila, (3) Sarana & Prasarana, (4) Tujuan Pembelajaran & Pemahaman Bermakna, (5) Pertanyaan Pemantik, (6) Langkah Kegiatan Pembelajaran (Pendahuluan, Inti, Penutup), (7) Asesmen Formatif & Rubrik, serta (8) Pengayaan & Remedial.`,
      lkpd: `Susun Lembar Kerja Peserta Didik (LKPD) siap cetak untuk ${subject} kelas ${gradeLevel} pada topik ${selectedTp || 'materi aktif'}. Sertakan Identitas Siswa, Petunjuk Belajar, Ringkasan Materi Singkat, 3 Aktivitas Terbimbing/Diskusi Kelompok, 4 Soal Latihan Terstruktur, dan Refleksi Diri Siswa.`,
      deskripsi_rapor: `Susun contoh template panduan dan rekomendasi deskripsi rapor Kurikulum Merdeka yang konstruktif, sopan, dan spesifik per level capaian (Sangat Baik >=90, Baik 75-89, Perlu Bimbingan <75) untuk mata pelajaran ${subject} kelas ${gradeLevel}.`,
    };

    const userPrompt = `${docPromptMap[docType] || `Susun dokumen administrasi guru (${docType}) untuk ${subject} kelas ${gradeLevel}.`}

Data Kelas:
- Satuan Pendidikan: ${schoolName || 'Sekolah'}
- Mata Pelajaran: ${subject}
- Kelas / Fase: ${gradeLevel || 'VII'} / ${fase || 'Fase D'}
- Semester / Tahun Ajaran: ${semester || 'Ganjil'} / ${academicYear || '2026/2027'}
- Capaian Pembelajaran: ${cpText || '-'}
- Daftar TP:
${tpSummary || '(buatkan TP relevan)'}
${customPrompt ? `\nCatatan Tambahan Guru: ${customPrompt}` : ''}

Tulis dalam Bahasa Indonesia baku pendidikan sesuai Permendikdasmen Nomor 13 Tahun 2025 & Keputusan Kepala BSKAP Nomor 046/H/KR/2025 (Kurikulum Merdeka TA 2026/2027), rapi, terstruktur dengan heading dan poin yang langsung siap dicetak ke Word. Jangan sertakan basa-basi pembuka atau penutup.`;

    const { result: interaction, modelUsed, usedFallback } = await executeGeminiWithRetryAndFallback(
      (model) =>
        ai.interactions.create({
          model,
          input: userPrompt,
          system_instruction:
            'Anda adalah asisten ahli kurikulum dan administrasi guru Indonesia berdasarkan Permendikdasmen No. 13 Tahun 2025 dan Keputusan Kepala BSKAP No. 046/H/KR/2025 (Kurikulum Merdeka TA 2026/2027, Fase A–F). Hasilkan dokumen perangkat ajar yang profesional, autentik, ringkas namun lengkap, dan langsung siap cetak.',
          ...(model.startsWith('gemini-4') ? { generation_config: { thinking_level: 'low' as const } } : {}),
          store: false,
        })
    );

    const content = interaction.output_text?.trim();
    if (!content) {
      res.status(502).json({ error: 'AI tidak mengembalikan teks dokumen. Silakan coba lagi.' });
      return;
    }

    res.json({ content, modelUsed, usedFallback });
  } catch (err) {
    console.error('Error /api/ai/admin-doc:', err);
    const { status, message } = formatFriendlyGeminiError(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/ai/generate-questions', async (req, res) => {
  try {
    const {
      subject,
      gradeLevel,
      examType,
      topic,
      tpCode,
      count = 5,
      questionType = 'pg',
      includeDiagram = true,
      difficulty = 'Sedang (C2-C4)',
    } = req.body ?? {};

    if (!subject || !topic) {
      res.status(400).json({ error: 'Mata pelajaran dan topik soal wajib diisi.' });
      return;
    }

    const safeCount = Math.min(Math.max(Number(count) || 3, 1), 10);
    const ai = getAiClient();

    const prompt = `Buatkan ${safeCount} butir soal ${examType || 'Asesmen Sumatif'} untuk mata pelajaran ${subject} kelas ${gradeLevel || 'VII'} pada topik "${topic}" (Kode TP: ${tpCode || '7.1'}).
Tipe soal: ${questionType === 'esai' ? 'Esai / Uraian singkat' : 'Pilihan Ganda (4 opsi: A, B, C, D)'}.
Tingkat kesulitan: ${difficulty}.
${
  includeDiagram
    ? 'Untuk minimal 1-2 soal yang cocok divisualisasikan, buat juga field svgDiagram berisi kode <svg viewBox="0 0 360 200" xmlns="http://www.w3.org/2000/svg">...</svg> yang bersih, rapi, warna kontras tinggi (navy #0f2942, biru #1d74e8, hijau #15803d di atas latar #ffffff), lengkap label angka/huruf yang akurat sesuai isi soal. Untuk soal lain tanpa gambar, isi svgDiagram dengan string kosong "".'
    : 'Isi field svgDiagram dengan string kosong "".'
}
Untuk soal pilihan ganda, options harus tepat 4 item berawalan "A. ", "B. ", "C. ", "D. ", dan correctAnswer hanya satu huruf kapital ("A", "B", "C", atau "D").
Semua teks dalam Bahasa Indonesia yang jelas dan pedagogis.`;

    const { result: interaction, modelUsed, usedFallback } = await executeGeminiWithRetryAndFallback(
      (model) =>
        ai.interactions.create({
          model,
          input: prompt,
          system_instruction:
            'Anda adalah penyusun soal ujian profesional dan penulis kisi-kisi asesmen sekolah di Indonesia. Pastikan kunci jawaban 100% akurat secara matematis dan ilmiah.',
          ...(model.startsWith('gemini-4') ? { generation_config: { thinking_level: 'low' as const } } : {}),
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                questions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      tpCode: { type: 'string' },
                      type: { type: 'string' },
                      cognitiveLevel: { type: 'string' },
                      indicator: { type: 'string' },
                      stem: { type: 'string' },
                      options: { type: 'array', items: { type: 'string' } },
                      correctAnswer: { type: 'string' },
                      explanation: { type: 'string' },
                      svgDiagram: { type: 'string' },
                      imageCaption: { type: 'string' },
                    },
                    required: [
                      'tpCode',
                      'type',
                      'cognitiveLevel',
                      'indicator',
                      'stem',
                      'options',
                      'correctAnswer',
                      'explanation',
                    ],
                  },
                },
              },
              required: ['questions'],
            },
          },
        })
    );

    const rawText = interaction.output_text?.trim() || '{"questions":[]}';
    const parsed = JSON.parse(rawText);
    const items = Array.isArray(parsed.questions) ? parsed.questions : [];

    const cleaned = items.map((q: Record<string, unknown>, idx: number) => ({
      id: `ai-q-${Date.now()}-${idx}`,
      number: idx + 1,
      tpCode: String(q.tpCode || tpCode || '7.1'),
      type: q.type === 'esai' || questionType === 'esai' ? 'esai' : 'pg',
      cognitiveLevel: ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'].includes(String(q.cognitiveLevel))
        ? String(q.cognitiveLevel)
        : 'C3',
      indicator: String(q.indicator || `Menyelesaikan soal ${topic}`),
      stem: String(q.stem || ''),
      options: Array.isArray(q.options) ? q.options.map(String).slice(0, 4) : [],
      correctAnswer: String(q.correctAnswer || 'A').trim(),
      explanation: String(q.explanation || ''),
      svgDiagram: typeof q.svgDiagram === 'string' ? sanitizeSvg(q.svgDiagram) : '',
      imageCaption: typeof q.imageCaption === 'string' ? q.imageCaption : '',
      points: Math.round(100 / Math.max(items.length, 1)),
    }));

    res.json({ questions: cleaned, modelUsed, usedFallback });
  } catch (err) {
    console.error('Error /api/ai/generate-questions:', err);
    const { status, message } = formatFriendlyGeminiError(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/ai/generate-diagram', async (req, res) => {
  try {
    const { prompt, subject } = req.body ?? {};
    if (!prompt || typeof prompt !== 'string') {
      res.status(400).json({ error: 'Deskripsi gambar/diagram wajib diisi.' });
      return;
    }

    const ai = getAiClient();
    const { result: interaction, modelUsed, usedFallback } = await executeGeminiWithRetryAndFallback(
      (model) =>
        ai.interactions.create({
          model,
          input: `Buat satu gambar diagram edukatif SVG murni untuk soal mata pelajaran ${subject || 'Sekolah'} berdasarkan deskripsi berikut: "${prompt}".
Aturan ketat:
- Output HANYA kode <svg viewBox="0 0 420 240" xmlns="http://www.w3.org/2000/svg">...</svg> tanpa markdown fence atau penjelasan lain.
- Gunakan latar belakang <rect width="420" height="240" fill="#ffffff" rx="8"/>.
- Gunakan garis tegas kontras tinggi (#0f2942, #1d74e8, #0f766e, #b45309), font sans-serif ukuran 13-15px yang sangat mudah dibaca untuk cetakan kertas ujian dan layar CBT.
- Pastikan semua label tidak saling menumpuk dan tetap berada di dalam viewBox.`,
          system_instruction:
            'Anda adalah ilustrator teknis buku pelajaran Indonesia yang menghasilkan diagram SVG yang rapi, presisi, dan mudah dicetak.',
          ...(model.startsWith('gemini-4') ? { generation_config: { thinking_level: 'low' as const } } : {}),
          store: false,
        })
    );

    const svg = sanitizeSvg(interaction.output_text ?? '');
    if (!svg) {
      res.status(502).json({ error: 'AI tidak menghasilkan diagram SVG yang valid. Coba deskripsi yang lebih spesifik.' });
      return;
    }

    res.json({ svg, modelUsed, usedFallback });
  } catch (err) {
    console.error('Error /api/ai/generate-diagram:', err);
    const { status, message } = formatFriendlyGeminiError(err);
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KapurAero server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
