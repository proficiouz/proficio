# Multi-Center Migration — Human Tasks

> Created in Phase 0 (§4.4, Appendix D of the execution prompt).
> The agent must not do these tasks: no production access, no DNS/Cloudflare/SES/
> VPS/GitHub-settings changes. Everything below is for the human operator.
>
> **Interim domain mode (2026-12-13):** production runs on `*.trqsh.uz` until the
> human says "CUTOVER". H1–H4 below are **cutover-time tasks, not merge blockers**
> (see `docs/DOMAIN_CUTOVER.md`). `proficio.uz` is the target only.

- **H1 (cutover)** Confirm that `proficio.uz` is registered and under your control (the repo docs say it may not be). Create/verify the Cloudflare zone and tunnel routes for `proficio.uz` and `api.proficio.uz`.
- **H2 (cutover)** SES: verify the `proficio.uz` identity, DKIM, custom MAIL FROM and the configuration set; set production `MAIL_FROM`, `WEB_URL`, `PUBLIC_URL`, `CORS_ORIGIN` (both interim + target origins during transition), `TELEGRAM_WEBHOOK_URL`.
- **H3 (cutover)** GitHub repository variables for pf-tauri releases: `VITE_API_URL=https://api.proficio.uz/v1`, `VITE_WEB_URL=https://proficio.uz`; check which API host the **already shipped** desktop builds point to and keep that host alive until they are retired.
- **H4 (cutover)** Redirect legacy `*.trqsh.uz` web hosts to `proficio.uz` (301) after cutover; keep the legacy API host working for the transition.
- **H5** Recommended (not a merge blocker): before deploying the Phase 1 migration, run `backup-full.sh`, restore it to a copy, run the new migrations there, inspect row counts and duplicates, measure duration.
- **H6** Merge order and timing (merge to `main` auto-deploys). Decide the maintenance window for Phase 1.
- **H7** Confirm assumptions A1–A9 (or change them before Phase 2). See the Phase 0 report.
- **H8** Phase 5 only: create the `proficio_app` / `proficio_migrator` DB roles and update the production connection strings; decide when to switch `RLS_MODE` to `enforce`.
- **H9** After migration: rename Center #1 if desired, make sure it has at least one `admin` account (existing `admin` users are moved there; if none exists, create one through the platform console and report to the human).

## Phase 0 status (2026-12-12)

Code/config defaults now point at the canonical hosts (`proficio.uz`,
`api.proficio.uz`); legacy `*.trqsh.uz` origins stay accepted in CORS,
Next.js image/server-action allowlists, and deploy health gates (warn-only).
No live infrastructure was touched. H1–H6 above still block merging/deploying
the domain changes to production.
