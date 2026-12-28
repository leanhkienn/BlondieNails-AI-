# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants

1. **Zero-Trust Default Deny**: Any path not explicitly matched (`/clickCounters/{elementId}`, `/clickEvents/{eventId}`, `/admins/{adminUid}`) is denied for all reads and writes.
2. **Strict Schema & No Shadow Fields**: Every document write must pass `hasAll(...)` and `hasOnly(...)` key validation, strict type checks, enum allowlists, and string `.size()` bounds synchronized verbatim with `firebase-blueprint.json`.
3. **Counter Integrity (Anti-Inflation / Anti-Vandalism)**:
   - On `create` in `/clickCounters/{elementId}`, `elementId` must match the path ID, `clickCount` must equal `1`, and `createdAt == request.time && lastClickedAt == request.time`.
   - On `update` by visitors in `/clickCounters/{elementId}`, ONLY `['clickCount', 'lastClickedAt']` may change, `clickCount` MUST equal `existing().clickCount + 1`, `lastClickedAt == request.time`, and all metadata fields (`elementId`, `label`, `category`, `section`, `route`, `createdAt`) remain immutable.
4. **Immutable Click Events & No PII**: `/clickEvents/{eventId}` documents are append-only (`allow update: if false`), contain zero PII (no email, IP, phone, or user-agent), and require `clickedAt == request.time`.
5. **Admin-Only Analytics Reads**: Both `/clickCounters` and `/clickEvents` are strictly readable (`get`, `list`) and deletable ONLY by a verified studio admin (`email_verified == true` and either bootstrapped owner email `lekien418@gmail.com` or an existing `/admins/{uid}` record).
6. **No Self-Assigned Admin Escalation**: Non-admin users can never create, update, or delete `/admins/{adminUid}` documents.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)

1. **Counter Inflation on Create**: Create `/clickCounters/tab__work` with `clickCount: 999999`.
2. **Counter Jump on Update**: Update `/clickCounters/tab__work` from `clickCount: 5` to `clickCount: 500`.
3. **Counter Decrement / Reset by Visitor**: Update `/clickCounters/tab__work` from `clickCount: 5` to `clickCount: 0` without admin auth.
4. **Label Vandalism on Update**: Update `/clickCounters/tab__work` changing `label` to `"HACKED"` alongside `clickCount + 1`.
5. **Shadow / Ghost Field Injection**: Create `/clickCounters/tab__home` with an extra key `isAdmin: true` or `injected: "x"`.
6. **Client-Spoofed Timestamp**: Create `/clickEvents/evt_123` with a backdated `clickedAt` instead of `request.time`.
7. **Path ID Poisoning**: Create `/clickCounters/bad..id/../../etc` or a 200-character ID violating `^[a-zA-Z0-9_\-]+$` / `<= 128`.
8. **Invalid Category / Section Enum**: Create `/clickEvents/evt_bad_enum` with `category: "arbitrary"` or `section: "unknown"`.
9. **Resource Exhaustion (Oversized Label)**: Create `/clickCounters/btn__x` with a 5,000-character `label`.
10. **Unauthorized Analytics Scraping**: Unauthenticated or non-admin user calls `list` or `get` on `/clickCounters` or `/clickEvents`.
11. **Unverified Admin Email Spoof**: Authenticated user with `email: "lekien418@gmail.com"` and `email_verified: false` attempts to `list` `/clickCounters`.
12. **Self-Assigned Admin Escalation & Event Tampering**: Non-admin user attempts to `create` `/admins/{theirUid}` with `role: "admin"`, or attempts to `update` an existing `/clickEvents/{eventId}`.
