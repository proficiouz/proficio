# Phase 2 Report — Tenant Core

Branch: `feat/multicenter-phase-2-tenant-core` (based on Phase 1 branch) · 2026-12-12
Prompt §6/§14. No push/merge; `main` untouched. Deploy note: this phase must
deploy together with its `20261214000003_multicenter_drop_temp_defaults`
migration (code supplies explicit centerIds; defaults are gone).

## 1. Done (mapped to prompt §6)

- **§6.1** `tenancy.config.ts` classifications (from Phase 1) + terminal
  classes for DERIVED paths; relations verified against schema.
- **§6.2** Tenant context via `AsyncLocalStorage` (no new dependency):
  `TenantService` with `current/runInCenter/runPlatform/runAnonymous/
  runAsSystem(reason)/runWithContext/requireCenterId`. No-context throws
  `TenantContextMissingError` (500); platform-on-tenant throws
  `CenterContextRequiredError` (409 `CENTER_CONTEXT_REQUIRED`).
  `system-scope.allowlist.ts` gates every system-scope site (static test).
- **§6.3** Prisma extension in `PrismaService` (constructor returns the
  `$extends`ed client; all call sites unchanged). Per-class behaviour:
  DIRECT/USER equality scoping + create forcing/foreign-center rejection;
  LIBRARY read visibility (NULL+own / NULL-only) vs own-only writes with
  `isDemo` forced false on Test/MockExam creates; LOG scoping;
  PLATFORM_ONLY reads public, writes platform-only; GLOBAL own-center;
  DERIVED relation-path filters. Interactive transactions inherit the
  extension (verified on Prisma 5.22). Nested writes are the documented
  exception — every create site now passes `centerId` explicitly.
- **§6.4** Guard: system-scoped DB user load incl. center status/username/
  mustChangePassword; context only from DB row (+ validated acting header,
  super_admin only, nonexistent centers ignored+logged, non-super ignored+
  logged); suspended center 403 in guard + login + refresh + desktop
  exchange; `AuthUser` extended; `@AllowMustChangePassword` on
  me/password/logout; verified-email gate only when email exists.
  `RolesGuard`: acting super_admin counts as center admin.
- **§6.5** Settings per-center from context, `${centerId}:${key}` cache keys,
  platform → 409; PATCH/PUT/DELETE gates super→admin (acting passes).
- **§6.6** Library rules via extension + OptionalAuth articles list/get;
  center-only emailing of own articles; `isDemo` service rule (400
  `DEMO_LIBRARY_ONLY` in center mode) ahead of the DB CHECK; purchase
  confirmation validates the buyer is in the caller's center (video auto via
  scoped load, mock explicit). Clone-without-media unchanged (documented).
- **§6.7/§6.8 + Appendix B**: users (global email/username checks stay
  system-scoped; real `missing` coverage; verify/deactivate → admin),
  groups (scoped assertTeacher), points (foreign groupId 404, leaderboard
  auth from Phase 0), articles (OptionalAuth, own-article email rule),
  teachers/gallery writes+/all → super_admin platform-only, notifications
  (inline Prisma → service, broadcast foreign group 404), stats attendance
  export foreign group 404, tests/mock `isDemo` + present author checks,
  mail (audience/queue center-scoped; worker/cleanup/unsubscribe system),
  audit (service-owned list; admin own-center / super platform), auth
  credential lookups system-scoped with context binding after verification.
- **§6.9/§11** Test suite built: extension unit matrix (32 cases), settings
  per-center unit tests, guard context tests, schema coverage (classification,
  DERIVED path resolution, all 20 triggers), route coverage (173 routes vs
  manifest, @Public subset), static guards (allowlist both directions, raw
  SQL/`new PrismaClient` ban — zero pre-existing offenders), and the
  env-gated real-Postgres isolation integration suite (16 tests, Centers
  A/B + library, DB-layer rejections incl. insert-without-centerId).
- **§6.10** TEMP defaults removed: schema `@default`s dropped + migration
  `20261214000003_multicenter_drop_temp_defaults`; TypeScript enumerated 24
  create sites, all now explicit (context or parent-row center).
- **Smoke adapted** to the §6.7 gates (161 checks): admin settings/
  deactivate/audit, student 403s, acting-super audit/exam-delete, platform
  audit = platform events only.

## 2. Not done / deferred (by phase design)

- Per-center crons (game rollover, mail worker scoping) and Telegram
  per-update `runInCenter` — Phase 5 (§9). Phase 2 wraps them system-scoped
  (allowlisted) with settings system-fallback to Center #1.
- Registration removal, username login, optional-email creation, staff
  reset, bulk import — Phase 3 (§7). Register is TEMP system-scoped
  Center #1 provisioning until then.
- CentersModule/platform console/acting UI — Phase 4 (§8). Extension and
  guard already support the modes it needs.
- RLS — Phase 5 (§9.3).
- Schema-coverage via Prisma DMMF specifically: still parser-based (see §3.5).

## 3. Discrepancies (prompt vs reality, resolved empirically)

1. **Context propagation (3 stacked pitfalls, all reproduced then fixed):**
   guard `enterWith` does not survive Nest handler invocation →
   `TenantContextInterceptor` wraps `next.handle()` in `als.run` with the
   guard-stashed request context (RolesGuard reads the stash).
   Bare PrismaPromise callbacks escape `als.run` (execution defers until
   awaited outside the scope) → all run-callbacks are `async` functions
   (documented in TenantService). `extendedWhereUnique` rejects AND-wrapped
   wheres → tenant filters flatten when keys are disjoint (AND only on
   genuine key conflicts).
2. **DERIVED platform/anonymous refinements:** the §6.3 table's blanket
   platform-throw / anonymous-throw for DERIVED breaks platform library
   authoring (questions), super_admin login (own RefreshToken/LoginEvent),
   and anonymous demo lists (question groupBy). Implemented terminal-aware
   scoping instead (library-subtree NULL filters; USER-terminal platform
   rows filtered to NULL-center users). Covered by unit + integration tests.
3. **Notification trigger exception** (from Phase 1) carried forward;
   Phase 2 broadcast audiences are center-scoped so it is now inert.
4. **Stream token `c` claim:** Appendix B suggests embedding center id in
   the stream token; implemented equivalently (and stronger) by re-loading
   the token user and streaming in their DB-derived context, re-checking
   video visibility at stream time.
5. **Coverage parser:** `@prisma/internals` is not installed; adding it was
   not justified in Phase 1 and Phase 2 kept zero new dependencies. The
   coverage test is brace-aware parsing + relation resolution + trigger
   verification instead of DMMF — strictly weaker than §11.2's letter.
   Recommend deciding in Phase 5 whether to add the devDependency.
6. **Mock readiness/preview/clone:** Appendix B's "add assertCanAuthor"
   applied to deleteExam only. Readiness is a read-only QA check already
   gated by updateExam's ownership assert on the publish path (adding it
   broke 7 existing teacher-readiness tests); preview/clone intentionally
   operate on any *visible* exam (extension-scoped), matching documented
   product behaviour.
7. **`AuthUser.email` stayed `string`** (`''` fallback in guard) — widening
   to `string | null` is Phase 3 work (§7.2); the gate itself already checks
   the DB row's email nullability.
8. **Platform super on admin-gated routes gets 403** (RolesGuard runs before
   the extension's 409) — fail-closed either way; acting mode is the
   intended path.

## 4. Assumptions to confirm (A1–A9)

Still unconfirmed (H7). Phase 2 implemented A1 (teachers/gallery
platform-only), A9 (isDemo library-only, DB + service). New items for H7:
Discrepancies 2, 6 and the Notification exception.

## 5. Checks (§11.1)

- Backend unit: **239 passed** (31 files; 16 integration tests skip locally
  without the env var), `tsc --noEmit` clean, `nest build` ✓.
- Integration (env set, local throwaway DB): **16/16 passed**; DB dropped after.
- Smoke on fresh Phase-2 DB (migrate incl. drop-defaults → seeds → built app):
  **161 passed, 0 failed**.
- Drift: `prisma migrate diff --from-migrations … --to-schema-datamodel …`
  → **No difference detected** (exit 0).
- Frontend: untouched in Phase 2 — lint 0 errors (18 pre-existing warnings),
  tests 52 ✓, build ✓.
- CI: backend job now sets `TENANCY_INTEGRATION_DB_URL` (integration suite
  runs in the unit step); GitHub run pending PR. `ci.yml` YAML validated.

## 6. Risks / human tasks

- Deploy Phase 2 code + `000003` migration atomically (defaults are gone;
  older code would break — forward-only, rollback = restore backup).
- System-scoped Telegram menu queries remain global until Phase 5 (H-1 role
  checks still protect admin buttons); game rollover/settings system
  fallback is Center #1 until per-center crons.
- Platform-mode mock import staging (`MockStagedMedia` DIRECT) 409s by
  design in Phase 2; platform import flows should use acting mode until
  Phase 4.
- H5/H6 (backup + merge window) still gate merging Phases 0–2; H7 confirms
  A1–A9 + §3 items before Phase 3.

## 7. Files touched

New: tenancy context/service/errors/interceptor/extension/manifests/specs
(unit, coverage, route, static, integration), drop-defaults migration.
Changed: PrismaService, guard, roles guard, types/decorators, app module,
settings (service+controller+spec), auth (guard-flow wraps, controller
decorators, spec), users (service+controller), notifications (service+
controller), audit (service+controller), mail (outbox unsubscribe, token
service, controller), telegram bot, game, articles, teachers/gallery
controllers, points, stats export, tests/mock isDemo + author checks,
videos (stream context), 24 explicit-centerId create sites incl. seeds,
smoke script, ci.yml, docs. No new dependencies.

## 8. Next phase readiness

Phase 3 needs GO PHASE 3 + H7 confirmations. It can build directly on the
tenant core: IdentityService replaces username.util + duplicated asserts,
register deletion also removes the TEMP system-provision allowlist entry,
and `AuthUser.email` widens to nullable there.

STOP — awaiting GO PHASE 3
