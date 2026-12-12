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

## Open items carried forward

- `recordAudioPlay`: omitting `?attemptId=` at the controller still bypasses
  play counting for entitled timed students; play-count increment is
  read-modify-write (race). Phase 2/5 hardening candidates.
- Video stream tokens re-check user existence/`isActive` only (Phase 0 scope);
  purchase/access re-validation at stream time is a later candidate.
- Editing a platform-library exam while students are mid-attempt: known risk,
  not solved (prompt §6.6).
