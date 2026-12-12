# Phase 0 Report — Hotfixes, Domain Preparation, Scaffolding

Branch: `feat/multicenter-phase-0-hotfixes-domain` · 2026-12-12
Companion: `MULTICENTER_REPORT.md`, execution prompt §4/§14. No push/merge (protocol 0.2/0.3).

## 1. Done (mapped to prompt)

- **§4.1 Baseline** — recorded below (§5).
- **H-1** `telegram-menu.service.ts`: new exported `buttonAllowedFor(role, text)`
  using exactly the `menuFor` role sets (today/debtors → admin/super_admin;
  groups/grading → teacher; children → parent; self buttons → student/parent;
  help → all). Disallowed/unlinked → `false` (bot then shows the user's own
  menu; no global data). Tests: student/parent/teacher denied, admin/super
  allowed, unlinked refused.
- **H-2** question audio: `@Public` → `@OptionalAuth`, viewer threaded into
  `streamQuestionAudio`: anonymous only `isDemo && isActive`, authenticated
  non-staff requires `isActive`, staff allowed; denial is generic 404 before
  any file access. pf-tauri verified safe: it fetches exam media with Bearer
  via `fetchAuthenticatedMedia` → blob URL (`pf-tauri/src/lib/media.ts:30-49`),
  and web admin preview goes through the `/api/backend` proxy.
- **H-3** `TestsService.getOne`: non-staff now requires `isActive` (404).
- **H-4** `GET /points/leaderboard`: `@Public` removed (any authenticated
  user). Verified app-only in Next frontend (`(app)/leaderboard`, protected
  prefix); pf-tauri: no usage. Legacy `backend/public/admin/app.js:669` calls
  it with Bearer via its `api()` helper — unaffected. Smoke updated (401 anon).
- **H-5** video stream: token `userId` re-checked at stream time (user must
  exist and be `isActive`, else 403 `STREAM_TOKEN_INVALID`). Thumbnail:
  requires auth; `thumbnailUrl` now minted as `/api/backend/videos/:id/thumbnail`
  so the web proxy attaches Bearer for `<img>` (see Discrepancies); response
  cache changed `public` → `private`. pf-tauri has no video client.
- **H-6** teacher photo / gallery image: inactive row → 404 (existing
  NOT_FOUND codes, no existence leak beyond what list endpoints already hide).
- **H-7** `recordAudioPlay`: staff preview unchanged (allowed, uncounted);
  students denied (403 `AUDIO_PLAY_DENIED`) on missing/foreign attempt or
  missing user/attemptId; owner timed counting + replay block preserved.
- **H-8** `createLinkToken` deletes only `{userId: caller}`; expired
  `TelegramLinkToken` purge added to the daily cleanup cron in
  `mail-outbox.service.ts`.
- **§4.3 Domain consolidation** — see table (§8). Canonical
  `proficio.uz` / `api.proficio.uz` in mail defaults, `.env.example`, both
  compose files, Next allowlists, deploy warn-only health gates. Legacy
  `*.trqsh.uz` origins kept in CORS/allowlists/gates. No env vars renamed.
  Domain PR must not merge before human tasks H1–H6 (gated in
  `MULTICENTER_HUMAN_TASKS.md`).
- **§4.4 Scaffolding** — `docs/MULTICENTER_HUMAN_TASKS.md`,
  `docs/MULTICENTER_ARCHITECTURE.md` (stub with Phase 0 media findings),
  `backend/src/tenancy/` (empty `TenancyModule` + README).

## 2. Not done / deferred

- Smoke §11.7 rewrite (username login etc.) — Phase 3, as specified.
- pf-tauri code changes — §10 is post-Phase-3; Phase 0 only verified
  pf-tauri media/domain behaviour. No pf-tauri files edited (its tree has
  large pre-existing uncommitted changes; left untouched).
- `recordAudioPlay` residual holes found during verification but outside
  H-7's stated scope: controller skips counting when `?attemptId=` is omitted,
  and the play-count increment is a non-atomic read-modify-write. Recorded in
  `MULTICENTER_ARCHITECTURE.md` as Phase 2/5 hardening candidates.
- Video stream access re-validation (purchase/price) at stream time: Phase 0
  scope was user exists + `isActive` only.

## 3. Discrepancies (prompt/report vs code)

1. **Thumbnail URL was not via the Next proxy.** Prompt assumed same-origin
   proxy URLs; actual `thumbnailUrl` was absolute `${PUBLIC_URL}/v1/...`.
   Requiring auth alone would have broken `<img>`. Fixed minting to the
   `/api/backend/...` proxy path instead of deferring H-5.
2. **H-4 usage is not Next-frontend-only:** legacy admin page and smoke also
   call leaderboard — both authenticated (admin `api()` sends Bearer), so
   `@Public` removal is still safe; smoke expectation updated with reason.
3. **`TELEGRAM_WEBHOOK_URL` example already correct** (`api.proficio.uz`,
   backend/.env.example:75) — no change needed.
4. **Desktop version triple mismatch:** controller default was `0.1.9`,
   `.env.example` `0.2.2`, pf-tauri working tree `0.6.0`. Aligned controller
   default to the example (`0.2.2`, trivial); production must set
   `DESKTOP_LATEST_VERSION` to the real release (release process, H3 area).
5. **Web student test runner does not use the question-audio endpoint**
   (prompt-embedded audio / dummy fallback in `test-runner.tsx`); endpoint
   users are admin preview, pf-tauri legacy runner (authenticated blob
   fetch), and demo guests. `@OptionalAuth` is safe for all three.
6. **Guest video catalogue:** `GET /videos` is `@OptionalAuth` and returned
   `thumbnailUrl` to guests by design. After H-5 a guest/direct-API caller
   cannot load thumbnails (web proxy path + auth). No public videos page
   exists in web or pf-tauri, so no product surface breaks; flagged for human.
7. Line numbers in the report held up with only minor drift (verified per file).

## 4. Assumptions to confirm (A1–A9)

None implemented yet (Phase 0 has no tenancy). Status: **all A1–A9 unconfirmed,
unchanged from prompt defaults; H7 blocks Phase 2 until confirmed.** No new
assumptions were introduced except the thumbnail proxy-path decision (§3.1).

## 5. Checks (§11.1)

Baseline (before changes, §4.1): backend `npm test` 142✓ / build✓; frontend
lint 0 errors (18 pre-existing warnings) / test 52✓ / build✓; pf-tauri
`tsc --noEmit`✓ / vitest 80✓. Versions: Prisma 5.22, Nest 10.4.15, Next 16.3.4.

After Phase 0 changes:

- Backend `npm test`: **176 passed** (142 baseline + 33 new hotfix tests +
  1 new mail-config prod-default test), `npm run build` ✓.
- Frontend lint: 0 errors, 18 warnings (same as baseline); `npm test` 52✓;
  `npm run build` ✓ (only `next.config.ts` allowlists changed).
- Smoke: fresh throwaway local Postgres DB → `prisma migrate deploy` →
  seed + CI demo seed → built app → `npm run test:smoke`: **158 passed,
  0 failed** (DB dropped after). This run caught and fixed the one expected
  failure (thumbnail-open expectation), which was updated to assert the new
  authenticated behaviour (401 anon / 200 with Bearer) — a stricter check,
  not a weakened one.
- pf-tauri: untouched in Phase 0 (baseline above stands).

## 6. Risks found / human tasks required

- **Merge gate:** do not merge before H1–H6 (`MULTICENTER_HUMAN_TASKS.md`);
  merging `main` deploys and compose pins the new `PUBLIC_URL`.
- Thumbnail URL contract changes from absolute API URL to web-proxy-relative
  path; direct-API consumers (none found in web/pf-tauri) must adapt.
- H-7 residuals (§2) remain exploitable for replay-count bypass by an
  entitled timed student omitting `attemptId` — entitlement still enforced by
  `streamMedia`; fix in Phase 2/5 scope.
- Human tasks: H1–H9 as listed in `MULTICENTER_HUMAN_TASKS.md` (H7 = confirm
  A1–A9 before Phase 2).

## 7. Files touched (short list)

Backend: telegram menu/link (+specs), mail-outbox cleanup, mail config
(+spec), tests service/controller (+spec), videos service/controller (+spec),
teachers/gallery services (+specs), points controller, mock-attempt service
(+audio-play spec), app controller (desktop default), smoke script,
`src/tenancy/` scaffold. Config: `backend/.env.example`, `docker-compose*.yml`,
`frontend/next.config.ts`, `.github/workflows/deploy.yml`.
Docs: `MULTICENTER_HUMAN_TASKS.md`, `MULTICENTER_ARCHITECTURE.md`, this report.
4 commits on `feat/multicenter-phase-0-hotfixes-domain`; `main` untouched;
nothing pushed/merged by the agent. (`docs/MULTICENTER_REPORT.md` remains
untracked as found.)

## 8. Domain grep table (§4.3.1, runtime-relevant rows)

| Location | Was | Now |
|---|---|---|
| `backend/src/mail/mail.config.ts:52,56,58` | `no-reply@proficio.trqsh.uz`, prod `proficio.trqsh.uz` / `apiproficio.trqsh.uz` | `no-reply@proficio.uz`, `proficio.uz` / `api.proficio.uz` |
| `backend/.env.example:38` | `MAIL_FROM=...@proficio.trqsh.uz` | `...@proficio.uz` (webhook example already `api.proficio.uz`) |
| `docker-compose.yml:53-55`, `docker-compose.prod.yml:33-34` | CORS/PUBLIC_URL legacy only | CORS = new + legacy, `PUBLIC_URL=https://api.proficio.uz` |
| `frontend/next.config.ts:30,50` | image host + serverActions legacy only | new hosts added, legacy kept |
| `.github/workflows/deploy.yml:59-62` | warn-only legacy health curls | new hosts added warn-only, legacy kept |
| `backend/src/app.controller.ts:24` | desktop default `0.1.9` | `0.2.2` (matches example) |
| nginx `*.conf`, pf-tauri (`config.ts`, `oauth.ts`, `browser.rs`, CSP, capabilities) | already `proficio.uz`/`api.proficio.uz` | unchanged (verified) |
| Docs (`aws-ses-email-plan.md`, runbooks), seed/demo emails (`@demo.proficio.uz`), mail template spec fixtures | historical/demo values | unchanged — not runtime defaults; listed for H1/H2 context |

## 9. Next phase readiness

Phase 1 (schema + backfill migrations) needs: H5 (backup + restore-test on a
copy, measure duration) and H6 (merge timing/maintenance window) from the
human before merging Phase 0/1 to `main`, plus H7 confirmation before Phase 2.
The agent can prepare Phase 1 on its branch once GO is given.

STOP — awaiting GO PHASE 1
