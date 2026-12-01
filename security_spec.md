# Koopal Clash Security Specification (Phase 0 TDD)

## 1. Data Invariants
- Every document in `/users/{userId}` must have `uid == userId`, `uid == request.auth.uid` on owner creation, and `isValidId(userId)`.
- Verified email (`request.auth.token.email_verified == true`) is required for all writes and admin checks.
- Admin access is strictly restricted to verified (`email_verified == true`) accounts whose lowercase email is in the admin allowlist (`sullenshades@gmail.com`).
- Players can only `get`, `create`, and `update` their own `/users/{request.auth.uid}` profile; `list` across `/users` is strictly restricted to admins (no PII scraping).
- `/leaderboard/{userId}` stores zero PII (`uid`, `displayName`, `photoURL`, `wins`, `totalKOs`, `matchesPlayed`, `favoriteFighter`, `onlineStatus`, `currentRoomCode`, `updatedAt`) and may only be created or updated by its verified owner (`userId == request.auth.uid`) within bounded stat ranges (`wins >= 0`, `wins <= 1000000`, etc.) and server timestamps (`updatedAt == request.time`).
- `/users/{userId}/friends/{friendUid}` is governed by the parent `/users/{userId}` gate (`exists(/databases/$(database)/documents/users/$(userId))`) and may only be listed/read/deleted by `isOwner(userId)` or written atomically when accepting a valid friend request (`getAfter` on `/friendRequests/$(friendUid + '_' + userId)`).
- `/friendRequests/{requestId}` requires deterministic ID `fromUid + '_' + toUid`, prevents self-requests (`fromUid != toUid`), enforces `fromUid == request.auth.uid` on `create` with initial `status == 'pending'`, restricts `list`/`get` to `fromUid` or `toUid`, and restricts `accept`/`decline` transitions strictly to `toUid`.
- `/roomInvites/{inviteId}` prevents self-invites (`fromUid != toUid`), requires `fromUid == request.auth.uid` on `create` with `status == 'pending'`, restricts `list`/`get` to `fromUid` or `toUid`, restricts `accept`/`decline` strictly to `toUid`, and locks terminal statuses (`accepted`, `declined`, `expired`) against further mutation.
- Permanent Fighter Name (`/users/{userId}.nameLocked` & `/usernames/{usernameKey}`): `nameLocked` starts `false` on registration. Users may lock a unique permanent `displayName` (2–20 chars) and canonical `usernameKey` (`^[a-z0-9_]+$`, 2–20 chars) once via an atomic transaction writing `/usernames/{usernameKey}` and updating `/users/{userId}`. Once `nameLocked == true`, `displayName`, `usernameKey`, and `nameLocked` are permanently immutable, `/usernames/{usernameKey}` allows `update: if false` and `list: if false` (only exact `get` lookup for signed-in users), and `/leaderboard/{userId}.displayName` must match the locked name.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read/list on `/users`: `auth = null` -> DENIED.
2. Non-owner `get` on `/users/victimUid`: `auth.uid = 'attacker'` -> DENIED.
3. Non-admin `list` query on `/users`: `auth.email = 'player@gmail.com'` -> DENIED.
4. Spoofed admin email without verification: `auth.token = { email: 'sullenshades@gmail.com', email_verified: false }` -> DENIED.
5. Self-assigned admin role on create: `create /users/attacker { ..., role: 'admin' }` -> DENIED.
6. Inflated starting coins on create: `create /users/attacker { ..., coins: 999999 }` -> DENIED.
7. Ghost field shadow update: `update /users/attacker { ..., isSuperUser: true }` -> DENIED.
8. Client timestamp forgery: `create /leaderboard/attacker { ..., updatedAt: Timestamp(1999) }` -> DENIED.
9. Overwriting another player's `/leaderboard/victim` entry: `auth.uid = 'attacker'` -> DENIED.
10. Spoofed friend request (`fromUid: 'victim'`) or self-friend request (`fromUid == toUid`) -> DENIED.
11. Sender accepting their own `/friendRequests/{id}` or `/roomInvites/{id}` (`auth.uid == fromUid`) -> DENIED.
12. Mutating a locked permanent name (`update /users/attacker { displayName: 'NewName', nameLocked: false }`), locking a >20-char name, overwriting an existing `/usernames/{key}`, or spoofing a different `displayName` on `/leaderboard/attacker` after locking -> DENIED.
