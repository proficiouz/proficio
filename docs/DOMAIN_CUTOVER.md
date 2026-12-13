# Domain Cutover Runbook — `*.trqsh.uz` (interim LIVE) → `proficio.uz` (target)

Status: **interim mode**. Production runs on `https://proficio.trqsh.uz` (web) and
`https://apiproficio.trqsh.uz` (API) until the human says **"CUTOVER"**.
`proficio.uz` / `api.proficio.uz` are targets only — nothing may assume they are live.
Code/compose/example defaults already reflect the interim; target values sit next to them
as comments. All public hosts come from env (`WEB_URL`, `PUBLIC_URL`, `MAIL_FROM`,
`CORS_ORIGIN`, `TELEGRAM_WEBHOOK_URL`, `NEXT_PUBLIC_WEB_URL`/`NEXT_PUBLIC_MEDIA_HOST`,
pf-tauri `VITE_*`). Follow these steps **in order** at cutover. Human-only tasks
(no agent access to DNS/Cloudflare/SES/VPS/GitHub settings).

Interim (live today) → Target (after CUTOVER):

| Role | Interim | Target |
|---|---|---|
| Web | `proficio.trqsh.uz` | `proficio.uz` (+ `www`) |
| API | `apiproficio.trqsh.uz` | `api.proficio.uz` |
| Upload bypass | — (proxied API host) | `direct-api.proficio.uz` |
| Mail sender | `no-reply@proficio.trqsh.uz` (SES-verified today) | `no-reply@proficio.uz` |

## 1. DNS + Cloudflare (before any env flip)

1. Confirm `proficio.uz` is registered and its zone is under our Cloudflare account.
2. Tunnel (Zero Trust → tunnel → Public Hostnames), keep interim routes:
   - `proficio.trqsh.uz` → `http://localhost:3000`, `apiproficio.trqsh.uz` → `http://localhost:3001` (unchanged)
   - **add** `proficio.uz` (+ `www.proficio.uz`) → `http://localhost:3000`
   - **add** `api.proficio.uz` → `http://localhost:3001`
   - **add** `direct-api.proficio.uz` → `http://localhost:3001` (DNS-only/grey if used)
3. Verify both host sets answer (`curl https://proficio.uz/`, `https://api.proficio.uz/v1/health`).

## 2. nginx (only on nginx-fronted setups; tunnel setups skip to §3)

1. In `nginx/proficio.uz.conf` / `*.cf-origin.conf`: swap `server_name` to the commented
   CUTOVER target (`proficio.uz www.proficio.uz`); interim name may stay as an alias.
2. In `nginx/api.proficio.uz.conf` / `*.cf-origin.conf`: `server_name api.proficio.uz;`
   (keep `apiproficio.trqsh.uz` alias during transition).
3. Certs: new certs for target hosts (certbot or Cloudflare Origin CA incl. target names),
   `nginx -t && systemctl reload nginx`.
4. Optionally enable `nginx/direct-api.proficio.uz.conf` for large uploads.

## 3. SES (verify BEFORE flipping MAIL_FROM)

1. Verify `proficio.uz` identity in SES (eu-north-1): DKIM CNAMEs published.
2. Custom MAIL FROM: `mail.proficio.uz` (MX + SPF `include:amazonses.com`), DMARC `_dmarc.proficio.uz`.
3. Configuration set unchanged (`proficio-transactional`); sending a test mail as
   `Proficio <no-reply@proficio.uz>` succeeds **before** §4 flips `MAIL_FROM`.
   Interim identity `proficio.trqsh.uz` stays verified as fallback.

## 4. Production env flips (backend `.env` / compose environment)

| Var | Interim → Target |
|---|---|
| `WEB_URL` | `https://proficio.trqsh.uz` → `https://proficio.uz` |
| `PUBLIC_URL` | `https://apiproficio.trqsh.uz` → `https://api.proficio.uz` |
| `MAIL_FROM` | `Proficio <no-reply@proficio.trqsh.uz>` → `Proficio <no-reply@proficio.uz>` |
| `CORS_ORIGIN` | keep **both** sets during transition; drop interim only per §7 |
| `TELEGRAM_WEBHOOK_URL` | `https://apiproficio.trqsh.uz/v1/telegram/webhook` → `https://api.proficio.uz/v1/telegram/webhook` (then re-register webhook with Telegram `setWebhook`) |
| Frontend `NEXT_PUBLIC_WEB_URL` | `https://proficio.trqsh.uz` → `https://proficio.uz` (rebuild frontend; printed cards use this) |
| Frontend `NEXT_PUBLIC_MEDIA_HOST` | `apiproficio.trqsh.uz` → `api.proficio.uz` |
| Frontend `UPLOAD_API_HOST` | unset → `https://direct-api.proficio.uz` (if §2.4 enabled) |

Also update the commented target lines in `docker-compose.yml` / `docker-compose.prod.yml`
(`PUBLIC_URL`, `WEB_URL`) in the same deploy so a rebuild cannot revert to interim silently.

## 5. GitHub + desktop release (pf-tauri, separate repo)

1. Repo variables: `VITE_API_URL=https://api.proficio.uz/v1`, `VITE_WEB_URL=https://proficio.uz`.
2. pf-tauri code: **done and merged** (pf-tauri PR #13) — `browser.rs` allowlist
   and origin checks accept **both** host sets during transition; the
   release-desktop workflow fails loud on missing `VITE_WEB_URL`.
   `proficio-app-v0.6.0` was released 2026-12-13 (H10) on the **interim**
   vars; at CUTOVER, ship a desktop release built with the target vars
   above (step 1) — no code change needed, both host sets are allowlisted.
3. **Keep the legacy API host
   (`apiproficio.trqsh.uz`) alive** — already-shipped builds point there and are only
   retired by user update.

## 6. Redirects

1. Web: 301 `proficio.trqsh.uz/*` → `proficio.uz/*` (Cloudflare rule or nginx), after §7 checks pass.
2. API: **no redirect** — keep `apiproficio.trqsh.uz` serving directly (desktop builds + any bookmarked API clients).

## 7. Verification + retirement of interim hosts

1. Web login by username and email on `proficio.uz`; mail verify/reset links use new `WEB_URL`;
   video stream URLs use new `PUBLIC_URL`; Telegram webhook deliveries OK;
   desktop login works on **both** a new build (target API) and an old build (legacy API).
2. Keep legacy API host at least one full desktop release cycle, and until access logs show
   no legacy-host traffic. Only then: drop interim origins from `CORS_ORIGIN`, remove tunnel
   routes, retire interim SES identity (`proficio.trqsh.uz`).

## Rollback

Flip env values in §4 back to interim, remove/keep target tunnel routes harmlessly,
set `MAIL_FROM` back to the interim sender (identity still verified), keep redirects off.
No DB migration is involved in cutover.

## Merge policy

H1–H4 (zone/DNS, SES identity, GitHub vars, redirects) are **cutover-time** tasks.
They do **not** block merging/deploying code. H5 backup (`backup-full.sh`) is recommended
before Phase 1 migration deploys, not a merge blocker in general.
