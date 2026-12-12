# Tenancy (Phase 2 — not yet implemented)

This module is a Phase 0 scaffold. Phase 2 (§6 of the multi-center execution
prompt) implements the tenant core here:

- `tenancy.config.ts` — single source of truth classifying every Prisma model
  (`DIRECT_REQUIRED`, `USER`, `LIBRARY_NULLABLE`, `LOG_NULLABLE`,
  `PLATFORM_ONLY`, `GLOBAL`, `DERIVED`) plus the route-tenancy manifest.
- Tenant context (`center` / `platform` / `anonymous` / `system`) resolved
  **only** from the DB-loaded user in `JwtAuthGuard` (plus validated
  `X-Acting-Center` for `super_admin`); no context + tenant model ⇒ throw.
- `TenantService` (`current()`, `runInCenter`, `runAnonymous`, `runAsSystem`)
  and the Prisma client extension that auto-scopes every query to the context
  center and fails closed without one.
- `system-scope.allowlist.ts` — the only approved `runAsSystem` call sites
  (guard user load, credential lookups, crons/outbox, Telegram chat resolution,
  seeds/scripts, platform aggregate stats); a test fails on any other usage.

Until Phase 2 lands, no production code imports from this module.
