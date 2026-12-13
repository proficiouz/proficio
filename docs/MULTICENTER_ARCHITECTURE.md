# Proficio Multi-Center Architecture

> Stub created in Phase 0 (`feat/multicenter-phase-0-hotfixes-domain`), filled
> progressively per phase; final form in Phase 5 (§9.4).
> Companion: `MULTICENTER_REPORT.md` (fact-finding), `MULTICENTER_HUMAN_TASKS.md`.

## Target (locked decisions D1–D6, defaults A1–A9)

One deployment, one codebase, one Postgres database, one domain
(`https://proficio.uz`, API `https://api.proficio.uz`), one login page.
Every person has a globally unique `username` (email optional) and belongs to
exactly one Center (`User.centerId`), except `super_admin`
(`centerId = NULL`, platform owner, acts on a center via `X-Acting-Center`).
Existing tests/mock exams/videos/articles become a platform library
(`centerId = NULL`, readable by all centers, writable only by the platform).
Public self-registration is removed (Phase 3); centers hand out accounts.

Isolation invariants I1–I12 are defined in the execution prompt §3 and become
automated tests in Phase 2 (§11). Enforcement layers planned: tenant context
from the DB-loaded user only → Prisma extension (fail-closed) → explicit
service checks → DB triggers/CHECKs → Postgres RLS (Phase 5) → isolation tests.

## Phase 0 — what landed

- Security hotfixes H-1..H-8 (single-tenant problems, backward compatible):
  Telegram menu role enforcement, test-audio/getOne visibility, leaderboard
  authentication, video stream-token user re-check + thumbnail auth via the
  `/api/backend` proxy, inactive teacher/gallery media 404, mock audio-play
  ownership denial, caller-scoped Telegram link-token cleanup (+ daily cron purge).
- Domain consolidation (code/config only): canonical defaults in
  `backend/src/mail/mail.config.ts`, `backend/.env.example`, `docker-compose*.yml`,
  `frontend/next.config.ts`, `.github/workflows/deploy.yml`. Legacy
  `*.trqsh.uz` hosts stay accepted during transition. No env vars renamed,
  nothing deployed (human tasks H1–H6 gate the merge).
- Scaffolding: this doc, `MULTICENTER_HUMAN_TASKS.md`, and `backend/src/tenancy/`
  (empty module; the tenant core is implemented in Phase 2).

### Media-loading findings (Phase 0, §4.2.1)

- Web `<audio>`/`<img>` for exam media goes through `/api/backend/*`, where the
  Next proxy injects `Authorization: Bearer` from the httpOnly `pf_at` cookie
  (and refreshes once on 401). Authenticated media endpoints work for web.
- pf-tauri does **not** rely on unauthenticated media URLs: `fetchAuthenticatedMedia`
  (`pf-tauri/src/lib/media.ts`) fetches with Bearer (+ one refresh retry) and
  hands a `blob:` URL to `<audio>`. `@OptionalAuth` media endpoints are safe.
- pf-tauri has no video client at all (no thumbnail/stream usage).
- Discrepancy found: video `thumbnailUrl` was minted as an absolute
  `PUBLIC_URL` URL, bypassing the web proxy — requiring auth on the endpoint
  would have broken `<img>`. Fixed in Phase 0 by minting `/api/backend/...`
  proxy paths for thumbnails (see Phase 0 report).

## Phase 1 — schema and data migration

Three forward-only migrations (`20261214000000/01/02_multicenter_*`):
expand (Center table + nullable columns) → backfill (Center #1
`00000000-0000-4000-8000-000000000001`, slug `proficio`) → contract
(NOT NULL TEMP defaults, FKs `RESTRICT`, uniques/indexes, CHECKs, Setting
PK swap to surrogate `id` + `@@unique([centerId, key])`, 20 same-center
triggers via `pf_assert_same_center()`). Classification of all 41 models
lives in `backend/src/tenancy/tenancy.config.ts`; the schema-coverage
skeleton test fails CI on unclassified models.

Temporary Phase 1 behaviour (removed in Phase 2, §6.10): DB/`@default`
Center #1 on DIRECT_REQUIRED + `User.centerId`; `SettingsService` pinned to
Center #1; usernames generated from email local parts (`username.util.ts`,
register/admin-create/seeds). Email login unchanged and verified.

Documented deviation: the `Notification.userId` trigger uses `lib_ok=true`
because a notification to the platform `super_admin` (centerId NULL) must
remain insertable under broadcast-all while `Notification.centerId` is
NOT NULL. Phase 2 center-scoped audiences make this inert. See the Phase 1
report.

## Phase 2 — tenant core

`backend/src/tenancy/`: ALS tenant context (`center`/`platform`/`anonymous`/
`system`) built by `JwtAuthGuard` from the DB user only (+ validated acting
header for super_admin), bound for handlers by `TenantContextInterceptor`
(`als.run` around `next.handle()` — guard `enterWith` alone does not survive
Nest's handler invocation). `PrismaService` returns the `$extends`ed client:
every model query is auto-scoped per `tenancy.config.ts` and fails closed
without a context; system mode is the only unscoped path and every
`runAsSystem` site must match `system-scope.allowlist.ts` (static test).
Callbacks passed to `runAsSystem`/`runInCenter` MUST be `async` functions —
a bare PrismaPromise return defers execution outside `als.run` and loses
the context (verified empirically; see tenant.service.ts).

Guard also enforces suspended-center 403 **for the center's own users**
(login, refresh, every API call — invariant I10), must-change-password 403
(`@AllowMustChangePassword` on me/password/logout), and the verified-email
gate only when an email exists. **I10 exception (A7):** a `super_admin`
acting on a suspended center (`X-Acting-Center`) is *allowed* — platform
support must be able to inspect/fix a suspended tenant; the acting banner
shows the suspended state and the guard logs it. Suspension blocks users,
never the platform owner. Settings are per-center (cache keys
`${centerId}:${key}`); platform mode resolves to 409
`CENTER_CONTEXT_REQUIRED`. TEMP defaults removed (§6.10 migration +
explicit centerId at all 24 create sites the compiler enumerated).

Refinements vs the §6.3 table, all forced by working flows and covered by
tests: DERIVED library-subtree reads are NULL-scoped in platform/anonymous
modes (public demo lists, platform authoring); USER-terminal DERIVED rows
in platform mode filter to NULL-center users (super_admin's own
tokens/login events); video streaming re-checks visibility in the token
owner's context. Route tenancy for all 173 routes is classified in
`route-tenancy.manifest.ts` (route-coverage test); isolation is proven by
the env-gated real-Postgres suite (`isolation.integration.spec.ts`, 16 tests).

Resolved in the Phase 4 round (A1–A3): game rollover is per-center
(`runInCenter`, §9.1), Telegram handling is per-center (§9.2), and the
settings system-mode Center #1 fallback is removed — settings without a
center context throw (fail closed).

## Phase 3 — identity

`IdentityService` (`backend/src/auth/identity.service.ts`) is the single
owner of identity primitives: global username/email availability probes
(system-scoped, I8), Uzbek-Cyrillic transliteration username generation
(`<centerSlug>.<first><lastInitial>` + collision suffixes), and temporary
passwords (10 chars, unambiguous alphabet). Login accepts `identifier`
(username or email, case-insensitive) with the deprecated `email` alias
kept for installed pf-tauri builds; a per-identifier+IP in-memory failure
limiter (10/15min, identical for unknown identifiers) sits beside the
per-IP throttle. `toPublicUser` carries username, mustChangePassword,
center {id,name,slug,logoUrl} and per-user emailVerificationRequired
(requires an unverified email to exist).

Public registration is deleted (endpoint, DTO, page, form, Next route,
links). Staff provision accounts: `POST /users` (optional email/username/
password; generated temporary password returned once; teacher limited to
own-group students and linked parents; `provisionStudentProfile` shared),
`POST /users/:id/reset-password`, staff parent↔student linking endpoints,
and `POST /users/bulk` (dry-run per-row report first, all-or-nothing
commit, parentKey siblings share one parent account, groups resolved or
created by name inside the caller's center). Frontend: identifier login,
forced `/change-password` page with api-client 403 interception
(EmailGate excludes that route to avoid redirect loops), and the user
dialog (auto-previewed username, generated password + regenerate,
optional email, parent student picker).

Known limits: the login limiter is in-memory (single-process backend;
shared store needed when scaling out); the deprecated `email` login alias
retires with old pf-tauri builds (§10, separate repo/PR after this merges).

## Phase 4 — platform console, acting mode, onboarding, branding

Branch `feat/multicenter-phase-4-console`. Domain mode is **interim**
(production on `*.trqsh.uz` until the human says CUTOVER; see
`DOMAIN_CUTOVER.md`) — every public host comes from env, and printed
credentials use the configured `NEXT_PUBLIC_WEB_URL`.

- **CentersModule** (`backend/src/centers/`): platform-only list (search,
  status, per-role counts via the allowlisted `centers-aggregate-stats`
  aggregate), create (slugify/reserved-slug rules, default settings rows,
  first admin `<slug>.admin` with a one-time temporary password, atomic
  rollback on failure), get/patch (slug immutable), suspend/resume, admin
  create/list/reset, slug-preview, plus own-center `me` endpoints.
  Platform routes assert **platform mode** in-service (an acting
  super_admin gets 409, never manages centers from inside acting mode).
- **Acting mode**: `POST/DELETE /api/platform/act-as` verify the caller via
  the backend (`/auth/me` + `/centers/:id`), then set/clear httpOnly
  `pf_ac`; the `/api/backend` proxy forwards it as `X-Acting-Center`
  (client-supplied header is stripped) and the guard validates
  super_admin-only per request. Banner shows the acting center (suspended
  badge included — acting on a suspended center is allowed support
  access, logged by the guard); enter/exit clear the TanStack cache and
  hard-navigate. `AuditLog.viaPlatform` marks rows written while acting.
- **Console pages**: `/platform/centers` + `/[id]` (edit, lifecycle,
  admins), super_admin dashboard shows the centers overview in platform
  mode and the tenant dashboard when acting; tenant nav is hidden for
  platform-idle super_admin (desktop + mobile).
- **Onboarding**: `/setup` wizard (info → defaults → teachers → first
  group → students), every step skippable, gated for center admins by
  `SetupGate` while `setupCompletedAt` is null.
- **Credentials sheet**: create/bulk/reset results render once
  (print cards via `@media print`, CSV download, login URL from env) —
  passwords are server-generated and never persisted. `UserFormDialog`
  no longer generates passwords client-side. Bulk import dialog does
  CSV paste/file → local parse → dry-run per-row errors → commit.
- **Branding**: sidebar/topbar/post-login title use the acting/own center
  name; certificates print the attempt center's name; the Telegram link
  message and transactional mail bodies show the center name (platform
  brand header/footer unchanged).

Deliberately not in this round: Postgres RLS (§9.3, human task H8),
`/api/revalidate` backend-verification hardening and the two orphan-file
cleanups (§9.4), per-center storage accounting, center logo upload (A8
stretch), and all pf-tauri changes (§10).

## Open items carried forward

- `recordAudioPlay` play counting is resolved for the omitted-`attemptId`
  bypass (Phase 4 round A4); the increment itself remains read-modify-write
  (race) — a later hardening candidate.
- Video stream tokens re-check user existence/`isActive` only (Phase 0 scope);
  purchase/access re-validation at stream time is a later candidate.
- Editing a platform-library exam while students are mid-attempt: known risk,
  not solved (prompt §6.6).
