# Phase 5 Report — RLS (shadow/enforce), Hardening, Docs, pf-tauri

Branches: `feat/multicenter-phase-5-hardening` (main repo, stacked on Phase 4) ·
`feat/multicenter-phase-5-identity` (pf-tauri repo). No RLS/pf-tauri work was done in
the Phase 4 round; this round completes §9 + §10. RLS ships **off** — flipping it is
human task H8. pf-tauri ships only after its branch is merged + released with the
correct `VITE_*` variables (H10).

## 1. Done

- **§9.1 Crons**: already per-center since Phase 4 round A1 (game rollover);
  mail outbox worker + daily cleanup system-scoped; news audience/campaign run in
  the caller's center context (Phase 2 extension). No change needed this round.
- **§9.2 Telegram**: already scoped per-center in Phase 4 round A2
  (`runInCenter` per update, today/debtors refuse without center context);
  the two-account limitation is now documented in `MULTICENTER_ARCHITECTURE.md`.
- **§9.3 RLS implemented, staged**:
  - Migration `20261214000006`: `pf_rls_config` (default `off`), pure eval + policy
    functions, ENABLE+FORCE RLS with permissive-by-default policies on all 22
    DIRECT/USER/LIBRARY/LOG tables.
  - Extension: when `RLS_MODE=shadow|enforce`, each operation runs in a transaction
    that sets transaction-local `app.center_id/app.mode/app.shadow_mode`, then
    re-dispatches once on the tx client (guard flag). Default `off` = zero
    behavior change (verified: full suite + smoke unchanged with the flag off).
  - Verified end-to-end as the unprivileged `proficio_app` role
    (`rls.integration.spec.ts`, 5 tests): login/list work under enforce, raw
    session-scoped queries filter at the DB layer, missing session settings fail
    closed, shadow stays permissive (violations logged), nested-tx rollover works.
  - **Enforce is not enabled on any real database** — that needs H8 (roles +
    connection string + config flip), in that order.
- **§9.4 Hardening**: `/api/revalidate` now verifies the caller via backend
  `GET /auth/me` (unsigned `pf_role` no longer trusted); attempt deletion unlinks
  speaking-audio files; expired unclaimed staged-media rows **and files** are purged
  by a daily cron (allowlisted `mock-staged-purge`).
- **§9.4 Docs final form**: stub notice removed; developer tenancy rules section
  (model/route classification, `runAsSystem` allowlist, per-center settings
  how-to, library/acting/RLS rules, migration discipline) and known-limitations
  list (Telegram two-account, RLS default-off, storage accounting deferred).
- **§10 pf-tauri** (sibling repo, 2 commits): identifier login
  `{identifier,password}` with the `@` gate removed; `emailVerificationRequired`
  gate replaces `emailVerified === false` (Login, OAuth callback, ReauthModal;
  Zod schema keeps the new fields and accepts `email: null`); inline
  must-change-password form before the session persists (manual + OAuth paths);
  Reauth accepts username-only accounts mid-exam. Browser/Capabilities/CSP
  allowlists accept **both** `proficio.uz` and `*.trqsh.uz` host sets;
  `session.rs` pins refresh/logout to allowlisted API origins (loopback dev
  excepted, logout to a bad origin still wipes locally); release workflow fails
  loud on missing `VITE_WEB_URL`. Frozen contract (`proficio-exam://`,
  `uz.proficio.exam`) untouched. Backend `{email,password}` alias (§10.2) already
  existed, so installed builds keep working.

## 2. Not done / deferred

- **RLS enforce flip** (H8) — human decision after DB roles exist; shadow-first
  is documented in `MULTICENTER_HUMAN_TASKS.md`.
- **Per-center storage accounting / quota and `centers/<id>/` upload prefix** —
  deferred: legacy files are flat with no recorded sizes, so exact accounting
  needs a media-inventory pass first (documented in architecture limitations).
- **pf-tauri release itself** (H10): merge the sibling branch and release with
  interim `VITE_*` values; retire old builds gradually.
- Rust unit tests (`cargo test`) could not run on the agent machine (no MSVC
  linker / rustfmt). The new Rust tests are in place; CI/release must run them.

## 3. Discrepancies

- Extension `$transaction` re-dispatch: unit mocks caught that Prisma delegates
  are camelCase (`tx.user`, not `tx.User`) — fixed before integration.
- Nested interactive transactions under RLS enforce use a fresh root-client
  transaction per operation inside user `$transaction` blocks (Prisma savepoint
  semantics do not apply across clients): writes inside a user transaction commit
  per-operation in enforce mode. Rollback atomicity there is weaker until/unless
  Prisma supports client-level nesting; documented in the extension comment.
  Shadow/off modes are unaffected.
- Local dev DB drift (noted in Phase 4 report) unchanged; all DB verification
  used throwaway databases.

## 4. Assumptions to confirm

- RLS flip procedure and DB role split in H8 (migrator needs BYPASSRLS for
  dumps/migrations once FORCE is enforcing).
- Interim `VITE_API_URL`/`VITE_WEB_URL` for the next desktop release point at
  the `*.trqsh.uz` hosts (H3/H10) until CUTOVER.

## 5. Checks (real results)

- Backend unit: **277 passed**, 29 skipped (DB-gated: isolation 24 + RLS 5);
  with `TENANCY_INTEGRATION_DB_URL` all pass, incl. RLS suite 5/5 as
  `proficio_app` under enforce. Backend build OK.
- Smoke (built app + seeded throwaway DB): **171 passed, 0 failed**.
- Frontend: lint 0 errors (16 pre-existing warnings), tests **52/52**, build OK.
- pf-tauri: `npm run build` (tsc + vite) OK, vitest **80/80**.
  `cargo test` **not runnable locally** (no MSVC linker) — CI/release gate.

## 6. Risks / human tasks

H8 (DB roles + shadow→enforce flip), H10 (pf-tauri merge/release with interim
`VITE_*`, keep legacy API host until builds retire), H1–H4 at CUTOVER, H6 merge
timing for both branches (main-repo merges auto-deploy; pf-tauri releases are
tag-driven). The `migration-upgrade` CI job (legacy fixture) runs on the PR and
covers migrations `…0004`–`…0006` on the legacy-shaped database.

## 7. Files/areas touched

Main repo: `prisma/migrations/20261214000006…`, `tenancy/prisma-extension*`,
`prisma/prisma.service.ts`, `tenancy/rls.integration.spec.ts`,
`tenancy/system-scope.allowlist.ts`, `mock/mock-grading.service.ts`,
`mock/mock-exam-import.service(.spec).ts`, `app/api/revalidate/route.ts`,
`backend/.env.example`, docs (architecture, human tasks, this report).
pf-tauri: `src/pages/Login.tsx`, `src/lib/api.ts`, `src/lib/schemas.ts`,
`src/components/ReauthModal.tsx`, `src-tauri/src/browser.rs`,
`src-tauri/src/session.rs`, `src-tauri/capabilities/default.json`,
`src-tauri/tauri.conf.json`, `.github/workflows/release-desktop.yml`.

## 8. Next phase readiness

Nothing in the multicenter prompt remains unimplemented except human-gated
items: RLS enforce flip (H8), domain CUTOVER (H1–H4), pf-tauri merge/release
(H10). Needs: human merge decisions for both branches, then `GO` for the
cutover/enforce steps when ready.

STOP — awaiting human merge/cutover decisions.
