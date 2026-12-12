import { AsyncLocalStorage } from 'node:async_hooks';
import { CenterContextRequiredError, TenantContextMissingError } from './tenant.errors';

/**
 * Tenant context (prompt §6.2). Exactly one context per request/job:
 * - center: a center user (or super_admin acting as a center, flagged)
 * - platform: super_admin without an acting center
 * - anonymous: no authenticated user (public routes)
 * - system: trusted background/credential code, always with a reason
 *
 * The context comes ONLY from the DB-loaded user in JwtAuthGuard (plus a
 * validated X-Acting-Center for super_admin) — never from body/query/headers.
 */
export type TenantContext =
  | { mode: 'center'; centerId: string; actorIsPlatform: boolean }
  | { mode: 'platform' }
  | { mode: 'anonymous' }
  | { mode: 'system'; reason: string };

export const tenantStorage = new AsyncLocalStorage<TenantContext>();

export function getTenantContext(): TenantContext | undefined {
  return tenantStorage.getStore();
}

/**
 * Center id of the current center context (throws typed errors otherwise).
 * Convenience for services that only need the id for explicit create data;
 * see TenantService.requireCenterId for the injectable twin.
 */
export function requireCenterId(): string {
  const ctx = getTenantContext();
  if (!ctx) throw new TenantContextMissingError();
  if (ctx.mode === 'center') return ctx.centerId;
  if (ctx.mode === 'platform') throw new CenterContextRequiredError();
  throw new TenantContextMissingError();
}

/** Run `fn` inside an explicit context (crons, credential lookups, tests). */
export function runWithTenantContext<T>(ctx: TenantContext, fn: () => Promise<T>): Promise<T> {
  return tenantStorage.run(ctx, fn);
}

/**
 * Bind a context to the current async chain (used by JwtAuthGuard, which runs
 * before interceptors/handlers in the same request async context).
 */
export function enterTenantContext(ctx: TenantContext): void {
  tenantStorage.enterWith(ctx);
}
