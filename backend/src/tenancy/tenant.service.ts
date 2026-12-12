import { Injectable } from '@nestjs/common';
import { CenterContextRequiredError, TenantContextMissingError } from './tenant.errors';
import { TenantContext, enterTenantContext, getTenantContext, runWithTenantContext } from './tenant-context';

/**
 * TenantContext API (prompt §6.2). `runAsSystem` is the ONLY way to run
 * unscoped; every call site must be allowlisted in
 * `system-scope.allowlist.ts` (enforced by a static test).
 *
 * IMPORTANT: callbacks must be `async` functions, never bare PrismaPromise
 * returns — Prisma defers query execution until the promise is awaited, and
 * a bare return awaits outside the als.run scope, losing the context
 * (verified empirically: extension then sees the outer context).
 */
@Injectable()
export class TenantService {
  current(): TenantContext | undefined {
    return getTenantContext();
  }

  require(): TenantContext {
    const ctx = this.current();
    if (!ctx) throw new TenantContextMissingError();
    return ctx;
  }

  /** Center id in center mode; throws in platform mode (409) / others (missing). */
  requireCenterId(): string {
    const ctx = this.require();
    if (ctx.mode === 'center') return ctx.centerId;
    if (ctx.mode === 'platform') throw new CenterContextRequiredError();
    throw new TenantContextMissingError();
  }

  currentCenterId(): string | undefined {
    const ctx = this.current();
    return ctx?.mode === 'center' ? ctx.centerId : undefined;
  }

  /** Run inside a pre-built context (e.g. derived from a DB-loaded user). */
  runWithContext<T>(ctx: TenantContext, fn: () => Promise<T>): Promise<T> {
    return runWithTenantContext(ctx, fn);
  }

  runInCenter<T>(
    centerId: string,
    fn: () => Promise<T>,
    opts?: { actorIsPlatform?: boolean },
  ): Promise<T> {
    return runWithTenantContext(
      { mode: 'center', centerId, actorIsPlatform: opts?.actorIsPlatform ?? false },
      fn,
    );
  }

  runPlatform<T>(fn: () => Promise<T>): Promise<T> {
    return runWithTenantContext({ mode: 'platform' }, fn);
  }

  runAnonymous<T>(fn: () => Promise<T>): Promise<T> {
    return runWithTenantContext({ mode: 'anonymous' }, fn);
  }

  runAsSystem<T>(reason: string, fn: () => Promise<T>): Promise<T> {
    if (!reason?.trim()) {
      throw new Error('runAsSystem requires a reason (see tenancy/system-scope.allowlist.ts)');
    }
    return runWithTenantContext({ mode: 'system', reason }, fn);
  }

  /** Bind the guard-resolved context to the current request async chain. */
  enter(ctx: TenantContext): void {
    enterTenantContext(ctx);
  }
}
