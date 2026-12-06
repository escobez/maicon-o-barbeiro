# Security Specification — Barbearia Maicon Douglas

## 1. Data Invariants
1. **Strict PII Isolation**: `/bookings/{bookingId}` holds customer names, phone numbers, birth dates, and notes. No unauthenticated or non-admin user may ever `get` or `list` `/bookings`.
2. **Public Availability Without PII**: `/slots/{slotId}` stores only `date`, `time`, `kind`, optional `bookingId`, optional `reason`, and `createdAt`. Document IDs follow `YYYY-MM-DD_HH-mm` so duplicate reservations fail atomically.
3. **Atomic Pairing (`existsAfter`)**: A public booking creation MUST create `/bookings/{bookingId}` AND `/slots/{primarySlotId}` in the same atomic batch, preventing orphaned slot locks or phantom bookings.
4. **Immutable Temporal & Identity Fields**: `createdAt` must equal `request.time` on creation and never change on update. `updatedAt` must equal `request.time` on update.
5. **Verified Admin Gate**: Only authenticated users with `request.auth.token.email_verified == true` who match the bootstrapped admin email (`chrisawsamz2026@gmail.com`) or exist in `/admins/{uid}` may read/modify bookings, unblock/block slots, or edit `/shopConfig/main`.
6. **Strict Schema & Bounds**: Every string has bounded `.size()`, every array has bounded `.size()` and index-0 type check, every document enforces `keys().hasAll(...)` and `keys().hasOnly(...)`, and every path ID validates `isValidId()`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **PII Scrape**: Unauthenticated `list` on `/bookings` → DENIED.
2. **PII Direct Read**: Signed-in non-admin `get` on `/bookings/bk_123` → DENIED.
3. **Email Spoofing**: Signed-in user with `email == 'chrisawsamz2026@gmail.com'` and `email_verified == false` reading `/bookings` → DENIED.
4. **Shadow Field Injection**: Public `create` on `/bookings/bk_shadow` with extra key `{ isVip: true }` → DENIED.
5. **Orphaned Booking**: Public `create` on `/bookings/bk_orphan` without creating `/slots/{primarySlotId}` in the same batch → DENIED.
6. **Orphaned Slot Lock**: Public `create` on `/slots/2026-12-08_11-00` with `kind: 'booking'` without creating `/bookings/{bookingId}` in the same batch → DENIED.
7. **Unauthorized Blockout**: Public `create` on `/slots/2026-12-08_11-00` with `kind: 'blocked'` → DENIED.
8. **Double-Booking Overwrite**: Public `update` on existing `/slots/2026-12-08_11-00` → DENIED.
9. **Backdated Timestamp**: Public `create` on `/bookings/bk_time` with client-supplied `createdAt != request.time` → DENIED.
10. **Status Bypass on Create**: Public `create` on `/bookings/bk_done` with `status: 'completed'` → DENIED.
11. **Resource Poisoning (Oversized Notes/ID)**: Public `create` with 10KB `notes` or invalid path ID `../evil` → DENIED.
12. **Self-Assigned Admin Privilege**: Non-admin `create` on `/admins/{myUid}` with `{ role: 'admin' }` → DENIED.
