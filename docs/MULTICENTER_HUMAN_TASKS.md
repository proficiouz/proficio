# Multi-Center Migration — Human Tasks

> Created in Phase 0 (§4.4, Appendix D of the execution prompt).
> The agent must not do these tasks: no production access, no DNS/Cloudflare/SES/
> VPS/GitHub-settings changes. Everything below is for the human operator.
>
> **Interim domain mode (2026-12-13):** production runs on `*.trqsh.uz` until the
> human says "CUTOVER". H1–H4 below are **cutover-time tasks, not merge blockers**
> (see `docs/DOMAIN_CUTOVER.md`). `proficio.uz` is the target only.

## Status (2026-12-13)

- **Phases 0–5 are merged to `main`** (proficio PRs #25–#30). Phase 4
  (platform console, acting mode, onboarding, branding) merged as PR #29 and
  Phase 5 (RLS policies + extension wrapping, default off, H8 to enable;
  `/api/revalidate` backend verification; attempt-audio and staged-media
  cleanups; final architecture docs) as PR #30. Migrations
  `20261214000004` (Notification trigger strict), `20261214000005`
  (AuditLog.viaPlatform) and `20261214000006` (RLS policies, permissive by
  default) are included — forward-only, applied by `prisma migrate deploy`
  at deploy.
- **pf-tauri identity work is merged to pf-tauri `main` (PR #13)**; only the
  pf-tauri RELEASE/retirement round remains (H10).
- **Remaining human tasks:** H1–H4 (cutover), H5 (drill — no evidence it has
  been run yet), H6 (the post-deploy verification half; the merges are done),
  H7 (confirm A1–A9 — A8 center logo upload is now implemented), H8 (RLS
  flip), H9 (verify Center #1 admin), H10 (pf-tauri RELEASE; merge is done).
- Interim domains: web `https://proficio.trqsh.uz`, API
  `https://apiproficio.trqsh.uz` remain LIVE. `proficio.uz` / `api.proficio.uz`
  are the CUTOVER target (runbook: `docs/DOMAIN_CUTOVER.md`).

- **H1 (cutover)** Confirm that `proficio.uz` is registered and under your control (the repo docs say it may not be). Create/verify the Cloudflare zone and tunnel routes for `proficio.uz` and `api.proficio.uz`.
- **H2 (cutover)** SES: verify the `proficio.uz` identity, DKIM, custom MAIL FROM and the configuration set; set production `MAIL_FROM`, `WEB_URL`, `PUBLIC_URL`, `CORS_ORIGIN` (both interim + target origins during transition), `TELEGRAM_WEBHOOK_URL`. (Interim sender today: `no-reply@proficio.trqsh.uz`, the SES-verified identity — see `docs/aws-ses-email-plan.md`.)
- **H3 (cutover)** GitHub repository variables for pf-tauri releases: `VITE_API_URL=https://api.proficio.uz/v1`, `VITE_WEB_URL=https://proficio.uz`; check which API host the **already shipped** desktop builds point to and keep that host alive until they are retired. These target values apply **AT CUTOVER**; until then use the interim `*.trqsh.uz` vars per H10 / `docs/DOMAIN_CUTOVER.md`.
- **H4 (cutover)** Redirect legacy `*.trqsh.uz` web hosts to `proficio.uz` (301) after cutover; keep the legacy API host working for the transition.
- **H5** Recommended (not a merge blocker): before deploying migrations, run `backup-full.sh`, restore it to a copy, run the new migrations there, inspect row counts and duplicates, measure duration. (No evidence this drill has been run yet.)
- **H6 (post-deploy verification)** Phases 4+5 are merged (PRs #29/#30; merging to `main` auto-deploys via `.github/workflows/deploy.yml`, which also runs `prisma migrate deploy`). Remaining: verify after deploy: existing email + username login, Center #1 data intact, platform library visible, super_admin can open `/platform/centers` and act on Center #1.
- **H7** Confirm assumptions A1–A9 still hold (A3 username format, A5 temp passwords, A6 verified-email default are implemented as written; A8 center logo upload is now implemented).
- **H8** RLS is implemented (Phase 5, merged) but ships **off** (`pf_rls_config.mode='off'`, `RLS_MODE=off`): no behavior change on deploy. To enable: (1) create `proficio_app` (LOGIN, no BYPASSRLS, not table owner) and `proficio_migrator` (owner, BYPASSRLS for migrations/dumps); (2) point the app's `DATABASE_URL` at `proficio_app`; (3) run the app with `RLS_MODE=shadow` and `UPDATE pf_rls_config SET mode='shadow'`, watch logs for `pf_rls shadow violation` warnings; (4) when clean, set both to enforce. Integration-tested locally as `proficio_app` — see `rls.integration.spec.ts`.
- **H9** After deploying Phases 4/5: open `/platform/centers`, verify Center #1 (`proficio`) exists with at least one `admin` (existing admins were moved there by the Phase 1 backfill; if none exists, create one in the console and note it). Rename Center #1 if desired (name only — slug is immutable).
- **H10 (pf-tauri RELEASE, separate repo)** Done and merged to pf-tauri `main` (PR #13) in `pf-tauri/` (identifier login, email-gate fix, inline must-change-password, dual-host allowlists in Rust/capabilities/CSP, origin-pinned session calls, `VITE_WEB_URL` fail-loud check). Remaining human step: **RELEASE** — set repo variables for the release; during transition point them at the **interim** hosts (`VITE_API_URL=https://apiproficio.trqsh.uz/v1`, `VITE_WEB_URL=https://proficio.trqsh.uz`), at CUTOVER switch to `proficio.uz` values (see `DOMAIN_CUTOVER.md`); keep the legacy API host alive until shipped builds retire. Note: Rust unit tests could not run on the agent machine (no MSVC linker) — CI/release must run `cargo test`.
