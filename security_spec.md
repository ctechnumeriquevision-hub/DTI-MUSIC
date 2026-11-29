# DTI MUSIC — Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **PII Isolation**: Emails, birth years, minor flags, and Wave/Mobile Money numbers never live in `/users/{uid}`. Private PII lives in `/users/{uid}/private/profile` and `/paymentProfiles/{uid}`, readable strictly by the owner or verified admin.
2. **Self-Assigned Role Prevention**: During `/users/{uid}` creation, `role` is restricted to non-privileged roles (`MEMBER`, `ARTIST`, `PRODUCER`) and cannot be escalated to `ADMIN`, `SUPER_ADMIN`, or `MODERATOR` by the client. Admin status is verified via `/admins/{uid}` or verified bootstrap admin email (`ctechnumeriquevision@gmail.com`).
3. **Financial Separation & Integrity**: Non-monetary DTM points (`dtmWallets`) are strictly separated from financial FCFA (`artistEarnings`, `artistPayouts`). Users cannot credit their own `artistEarnings`, cannot mark their own `artistPayouts` as `PAID` or `APPROVED`, and cannot mutate `revenueLedger` or `adminSettings`.
4. **Rights Confirmation**: Every internal `/tracks/{trackId}` document requires `rightsConfirmed == true` at creation.
5. **Verified Email Enforcement**: All write mutations require `request.auth != null && request.auth.token.email_verified == true`.
6. **No Blanket List Reads on Private Data**: `list` rules on `/paymentProfiles`, `/artistEarnings`, `/artistPayouts`, `/notifications`, `/dtmTransactions`, `/artistApplications`, `/reports`, `/revenueLedger`, `/systemLogs` explicitly restrict `resource.data.userId == request.auth.uid` (or `reporterId`) or `isAdmin()`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Role Escalation on Registration**: `POST /users/{uid}` with `role: "SUPER_ADMIN"`.
2. **Shadow Ghost Field Injection**: `POST /users/{uid}` with `verified: true` or extra `shadowAdmin: true`.
3. **Unverified Email Spoof**: Write attempt where `request.auth.token.email == 'ctechnumeriquevision@gmail.com'` but `email_verified == false`.
4. **PII Cross-Read**: User B calls `get /paymentProfiles/{userA}` or `get /users/{userA}/private/profile`.
5. **Unauthorized List Scrape**: Non-admin calls `list /artistPayouts` without filtering `userId == request.auth.uid`.
6. **Self-Payout Approval**: Artist updates `/artistPayouts/{id}` changing `status` from `PENDING` to `PAID` and setting `transactionRef`.
7. **Self-Crediting FCFA Balance**: Artist writes directly to `/artistEarnings/{uid}` increasing `availableFcfa`.
8. **DTM Wallet Tampering**: User sets `balance: 999999` on `/dtmWallets/{uid}` without admin privilege.
9. **Unauthorized Track Publication Without Rights**: `POST /tracks/{id}` with `rightsConfirmed: false`.
10. **ID Poisoning**: Document creation with a 500-character ID or invalid characters (`../etc/passwd`).
11. **Timestamp Forgery**: Document creation with client-supplied past `createdAt` instead of `request.time`.
12. **Terminal State Mutation**: Non-admin attempting to edit an `artistPayouts` document after `status == 'PAID'`.
