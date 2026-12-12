# Phase 1 Report — Schema and Data Migration

Branch: `feat/multicenter-phase-1-schema-migration` (based on Phase 0 branch) · 2026-12-12
Prompt §5/§14. No push/merge; `main` untouched. Migrations are forward-only and
unmerged — nothing has been applied to any shared/production database.

## 1. Done (mapped to prompt §5)

- **§5.1** `CenterStatus` enum + `Center` model (slug unique, immutable by
  convention; DB CHECK `^[a-z0-9]{3,12}$`), UUID string ids like the rest of
  the schema.
- **§5.2** Classification per Appendix A.1 (40 existing models + `Center`):
  DIRECT_REQUIRED ×15, USER ×1, LIBRARY_NULLABLE ×4, LOG_NULLABLE ×2,
  PLATFORM_ONLY ×2 (no column), DERIVED ×16 (no column). `@@index([centerId])`
  where no prefixed index covers it, plus the §5.2 prefixed variants
  (Attendance, Payment, PointsLog, TestAttempt/MockAttempt, Notification,
  StudentProfile, User). Setting unique covers its centerId lookups.
- **§5.3** `User.centerId` nullable, `username @unique`, `email` optional,
  `mustChangePassword`; CHECKs in SQL: super_admin ⇔ NULL center, username
  format, `isDemo` only on library (`Test`, `MockExam`).
- **§5.4** `Setting`: surrogate `id` PK + `@@unique([centerId, key])`; all
  service/seed queries adapted to `centerId_key` (§5.7 temp constant).
- **§5.5** Generic `pf_assert_same_center()` + 20 triggers (Appendix A.2),
  `BEFORE INSERT OR UPDATE OF fk, centerId`, ERRCODE 23514. One documented
  exception below.
- **§5.6** Three atomic migrations (`add_columns` → `backfill` →
  `constraints`); backfill in the specified order with a fail-closed
  verification DO block (NULL centers/usernames, duplicate usernames).
- **§5.7** TEMP defaults (`@default("00000000-...001")` + DB defaults,
  `// TEMP-PHASE1` comments) so existing creates keep working; seeds explicit
  (platform super_admin `centerId: null` + `platform.<local>`; demo users
  Center #1); app username generation from email local part with collision
  suffixes (`src/common/username.util.ts`, used by register + admin create);
  email login unchanged.
- **§5.8** `migration-upgrade` CI job + `backend/test/fixtures/legacy-data.sql`
  + `migration-upgrade-assertions.sql` (counts preserved, no forbidden NULLs,
  library still NULL, Center #1 settings incl. preserved `monthlyFee`,
  username dedupe `proficio.ali`/`proficio.ali2`, cross-center raw INSERT
  rejected by trigger, legacy email login after upgrade). The job's steps were
  executed locally against throwaway DBs before committing (see §5).
- **§5.9** Schema-coverage skeleton: `tenancy.config.ts` + DMMF-free skeleton
  spec (see Discrepancies). Duration measured (see §5).

## 2. Not done / deferred

- Username login, optional-email flows, registration removal — Phase 3 (§7), by design.
- Tenant context/Prisma extension, removal of TEMP defaults, route manifest,
  DMMF upgrade of the coverage test — Phase 2 (§6, §11.2/11.3).
- GitHub CI run of the new job — pending PR (local simulation passed; YAML validated).

## 3. Discrepancies

1. **Setting backfill mechanics:** prompt's insert-copy-then-delete would
   violate the still-current `key` PK before the step-3 PK swap (caught by
   the upgrade test, error 23505). Implemented as in-place UPDATE
   (centerId + fresh uuid per row) — identical end state.
2. **Notification trigger `lib_ok`:** Appendix A.2 says `lib=no`, but
   `Notification.centerId` is NOT NULL while `super_admin`'s is NULL, so
   broadcast-all (includes super_admin, single `createMany`) could never
   insert. Smoke proved it (2 failures). `lib_ok=true` for this trigger only
   (NULL-center parent ⇒ super_admin per CHECK). Phase 2 center-scoped
   audiences make it inert. Needs human confirmation with H7.
3. **Index tuning (§5.2 licence):** plain `@@index([centerId])` skipped where
   a `[centerId, …]` index (or Setting's unique) already prefixes with
   centerId — avoids duplicate indexes on hot tables.
4. **Coverage parser:** `@prisma/internals` is not installed; adding it in
   Phase 1 would need a new devDependency. Skeleton uses a brace-aware
   parser; Phase 2 (§11.2) upgrades to DMMF.
5. **Username suffix collisions:** the specified row_number scheme can clash
   with a natural `…2` username. The verification DO block then fails the
   migration closed (safe, but deploy-blocking) — H5 restore-test on real
   data will surface occurrences; Phase 3 generator re-checks availability.

## 4. Assumptions to confirm (A1–A9)

Unchanged and still unconfirmed (H7 gates Phase 2). Phase 1 implemented A4
(Center #1 id/slug/name) and A9 (isDemo check) as written. No new assumptions
beyond Discrepancy 2.

## 5. Checks (§11.1)

Local throwaway-DB simulations (all dropped afterwards, migrations dir verified intact):

- Fresh DB: all 22 migrations deploy clean, Center #1 present (~2s).
- Legacy upgrade: deploy to `20261213000000_drop_user_phone` → fixture →
  multicenter deploy (~1.8s) → assertions **passed** → legacy
  `admin@legacy.test` login by email **200 with token**.
- 100k synthetic: 98,001 tenant rows (2,000 students/profiles; 40k attendance,
  24k payments, 20k points, 10k attempts) → upgrade `migrate deploy` **5.1s**
  end-to-end on local Postgres. Prod hardware will differ; order of magnitude
  is seconds, not minutes — still take the H5 backup/window seriously.
- Drift: `prisma migrate diff --from-migrations … --to-schema-datamodel …`
  → **No difference detected** (exit 0; CHECKs/triggers correctly ignored).
- Backend: `npm test` **185 passed** (176 Phase 0 + 4 username-util + 5
  schema-coverage; auth spec mock extended for the new in-tx username check),
  `npm run build` ✓, `tsc --noEmit` clean.
- Smoke on fresh Phase-1-schema DB (migrate → new seeds → CI demo seed →
  built app): **158 passed, 0 failed** (this caught Discrepancy 2).
- Frontend: untouched by Phase 1 — lint 0 errors (18 pre-existing warnings),
  tests 52 ✓ (build passed in Phase 0 on identical frontend code).
- CI: `ci.yml` YAML parses; `migration-upgrade` job steps simulated locally
  as above — GitHub run pending PR.

## 6. Risks / human tasks

- **H5 first:** restore prod backup to a copy, run these migrations, inspect
  counts/duplicates (esp. Discrepancy 5), measure duration there.
- **H6:** merge timing/maintenance window; merging deploys automatically.
- Same-center triggers now also guard runtime writes: any Phase-1-era code
  path writing cross-center rows (none found; smoke covers main flows) will
  fail loudly with 23514 instead of silently corrupting — intended.
- `Group.teacherId` pointing at a NULL-center user (super_admin) now fails
  at DB level; product flows assign teachers, Phase 2 formalises this.

## 7. Files touched

Schema + 3 migrations; `tenancy.config.ts` + coverage skeleton;
`username.util.ts` (+ spec); settings service; auth/users create + guard
email nullability; telegram-menu email null-safety; seeds; auth spec mock;
`test/fixtures/legacy-data.sql` + assertions; `ci.yml` (new job); docs.

## 8. Next phase readiness

Phase 2 needs: GO PHASE 2, H7 (confirm A1–A9 incl. Discrepancy 2), and H5/H6
completed before Phase 0+1 merge/deploy. Prisma is 5.22 — §6.2/6.3 design
notes (extendedWhereUnique availability) apply as written.

STOP — awaiting GO PHASE 2
