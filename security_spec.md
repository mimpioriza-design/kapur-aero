# KapurAero Firestore Security Specification

## Data Invariants
1. Default-deny catch-all rule blocks every unspecified collection or subcollection.
2. Users (`users/{userId}`) contain PII (`email`, `nipOrNisn`) and are readable only by `isOwner(userId)` or `isAdmin()`.
3. Self-registration in `users/{userId}` can only assign `role` in `['guru', 'siswa']`; users cannot self-escalate to `admin` or `kepala_sekolah` on create or update.
4. Teacher resources (`classrooms`, `documents`, `exams`) strictly require `incoming().ownerId == request.auth.uid` on create and keep `ownerId` and `createdAt` immutable on update.
5. `cbtAttempts` are terminal once created (`status == 'submitted'`); only `isAdmin()` may modify or delete submitted attempts.
6. All `allow list` rules explicitly evaluate `resource.data` (never blanket `isSignedIn()`).
7. Every string field is bounded by `.size()` and every timestamp uses `request.time`.

## The Dirty Dozen Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read on `/users/u1`** — missing auth token.
2. **Unverified email admin spoof** — `email: 'mimpioriza@gmail.com'` with `email_verified: false`.
3. **Self-assigned Admin privilege escalation** — creating `/users/{uid}` with `{ role: 'admin' }`.
4. **Role escalation via profile update** — updating own `/users/{uid}` with `{ role: 'admin' }`.
5. **Cross-user PII read** — user A reading `/users/userB`.
6. **Shadow field injection** — creating `/documents/doc1` with extra ghost key `isSuperApproved: true`.
7. **ID poisoning attack** — creating `/classrooms/<200-char-junk-id>` violating `isValidId()`.
8. **Owner spoofing on create** — user A creating `/exams/ex1` with `ownerId: 'userB'`.
9. **Immutable ownerId hijack on update** — modifying `ownerId` or `createdAt` on `/classrooms/c1`.
10. **Client-forged timestamp** — creating `/documents/doc1` with past `createdAt != request.time`.
11. **Terminal CBT state tampering** — student updating `/cbtAttempts/att1` score from 40 to 100 after submission.
12. **Unbounded string DoW attack** — creating `/documents/doc1` with `title` exceeding 180 characters.
