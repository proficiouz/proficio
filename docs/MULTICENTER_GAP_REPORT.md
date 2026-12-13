# Multicenter Gap Report — plan vs code

Date: 2026-12-13 · Spec: `PROFICIO_MULTICENTER_AGENT_PROMPT.md` · Code: `main` @ `57c8e6f` (PRs #25–#28 merged)
Method: static code audit (5 parallel subagents, file:line evidence). Tests were **not** re-run for this report.

## Summary

| Phase | § | Status |
|---|---|---|
| 0 — Hotfixes + domain | §4 | ✅ Done (H-7 controller bypass remains) |
| 1 — Schema + migration | §5 | ✅ Done (Notification trigger deviation) |
| 2 — Tenant core | §6 | ✅ Done with partials (test breadth, some App. B/C gates) |
| 3 — Identity | §7 | ✅ Done, minor partials |
| 4 — Platform console / frontend | §8 | ❌ Not started |
| 5 — Crons / Telegram / RLS / hardening | §9 | ❌ Not started (mail worker/cleanup already system-scoped) |
| pf-tauri | §10 | ❌ Not started (old builds work via backend `{email}` alias) |

Phases 0–3 provide real backend isolation, but there is effectively only Center #1:
no API/UI can create a second center yet (Phase 4 §8 missing entirely).

## Phase 0 (§4) — done

H-1…H-6, H-8 fixed with tests; D1 domain defaults updated (`proficio.uz`/`api.proficio.uz`, legacy kept in CORS).
Remaining: H-7 service fixed but `mock.controller` skips `recordAudioPlay` when `?attemptId=` is omitted.

## Phase 1 (§5) — done

`Center` model, all 40 models classified per App. A.1, 3-step migrations
(add/backfill/constraints) + `drop_temp_defaults`, CHECKs, all 20 same-center triggers,
`migration-upgrade` CI job. Deviation: `Notification.userId` trigger uses `lib_ok=true` vs A.2 `lib=no`.

## Phase 2 (§6) — done with partials

Done: tenancy config/context, fail-closed Prisma extension, guard (DB-derived context,
`X-Acting-Center`, suspended 403, must-change-password 403), per-center settings + cache keys,
§6.10 defaults dropped, static guards.

Partials: §11.4 matrix sampled (no `$transaction` tx test); §11.5 isolation suite narrower than
§11.5 (16 tests; no CSV exports/game roster/mail audience/telegram asserts; groups test allows 403);
§11.2 uses a text parser, not Prisma DMMF; `confirmPurchase` lacks `role=student` check;
video/mock delete still super-only; tests `getOne` not `@OptionalAuth`; `cloneExam` lacks
`assertCanAuthor`; acting on a suspended center not blocked.

## Phase 3 (§7) — done, minor partials

`IdentityService`, username-or-email login (+ deprecated `{email}` alias), per-identifier limiter,
registration removed, optional email, staff reset/linking/`POST /users/bulk`, forced password
change on web, uz/en i18n.

Partials: bulk teacher lone-parent check is dead code; `UserFormDialog` generates the password
client-side so server-returned credentials are discarded (no credentials sheet — Phase 4).

## Phase 4 (§8) — not started

Missing entirely: `CentersModule` (all `/centers` endpoints), `AuditLog.viaPlatform`,
acting-mode frontend (`pf_ac`, act-as routes, banner — backend `X-Acting-Center` exists),
`/platform` pages, `/setup` wizard, credentials sheet + bulk-import UI, branding via
`useMe().center` (still static `CENTER`/`CENTER_NAME`), `proxy.ts`/`nav.ts` gate matrices.

## Phase 5 (§9) — not started; two live risks

- Game rollover runs whole-table under `runAsSystem` with Center #1 settings for every center
  (`game.service.ts`, labelled TEMP-PHASE2).
- Telegram handling runs whole-update under system scope; `todayText`/`debtorsText` aggregate
  across centers (role checks from H-1 are in place).
- RLS: absent (only human task H8). `/api/revalidate` still trusts unsigned `pf_role`.
  Storage accounting, attempt-audio cleanup, staged-media unlink: absent.
  `MULTICENTER_ARCHITECTURE.md` is a Phase 0–3 stub.

## pf-tauri (§10) — not started

Email-only login with `includes("@")` gate; `emailVerified===false` rejection still present;
no `mustChangePassword` handling; `VITE_WEB_URL` fail-loud check missing. Username-only and
email-less users cannot use the desktop app. Backend `{email}` alias keeps installed builds working.

## Tests / seeds / docs (§11)

`migration-upgrade` CI ✅; smoke test partially rewritten (harness still email-based);
`seed.ts` has no `demo2` center; Phase 0–3 reports exist, no Phase 4/5/final report;
`MULTICENTER_HUMAN_TASKS.md` stale (Phases 0–3 are merged).

## Next

Phase 4 round (branch `feat/multicenter-phase-4-console`): domain-correction commit first
(interim `trqsh.uz` hosts from env, `docs/DOMAIN_CUTOVER.md`), full checks on `main` HEAD,
live-risk fixes (game rollover, Telegram scoping, settings fallback, H-7, purchase role check,
trigger review, acting-on-suspended), then §8, isolation-suite extension, docs refresh.
RLS and pf-tauri are explicitly out of this round.
