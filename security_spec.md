# Security Specification — DSP DASP

## 1. Data Invariants
1. **Single Principal Admin**: Only the verified owner account (`fpape1269@gmail.com` with `email_verified == true`) or a UID present in `/admins/{uid}` has administrative privileges.
2. **Read-Only Students**: Students can never create, update, or delete `/subjects/{subjectId}`, `/lessons/{lessonId}`, or `/lessons/{lessonId}/content/{contentId}`.
3. **Unpublished Draft Protection**: Students can never `get` or `list` unpublished lessons (`published == false`).
4. **Tamper-Proof 24h Trial**: On profile creation, `trialStartedAt`, `createdAt`, and `updatedAt` must equal `request.time`, `subscriptionStatus` must be `'trial'`, and `subscriptionExpiresAt` must be `null`. Students can never alter `trialStartedAt`, `subscriptionStatus`, or `subscriptionExpiresAt`, nor delete their user profile to reset the trial.
5. **Protected Lesson Content**: Reading `/lessons/{lessonId}/content/main` requires either `isAdmin()` OR (`hasActiveAccess()` AND parent lesson exists with `published == true`), where `hasActiveAccess()` validates server-side against `request.time` (`subscriptionExpiresAt > request.time` or `request.time < trialStartedAt + duration.value(24, 'h')`).
6. **Manual Wave Payment Integrity**: Students can only create `/payments/{paymentId}` with `status == 'pending'`, `amount == 300`, `currency == 'FCFA'`, `method == 'wave'`, `planDays == 30`, `userId == request.auth.uid`, `reviewedAt == null`, `reviewedBy == null`, and server timestamps. Students cannot update or delete payments. Only `isAdmin()` can approve or reject payments.
7. **PII Isolation**: `/users/{userId}` contains `email` and is readable only by the owner or `isAdmin()`. `list` on `/users` is strictly restricted to `isAdmin()`. `/payments/{paymentId}` is readable/listable only by the owner (`resource.data.userId == request.auth.uid`) or `isAdmin()`.
8. **Strict Subcollection Ownership & Parent Existence**: `/users/{userId}/favorites/{lessonId}` and `/users/{userId}/history/{lessonId}` are accessible only to `userId` and require the referenced `/lessons/{lessonId}` document to exist on create.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Admin Spoof**: Student creates `/users/{uid}` with extra field `isAdmin: true` or `role: "admin"` -> DENIED (`hasOnly` check).
2. **Trial Extension Spoof**: Student updates `/users/{uid}` setting `trialStartedAt` to next week -> DENIED (not in owner `affectedKeys().hasOnly(...)`).
3. **Free Subscription Activation**: Student updates `/users/{uid}` setting `subscriptionStatus: "active"` and `subscriptionExpiresAt: 2099-01-01` -> DENIED.
4. **Trial Reset via Delete**: Student calls `delete /users/{uid}` to re-register and get another 24h trial -> DENIED (`allow delete: if false`).
5. **Auto-Approved Wave Payment**: Student creates `/payments/{id}` with `status: "approved"` or `amount: 0` -> DENIED.
6. **Payment Status Tampering**: Student updates `/payments/{id}` to change `status` from `"pending"` to `"approved"` -> DENIED.
7. **Admin Email Spoof**: Attacker signs in with `email: "fpape1269@gmail.com"` and `email_verified: false` -> DENIED (`email_verified == true` required).
8. **Student Lesson Injection**: Student attempts `create /lessons/{id}` or `update /subjects/{id}` -> DENIED (`isAdmin()` required).
9. **Draft Scraping**: Student runs `list /lessons` without `where('published', '==', true)` -> DENIED (`resource.data.published == true` enforced).
10. **Expired Trial Content Read**: Student whose `trialStartedAt` is 25 hours ago calls `get /lessons/{id}/content/main` -> DENIED (`hasActiveAccess()` compares against `request.time`).
11. **PII Scraping**: Student runs `list /users` or `get /users/{otherUid}` or `list /payments` without `userId == uid` -> DENIED.
12. **ID & Payload Poisoning**: Attacker creates `/subjects/{1500_char_string}` or injects a 500KB title or shadow field -> DENIED (`isValidId()` + `.size()` + `hasOnly()`).

## 3. Rules Verification Checklist
Every collection in `firebase-blueprint.json` has an explicit `match` block inside `DRAFT_firestore.rules` / `firestore.rules`, preceded by the global default-deny safety net `match /{document=**} { allow read, write: if false; }`.
ESLint (`@firebase/eslint-plugin-security-rules`) is executed against the rules before finalizing `firestore.rules`.
