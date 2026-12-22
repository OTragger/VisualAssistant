# Visual Assistant — Security Specification

## Data Invariants

1. Every user profile (`/users/{userId}`) contains private PII (`email`, `displayName`) and is readable, writable, and deletable exclusively by `request.auth.uid == userId` with `request.auth.token.email_verified == true`.
2. Every troubleshooting session (`/sessions/{sessionId}`) belongs to an immutable `userId` matching `request.auth.uid`. List queries enforce `resource.data.userId == request.auth.uid` on the server.
3. Every subcollection document (`steps/{stepId}`, `messages/{messageId}`) verifies parent session ownership via `get(/databases/$(database)/documents/sessions/$(sessionId)).data.userId == request.auth.uid` on writes, and `resource.data.userId == request.auth.uid` on reads/lists.
4. No raw base64 screenshots are stored in Firestore documents; only bounded `imageMeta` descriptors and structured diagnosis text are persisted.
5. All `createdAt` and `updatedAt` timestamps must equal `request.time`; `createdAt`, `userId`, `uid`, and `id` are immutable after creation.
6. Unknown/shadow fields are rejected via `keys().hasAll(...) && keys().hasOnly(...)` on `create` and `affectedKeys().hasOnly(...)` on `update`.
7. Document IDs must match `^[a-zA-Z0-9_-]+$` and stay within 128 characters.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)

1. Unauthenticated read of `/users/alice` or `/sessions/s1`.
2. Verified user `bob` reading `/users/alice` (PII isolation breach).
3. Verified user `bob` creating `/sessions/s1` with `userId: "alice"` (identity spoofing).
4. User `alice` with `email_verified: false` creating `/sessions/s1`.
5. Unfiltered list query on `/sessions` without `where('userId', '==', uid)`.
6. Shadow field injection: creating `/sessions/s1` with extra key `isAdmin: true`.
7. Update attempt changing immutable `userId` or `createdAt` on `/sessions/s1`.
8. Client-forged timestamp (`createdAt: new Date('2020-01-01')`) on `create`.
9. Oversized ID poisoning: document ID longer than 128 characters or containing spaces/slashes.
10. Value poisoning: updating `sessions/s1.title` to a 5000-character string or non-string boolean.
11. Cross-tenant subcollection write: `bob` creating `/sessions/aliceSession/messages/m1` even with `userId: "bob"`.
12. Array exhaustion: creating a `Message` with `factsObserved` containing more than 8 elements.
