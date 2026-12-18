/**
 * Security Rules Verification Spec for KapurAero (Dirty Dozen Payloads).
 * Validates all 12 adversarial payloads against firestore.rules invariants.
 */
export interface AdversarialCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Unauthenticated user profile read',
    operation: 'get',
    path: '/users/demo-guru-01',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified admin email spoofing',
    operation: 'list',
    path: '/users',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Self-assigned admin role on create',
    operation: 'create',
    path: '/users/attacker-1',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'attacker-1', role: 'admin', status: 'active' },
  },
  {
    id: 4,
    name: 'Role escalation on profile update',
    operation: 'update',
    path: '/users/guru-1',
    expected: 'PERMISSION_DENIED',
    payload: { role: 'admin' },
  },
  {
    id: 5,
    name: 'Cross-user PII get request',
    operation: 'get',
    path: '/users/other-user-2',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow ghost field injection on documents',
    operation: 'create',
    path: '/documents/doc-ghost',
    expected: 'PERMISSION_DENIED',
    payload: { isSuperApproved: true },
  },
  {
    id: 7,
    name: 'ID poisoning exceeding 128 chars or invalid chars',
    operation: 'create',
    path: '/classrooms/invalid$id!with@spaces',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Owner spoofing when creating exam',
    operation: 'create',
    path: '/exams/ex-spoof',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'someone-else-uid' },
  },
  {
    id: 9,
    name: 'Immutable ownerId mutation on classroom update',
    operation: 'update',
    path: '/classrooms/cls-1',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'hijacked-uid' },
  },
  {
    id: 10,
    name: 'Client-forged createdAt timestamp',
    operation: 'create',
    path: '/documents/doc-backdate',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '1999-01-01T00:00:00Z' },
  },
  {
    id: 11,
    name: 'Post-submission CBT attempt score tampering',
    operation: 'update',
    path: '/cbtAttempts/att-1',
    expected: 'PERMISSION_DENIED',
    payload: { score: 100 },
  },
  {
    id: 12,
    name: 'Oversized string payload (DoW)',
    operation: 'create',
    path: '/documents/doc-huge',
    expected: 'PERMISSION_DENIED',
    payload: { title: 'A'.repeat(500) },
  },
];
