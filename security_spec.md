# Ovysha AI — Firestore Security Specification

## 1. Data Invariants
1. **Identity Isolation**: Every user's profile (`users/{userId}/private/profile`), conversations, messages, custom Gems, and media drafts are strictly accessible only by that authenticated, email-verified owner (`request.auth.uid == userId`).
2. **Master Gate for Subcollections**: A `ChatMessage` under `users/{userId}/conversations/{conversationId}/messages/{messageId}` can only be created, fetched, or deleted if the parent conversation document exists and its `ownerId == request.auth.uid`.
3. **Zero Shadow Fields**: Every `create` enforces both `hasAll` and `hasOnly`. Every `update` validates the full object via `isValid[Entity]()` and restricts mutations via action-based `affectedKeys().hasOnly([...])`.
4. **Immutable Ownership & Temporal Integrity**: `uid`, `ownerId`, and `createdAt` cannot be modified after creation. All `createdAt` (on create) and `updatedAt` (on create/update) values must equal `request.time`.
5. **No Unbounded Payloads**: Every string field enforces an explicit `.size()` cap matching `firebase-blueprint.json`. Document IDs are hardened via `isValidId()`. Base64 media blobs are forbidden in Firestore.
6. **Secure List Queries**: Every `allow list` verifies `isOwner(userId) && resource.data.ownerId == request.auth.uid`.

## 2. Dirty Dozen Adversarial Payloads
1. **Cross-user profile read**: User B attempts `get /users/userA/private/profile` -> `PERMISSION_DENIED`.
2. **Unverified email write**: User with `email_verified: false` attempts `create /users/userA/conversations/c1` -> `PERMISSION_DENIED`.
3. **Spoofed ownerId on create**: User A attempts `create /users/userA/conversations/c1` with `{ ownerId: "userB", ... }` -> `PERMISSION_DENIED`.
4. **Shadow/ghost field on create**: User A creates `UserProfile` with `{ ..., isAdmin: true }` -> `PERMISSION_DENIED`.
5. **Shadow/ghost field on update**: User A updates `Conversation` with `{ title: "Hi", isVerified: true }` -> `PERMISSION_DENIED`.
6. **Mutating immutable `createdAt`**: User A updates `Conversation` changing `createdAt` -> `PERMISSION_DENIED`.
7. **Forged client timestamp**: User A creates `ChatMessage` with `createdAt: 1700000000` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: User A writes to `/users/userA/conversations/` with a 300-char or symbol-injected ID -> `PERMISSION_DENIED`.
9. **Oversized message text**: User A creates `ChatMessage` with `text` length `25000` (> `20000`) -> `PERMISSION_DENIED`.
10. **Invalid enum value**: User A creates `MediaDraft` with `mediaType: "audio"` or `aspectRatio: "21:9"` -> `PERMISSION_DENIED`.
11. **Orphaned message write**: User A creates `ChatMessage` under a non-existent `conversationId` -> `PERMISSION_DENIED`.
12. **Blanket list scraping**: User B attempts `list /users/userA/conversations` -> `PERMISSION_DENIED`.
