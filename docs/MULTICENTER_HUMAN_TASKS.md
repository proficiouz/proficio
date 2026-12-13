# Multi-Center Migration — Human Tasks

> Created in Phase 0 (§4.4, Appendix D of the execution prompt).
> The agent must not do these tasks: no production access, no DNS/Cloudflare/SES/
> VPS/GitHub-settings changes. Everything below is for the human operator.
>
> **Interim domain mode (2026-12-13):** production runs on `*.trqsh.uz` until the
> human says "CUTOVER". H1–H4 below are **cutover-time tasks, not merge blockers**
> (see `docs/DOMAIN_CUTOVER.md`). `proficio.uz` is the target only.

## Status (2026-12-13)

- **Phases 0–3 are merged to `main`** (PRs #25–#28). Phase 1 migrations and the
  Phase 2/3 code are already the production baseline once deployed.
- **Phase 4 is implemented on branch `feat/multicenter-phase-4-console`**
  (domain correction, live-risk fixes A1–A7, platform console, acting mode,
  setup wizard, credentials/bulk UI, branding, extended isolation suite).
  It is **not merged/deployed yet** — merging to `main` auto-deploys (H6).
  New migrations in this branch: `20261214000004` (Notification trigger strict),
  `20261214000005` (AuditLog.viaPlatform) — forward-only, applied by
  `prisma migrate deploy` at deploy.
- Interim domains: web `https://proficio.trqsh.uz`, API
  `https://apiproficio.trqsh.uz` remain LIVE. `proficio.uz` / `api.proficio.uz`
  are the CUTOVER target (runbook: `docs/DOMAIN_CUTOVER.md`).

- **H1 (cutover)** Confirm that `proficio.uz` is registered and under your control (the repo docs say it may not be). Create/verify the Cloudflare zone and tunnel routes for `proficio.uz` and `api.proficio.uz`.
- **H2 (cutover)** SES: verify the `proficio.uz` identity, DKIM, custom MAIL FROM and the configuration set; set production `MAIL_FROM`, `WEB_URL`, `PUBLIC_URL`, `CORS_ORIGIN` (both interim + target origins during transition), `TELEGRAM_WEBHOOK_URL`. (Interim sender today: `no-reply@proficio.trqsh.uz`, the SES-verified identity — see `docs/aws-ses-email-plan.md`.)
- **H3 (cutover)** GitHub repository variables for pf-tauri releases: `VITE_API_URL=https://api.proficio.uz/v1`, `VITE_WEB_URL=https://proficio.uz`; check which API host the **already shipped** desktop builds point to and keep that host alive until they are retired.
- **H4 (cutover)** Redirect legacy `*.trqsh.uz` web hosts to `proficio.uz` (301) after cutover; keep the legacy API host working for the transition.
- **H5** Recommended (not a merge blocker): before deploying migrations, run `backup-full.sh`, restore it to a copy, run the new migrations there, inspect row counts and duplicates, measure duration.
- **H6** Merge timing for the Phase 4 branch (merge to `main` auto-deploys via `.github/workflows/deploy.yml`, which also runs `prisma migrate deploy`). Decide the maintenance window; verify after deploy: existing email + username login, Center #1 data intact, platform library visible, super_admin can open `/platform/centers` and act on Center #1.
- **H7** Confirm assumptions A1–A9 still hold (A3 username format, A5 temp passwords, A6 verified-email default are implemented as written; A8 center logo upload remains an unimplemented stretch goal).
- **H8** Phase 5 (future round): create the `proficio_app` / `proficio_migrator` DB roles and update the production connection strings; decide when to switch `RLS_MODE` to `enforce`. RLS is **not** implemented yet — do not flip anything.
- **H9** After deploying Phase 4: open `/platform/centers`, verify Center #1 (`proficio`) exists with at least one `admin` (existing admins were moved there by the Phase 1 backfill; if none exists, create one in the console and note it). Rename Center #1 if desired (name only — slug is immutable).
- **H10 (pf-tauri round, separate repo)** Identifier login in the desktop app, `emailVerificationRequired` gate fix, inline must-change-password form, `browser.rs` allowlist accepting **both** host sets during transition, and the `VITE_WEB_URL` fail-loud release check. Ship after the Phase 4 backend is deployed; old builds keep working via the deprecated `{email,password}` alias until retired.
