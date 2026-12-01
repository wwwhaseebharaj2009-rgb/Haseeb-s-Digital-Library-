# Security Specification — Haseeb's Digital Library (MDCAT BLAZE)

## 1. Data Invariants
1. **Role Integrity**: A newly registered user in `/users/{userId}` can ONLY be created with `role == 'student'` and `uid == request.auth.uid`. Students can never self-promote to `role == 'admin'`.
2. **PII Isolation**: User documents (`/users/{userId}`) contain `email` and `fullName`. Only the owning user (`request.auth.uid == userId`) or a verified administrator (`isAdmin()`) may `get` a user profile; only verified administrators may `list` users. Public student display details live separately in `/community_profiles/{userId}` with zero PII.
3. **Admin-Only Catalog Mutations**: All writes (`create`, `update`, `delete`) to `/books`, `/categories`, and `/announcements` require verified administrator privileges (`isAdmin()`).
4. **Immutable Audit Fields**: `createdAt`, `uploadedAt`, `uploadedBy`, `createdBy`, `uid`, `authorUid`, `senderUid`, and `id` cannot be mutated after creation. Timestamps must match `request.time`.
5. **Activity Privacy & Integrity**: Students can only create `/activity/{activityId}` entries where `userId == request.auth.uid` and `timestamp == request.time`, and can only read their own activity entries; administrators can read all activity entries for analytics.
6. **Community Ownership & Atomic Counters**: Students can only create community posts, comments, reactions, poll votes, quiz attempts, and reports under their own `request.auth.uid`. Likes, comment counts, poll tallies, quiz tallies, and report flags can only change atomically via `existsAfter()` / `!existsAfter()` paired batch writes.
7. **Duplicate Vote & Quiz Guard**: Poll votes (`/community_poll_votes/{postId}__{uid}`) and quiz attempts (`/community_quiz_attempts/{postId}__{uid}`) use deterministic UID keys, preventing duplicate voting or re-submission.
8. **Chat Privacy & DM Isolation**: Direct message threads (`threadType == 'dm'`) and their messages strictly restrict read and write access to the two `participantUids` (`allowedUids`), while subject study rooms (`threadType == 'room'`) allow signed-in students with admin moderation.
9. **Path & Payload Hygiene**: All document IDs must match `^[a-zA-Z0-9_\-]+$` (max 128 chars). All strings and lists have strict `.size()` bounds. No shadow/ghost fields permitted (`hasOnly()`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Promotion on Signup**: Student sends `{ uid: auth.uid, fullName: "Mallory", email: "m@test.com", role: "admin", createdAt: serverTimestamp() }` to `/users/{auth.uid}`.
2. **Role Escalation on Update**: Student updates `/users/{auth.uid}` with `{ role: "admin" }`.
3. **Ghost Field Injection (Shadow Update)**: Student creates `/users/{auth.uid}` or `/community_posts/{postId}` with extra field `{ isSuperUser: true }`.
4. **Cross-User PII Read**: Student A attempts `getDoc(doc(db, 'users', studentB_uid))`.
5. **Student User Directory Scrape**: Student attempts `getDocs(collection(db, 'users'))`.
6. **Unverified Admin Email Spoof**: User with unverified token `email: 'www.haseebharaj2009@gmail.com', email_verified: false` attempts admin write to `/books/b1`.
7. **Unauthorized Book Upload**: Student attempts `setDoc(doc(db, 'books', 'b1'), { ... })`.
8. **Impersonated Community Post Author**: Student A attempts `setDoc(doc(db, 'community_posts', 'p1'), { authorUid: studentB_uid, ... })`.
9. **Duplicate Poll Vote Spoof**: Student A writes a second vote or alters `pollVoteCounts` without creating `/community_poll_votes/{postId}__{uid}`.
10. **Cross-User DM Eavesdropping**: Student C attempts to list or create messages in DM thread `dm_studentA_studentB`.
11. **Backdated Timestamp Spoof**: User creates `/community_posts/p1` or `/activity/act1` with client timestamp `new Date('2020-01-01')` instead of `request.time`.
12. **ID Poisoning / Oversized Payload**: Attacker writes `/books/{2000-char-id}` or injects a 20KB `title` string.
