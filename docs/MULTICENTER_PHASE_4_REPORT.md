# Phase 4 Report — Platform Console, Acting Mode, Onboarding, Branding

Branch: `feat/multicenter-phase-4-console` · Base: `main` @ `57c8e6f` (Phases 0–3 merged, PRs #25–#28)
Pre-round audit: `docs/MULTICENTER_GAP_REPORT.md`. Scope ordered by the human:
domain correction first, then A0 checks, A live-risk fixes, B Phase 4, C tests, D docs.

## 1. Done

- **Domain correction (first commit)**: interim `*.trqsh.uz` hosts are the live defaults
  (compose, `.env.example`, nginx `server_name`, backend mail defaults); `proficio.uz`
  values are commented CUTOVER targets; CORS keeps both sets; hosts are env-only
  (incl. new frontend `NEXT_PUBLIC_WEB_URL`); `docs/DOMAIN_CUTOVER.md` runbook added;
  H1–H4 reframed as cutover tasks, H5 backup optional.
- **A0 baseline re-run on main HEAD** (domain commit): backend unit 247 passed/16 skipped,
  with integration env 263/263, backend build OK, smoke 171/171, frontend lint 0 errors
  (16 pre-existing warnings), frontend tests 52/52, frontend build OK.
- **A1** Game rollover per-center (§9.1): system scope enumerates active centers only;
  each center rolls in `runInCenter` with its own `initialPoints` and timezone period;
  suspended skipped; failures isolated per center/student. New `game.service.spec`.
- **A2** Telegram (§9.2): system scope only resolves chat/token→user; handling runs in
  `runInCenter(user.centerId)` (suspended refused); `today/debtors` refuse without a
  center context instead of aggregating all centers.
- **A3** `TEMP_SYSTEM_CENTER_ID` removed: settings without a center context throw
  `TenantContextMissingError` (platform 409 unchanged); dead `SettingsService`
  injection removed from `AuthService`.
- **A4** H-7: mock audio endpoint calls `recordAudioPlay` for every authenticated user —
  non-staff without `attemptId` gets 403; staff preview and anonymous demo unchanged.
- **A5** Video/mock `confirmPurchase` + mock `rejectPurchase` require buyer
  `role = student` (403 `NOT_A_STUDENT`); unit specs added for both services.
- **A6** Notification trigger reverted to A.2 (`lib=false`, new migration `…0004`).
  Evidence: every `Notification.create` path was audited — center-mode audiences are
  extension-scoped (NULL-center super_admin excluded), platform throws pre-insert,
  system mode skips center-less recipients; no flow needs the exception. Verified on
  Postgres 17 (same-center OK; super_admin and cross-center rejected).
- **A7** Acting on a suspended center is explicitly allowed for `super_admin` (support),
  logged by the guard, badged in the banner; I10 wording corrected in architecture docs.
- **B (§8.1–8.8)**: `CentersModule` (list/create/get/patch/suspend/resume/admins incl.
  `<slug>.admin` first admin with default settings in one tx, slug rules + reserved list,
  slug-preview, `/centers/me` + complete-setup), `AuditLog.viaPlatform` (migration `…0005`,
  auto from acting context), acting-mode UI (`pf_ac`, act-as routes verified via backend,
  proxy header, banner with suspended badge, cache-clearing enter/exit), `/platform`
  console + platform dashboard overview, `/setup` wizard, credentials sheet (print/CSV,
  env login URL) wired into user create/reset/bulk/center-admin flows, bulk-import UI
  (CSV parse → dry-run → commit), teacher create-student/parent in group detail,
  branding (sidebar/topbar/title/certificates/telegram/mail), `proxy.ts`/`nav.ts` gates,
  video/mock delete → admin on own rows, `cloneExam` author check.
- **C**: isolation suite extended 16 → 24 integration tests (CSV exports, game roster,
  per-center rollover incl. suspended skip, mail audience, broadcast confinement,
  Telegram menu scoping, `$transaction` scoping, platform-console end-to-end);
  groups foreign-id assertion tightened to strict 404.
- **D**: this report, refreshed `MULTICENTER_HUMAN_TASKS.md` (Phases 0–3 merged status,
  H1–H10), Phase 4 section in `MULTICENTER_ARCHITECTURE.md`.

## 2. Not done / deferred

- **RLS (§9.3)** and **pf-tauri (§10)** — explicitly out of this round (human tasks H8/H10).
- **§9.4 hardening leftovers**: `/api/revalidate` still trusts the unsigned `pf_role`
  cookie; attempt-deletion speaking-audio cleanup and staged-media expiry unlink unfixed;
  no per-center storage accounting/quota or `centers/<id>/` upload prefix.
- **A8 center logo upload** (stretch) not implemented; `logoUrl` remains null.
- Center-create atomicity uses a compensating delete if the settings/admin transaction
  fails (center row is created first in platform mode, then populated in `runInCenter`).

## 3. Discrepancies

- Local dev DB `education_center` is drifted (pre-multicenter; `migrate deploy` fails at
  `20261212000000_email_only_auth`, `Setting.id` missing). All runs used throwaway
  Postgres databases (created and dropped), matching CI. The dev DB was not repaired.
- Notification `lib_ok=true` (Phase 1 discrepancy) proven inert and reverted (A6 above);
  schema-coverage test and upgrade assertions updated to the strict definition.
- Phase 2 carried deviations remain: DERIVED platform/anonymous relaxation, schema
  test uses a text parser instead of Prisma DMMF.

## 4. Assumptions to confirm

- A1–A9 as implemented in Phases 1–3 stand (A8 logo stretch open). Interim `MAIL_FROM`
  default `no-reply@proficio.trqsh.uz` per `docs/aws-ses-email-plan.md` (SES-verified
  identity today) — confirm at cutover (H2). Acting-on-suspended allowed (A7) per human
  instruction this round.

## 5. Checks (final code, throwaway Postgres 17)

- Backend `npm test` (with `TENANCY_INTEGRATION_DB_URL`): **295 passed** (36 files),
  incl. isolation suite 24/24. Backend build OK.
- Smoke (`test:smoke` against built app + seeded throwaway DB): **171 passed, 0 failed**.
- Frontend: lint 0 errors (16 pre-existing warnings), tests **52/52**, build OK
  (new `/platform/*`, `/setup`, `/api/platform/act-as` routes included).
- Fresh `prisma migrate deploy` incl. migrations `…0004`/`…0005` verified on throwaway
  DBs; the CI `migration-upgrade` job (legacy fixture) runs on the PR.

## 6. Risks / human tasks

Merge auto-deploys (H6): decide the window; migrations `…0004`/`…0005` apply at deploy.
Remaining human tasks H1–H10 in `MULTICENTER_HUMAN_TASKS.md` (cutover H1–H4, optional
backup H5, merge timing H6, assumptions H7, future RLS H8, Center #1 verify H9, pf-tauri H10).

## 7. Files/areas touched

Backend: `centers/` (new), `tenancy/` (manifest/guards/tests), `game/`, `telegram/`,
`settings/`, `auth/`, `mail/`, `tests/`+`mock/` certificates & gates, `videos/`, `audit/`,
prisma migrations `…0004`/`…0005`. Frontend: `app/api/platform/act-as`, backend proxy,
`proxy.ts`, `lib/nav+config+auth+types`, `hooks/use-centers+use-acting-center`,
`components/platform|setup|users|app|dashboard|groups|staff|students`, messages uz/en.
Docs: gap report, domain cutover, human tasks, architecture, this report.

## 8. Next phase readiness

Phase 5 (RLS behind `RLS_MODE` after H8 DB roles, `/api/revalidate` hardening, orphan-file
cleanups, storage accounting) and the pf-tauri round (§10) remain. Need: human merge
decision for this branch, then `GO PHASE 5` (and/or pf-tauri) when ready.

STOP — awaiting GO PHASE 5.
