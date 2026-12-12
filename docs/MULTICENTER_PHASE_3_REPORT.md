# Phase 3 Report — Identity (Username Login, Optional Email)

Branch: `feat/multicenter-phase-3-identity` (based on Phase 2 branch) · 2026-12-13
Prompt §7/§14. No push/merge. pf-tauri untouched (§10 ships separately after
this merges; backend keeps the deprecated `email` alias for installed builds).

## 1. Done (mapped to prompt §7)

- **§7.1** `IdentityService` (`src/auth/identity.service.ts`): `normalizeIdentifier`,
  `assertUsernameAvailable` / `assertEmailAvailable` (both global,
  system-scoped probes; duplicated auth/users helpers deleted),
  `generateUsername(centerSlug, fullName)` with Uzbek Cyrillic transliteration
  (ў→o, қ→q, ғ→g, ҳ→h, ш→sh, ч→ch, ё→yo, ю→yu, я→ya, ж→j, х→x, ц→s, ъ/ь→'',
  applied BEFORE NFD decomposition which would destroy ў/ғ), collision
  suffixes, `generateTemporaryPassword()` (10 chars, unambiguous alphabet,
  ≥1 letter + digit). Unit-tested (transliteration, generation, availability, passwords).
- **§7.2** Login: `identifier` (username or email by `@` presence) + password,
  deprecated `email` alias kept working server-side; dummy-hash timing and
  generic `INVALID_CREDENTIALS` preserved (message now "Login yoki parol
  noto'g'ri"); suspended center 403; per-(identifier-hash, IP) limiter
  10 failures/15min in-memory, identical for unknown identifiers, 429
  `LOGIN_RATE_LIMITED`, cleared on success, no permanent locks.
  `toPublicUser` adds `username`, `mustChangePassword`, `center
  {id,name,slug,logoUrl:null}`, `emailVerificationRequired` (per-user: only
  when an unverified email exists); `email` may be null. Frontend
  `PublicUser`/`MeUser` updated accordingly.
- **§7.3** Registration removed: `POST /auth/register`, `RegisterDto`,
  `registerInternal`, `register-form.tsx`, `/register` page,
  `/api/auth/register` route, `/register` in `AUTH_PAGES`, and every
  `/register` link (marketing CTAs/footer/hero/demo now point to `/login`;
  login footer shows the center-provides-account note). Login page text:
  "Login va parolni markazingiz beradi" (+ en). Student bootstrap extracted
  to `UsersService.provisionStudentProfile` (profile + points log, approved,
  used by create and bulk).
- **§7.4** Optional email: `CreateUserDto` email/username/password optional;
  creation returns `{user, credentials:{username, temporaryPassword|null}}`
  (password shown once, only when generated); new staff-created users get
  `mustChangePassword=true` and approved student profiles. `emailCoverage`
  real `missing` count + `email:null` filter (done in Phase 2, verified).
  EmailGate only fires on per-user `emailVerificationRequired`; news opt-in
  still requires a verified email (unchanged backend rule); mail audiences
  unchanged. Forgot-password accepts `{identifier}` (email alias kept),
  issues only for verified-email active non-suspended accounts, always
  `{sent:true}`. `AUTH_REQUIRE_VERIFIED_EMAIL` example default now false (A6).
- **§7.5** Staff endpoints: `POST /users/:id/reset-password` (admin: any
  non-admin + other admins except self; teacher: own students + their
  parents; generates temp, forces change, revokes refresh tokens, audits,
  returns credentials once), `POST/DELETE /users/:parentId/children[/:studentId]`
  (teacher must view the student), `POST /auth/link-child` stays center-
  confined via the extension (foreign code 404), `POST /users` gates per
  Appendix C (teacher: student with managed group / parent linked to a
  viewable student; center admin may create admins, audited — A2),
  `POST /users/bulk` (≤500 rows, dry-run per-row errors, all-or-nothing tx,
  parentKey siblings share one parent, existing center parents reused by
  username, groups by name with optional creation, credentials returned).
- **§7.6** Frontend: login form `identifier` field (no email regex),
  `/api/auth/login` forwards `{identifier,password}` (email fallback),
  forced-change page `/change-password` + form, api-client intercepts
  403 `PASSWORD_CHANGE_REQUIRED` → localized redirect via next-intl
  `getPathname`, EmailGate excludes `/change-password` (loop prevention),
  `UserFormDialog` (auto-previewed editable username from center slug,
  optional email, generated password with regenerate, role options per
  creator incl. admin-creates-admin, parent student picker).
- **§11.7** Smoke/seeds: smoke AUTH rewritten (register 404, provisioning
  without email/password, temp-login → mustChange gate → change → reset →
  refresh-revoked flow, username login, bulk dry-run+commit with shared
  parent); seeds log usernames; `seed-init` accepts
  `SEED_SUPER_ADMIN_USERNAME` with optional email (username-keyed lookup);
  `clean-demos` deletes only `centerId IS NULL` demo rows.

## 2. Not done / deferred

- pf-tauri client changes (§10) — separate repo/PR after Phase 3 merges;
  server-side `email` alias keeps installed builds working until retired.
- Credentials sheet (print/CSV) and bulk-import UI — Phase 4 (§8.5). The
  Phase 3 dialog shows the generated password in-field instead.
- Center logo upload (A8 stretch) — `logoUrl` is null until Phase 4.

## 3. Discrepancies / design decisions

1. **mustChangePassword lifecycle completed:** `changePassword` and email
   `resetPassword` now clear the flag (previously nothing cleared it —
   forced-change users would have locked forever); admin-set passwords via
   `PATCH /users/:id` set it. Found during implementation.
2. **GLOBAL findUnique conflict:** `Center.findUnique{id}` in center mode
   collided with the tenant `{id}` filter (Prisma validator rejects AND
   form). `withWhere` now dedupes equal-valued same-key filters (Phase 2
   unit test updated). Found via staff-provisioning 500.
3. **Bulk/reset response shapes** (prompt leaves them open): reset returns
   `{credentials:{username,temporaryPassword}}` like create; bulk returns
   `{dryRun, valid, errors:[{index,message}], created, credentials}` —
   dry-run previews `created` with null ids; commit errors throw
   `BULK_VALIDATION_FAILED` 400 before any write (all-or-nothing).
4. **Teacher bulk group creation:** with `createMissingGroups`, a teacher's
   new group is created with `teacherId=actor` (becomes their group);
   without the flag it's a per-row error.
5. **Parent reuse in bulk:** an existing center parent is reused when the
   generated/explicit username matches their account; the same username in
   another center/role is a per-row error (covered by the global probe).
6. **Smoke TZ fix:** dashboard check used UTC `today` while the server day
   is Asia/Tashkent — diverged late-evening. Smoke now computes the
   Tashkent date (pre-existing flake, unrelated to Phase 3 logic).
7. **`AuthUser.email` remains `string`** (`''` fallback in guard): widening
   it is cosmetic churn; the DB/provider now emit nulls correctly through
   `toPublicUser`. Flagged for a later cleanup.
8. **`username.util` retained seed-only** (seeds derive demo usernames from
   emails); no `src/` module imports it anymore (static-guard unaffected).

## 4. Assumptions to confirm (A1–A9)

Unchanged (H7). Implemented as written: A2 (admins create admins), A3
(username format — transliteration superset incl. щ→shch), A5 (temp
passwords), A6 (env example default false; code default was already false).

## 5. Checks (§11.1)

- Backend: `npm test` **247 passed** (+16 integration skipped locally
  without env), `tsc --noEmit` clean, build ✓.
- Integration (env set): **16/16 passed** (legacy email logins still work).
- Smoke on fresh DB (migrate → seeds → new provisioning flows): **171 passed, 0 failed**.
- Frontend: lint **0 errors** (16 warnings; was 18 at baseline — register
  form gone), tests 52 ✓, build ✓ (one worker crash on first attempt,
  clean on retry; stale `.next` types for deleted register routes cleared).
- Route manifest: 176 routes (register removed, +bulk/reset/children×2),
  coverage test green.

## 6. Risks / human tasks

- Installed pf-tauri builds keep working via the `email` alias — retire the
  alias only after §10 ships and installs rotate (tracked in architecture doc).
- Login limiter is per-process in-memory (documented §7.2): correct for the
  current single-process deployment; multi-instance needs a shared store.
- Bulk import with `createMissingGroups` can create many groups in one tx —
  bounded by the 500-row cap and the 10/min throttle.
- H5/H6 still gate merging Phases 0–3; H7 confirms A1–A9 + §3 items.

## 7. Files touched

Backend: identity service (+spec), auth service/controller/module/DTO/spec,
users service/controller/module/DTOs, tenancy allowlist/manifest/coverage,
extension withWhere dedupe, seeds (seed/seed-init/clean-demos), smoke script,
`.env.example`. Frontend: login/forgot forms, change-password page+form,
api-client, types, use-users/use-email-auth hooks, user-form-dialog,
staff-view, proxy, email-gate, register deletions + link retargeting,
messages uz/en. Docs: this report + architecture. No new dependencies.

## 8. Next phase readiness

Phase 4 needs GO PHASE 4 + H7. The backend already exposes everything the
console needs except the CentersModule endpoints themselves (§8.1) and the
`AuditLog.viaPlatform` column (§8.2) — both Phase 4.

STOP — awaiting GO PHASE 4
