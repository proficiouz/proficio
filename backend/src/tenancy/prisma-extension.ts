import { AsyncLocalStorage } from 'node:async_hooks';
import { AppException } from '../common/app.exception';
import { DERIVED_TERMINAL_CLASS, MODEL_TENANCY_CLASS, TENANCY } from './tenancy.config';
import { TenantContext, getTenantContext } from './tenant-context';
import { CenterContextRequiredError, TenantContextMissingError } from './tenant.errors';

/**
 * Prisma tenant-scoping extension (prompt §6.3). Behaviour per model class
 * and context mode is encoded in `applyTenantScoping` below and unit-tested
 * in `prisma-extension.spec.ts`. No context + tenant model always throws
 * (fail closed, invariant I2). System mode passes through unscoped — that is
 * the SystemDb escape hatch, reachable only via allowlisted `runAsSystem`.
 *
 * Nested writes (`user.create({ data: { studentProfile: { create } } })`) are
 * NOT rewritten: Phase 2 makes `centerId` a required create input so every
 * create site passes it explicitly, and DB NOT NULL + same-center triggers
 * (Phase 1) are the safety net.
 */

type Row = Record<string, any>;
type QueryFn = (args: Row) => Promise<any>;

export interface TenantQueryInfo {
  model?: string;
  operation: string;
  args: Row;
  query: QueryFn;
  /** Extended Prisma client (set by the extension factory; used by RLS wrapping). */
  client?: any;
}

/** RLS rollout mode (§9.3): 'off' (default, no behavior change), 'shadow', 'enforce'. */
export function rlsMode(): 'off' | 'shadow' | 'enforce' {
  const v = (process.env.RLS_MODE ?? 'off').trim().toLowerCase();
  return v === 'shadow' || v === 'enforce' ? v : 'off';
}

/** Re-entry guard: the RLS wrapper re-dispatches on the tx client once. */
const rlsWrapped = new AsyncLocalStorage<boolean>();

const READ_OPS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
]);
const WRITE_OPS = new Set([
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'upsert',
  'delete',
  'deleteMany',
]);

const isWrite = (op: string) => WRITE_OPS.has(op);
const isRead = (op: string) => READ_OPS.has(op);

function crossCenterWrite(): AppException {
  return new AppException('CROSS_CENTER_WRITE', 'Cross-center write is not allowed', 403);
}

/**
 * Merge a tenant filter into args.where.
 * Disjoint keys are flattened ({id, centerId}) — required for Prisma's
 * extendedWhereUnique validation on findUnique/update/delete, which rejects
 * AND-wrapped wheres without a top-level unique field (verified against
 * Prisma 5.22). Conflicting keys fall back to AND (semantically correct;
 * only reachable in rare explicit-centerId call sites).
 */
function withWhere(args: Row, filter: Row): Row {
  const next = { ...args };
  const existing = args.where;
  if (!existing || typeof existing !== 'object' || Object.keys(existing).length === 0) {
    next.where = filter;
    return next;
  }
  // Same-key filters with equal values dedupe (e.g. Center findUnique{id: ctx}
  // + tenant filter {id: ctx}); genuinely different values fall back to AND.
  const deduped = Object.fromEntries(
    Object.entries(filter).filter(([k, v]) => !(k in existing && JSON.stringify(existing[k]) === JSON.stringify(v))),
  );
  const conflict = Object.keys(deduped).some((k) => k in existing);
  next.where = conflict ? { AND: [existing, deduped] } : { ...existing, ...deduped };
  return next;
}

/** Force/check centerId on one create-data object (mutates the shallow copy). */
function forceCreateCenter(
  data: Row,
  centerId: string | null,
  opts?: { forceIsDemoFalse?: boolean },
): Row {
  const next = { ...data };
  if (centerId === null) {
    // platform-library / platform-log creation: centerId must stay NULL
    if (next.centerId !== undefined && next.centerId !== null) throw crossCenterWrite();
    next.centerId = null;
  } else {
    if (next.centerId !== undefined && next.centerId !== null && next.centerId !== centerId) {
      throw crossCenterWrite();
    }
    next.centerId = centerId;
  }
  if (opts?.forceIsDemoFalse) next.isDemo = false;
  return next;
}

function forceCreateArgs(
  args: Row,
  operation: string,
  centerId: string | null,
  opts?: { forceIsDemoFalse?: boolean },
): Row {
  const next = { ...args };
  if (operation === 'create') {
    next.data = forceCreateCenter(args.data ?? {}, centerId, opts);
  } else if (operation === 'createMany' || operation === 'createManyAndReturn') {
    const list = Array.isArray(args.data) ? args.data : [args.data].filter(Boolean);
    next.data = list.map((d: Row) => forceCreateCenter(d, centerId, opts));
  } else if (operation === 'upsert') {
    next.create = forceCreateCenter(args.create ?? {}, centerId, opts);
  }
  return next;
}

/** Nested relation-path filter for DERIVED models, e.g. { group: { section: { exam: F } } }. */
function derivedFilter(model: string, terminalFilter: Row): Row {
  const path = (TENANCY.DERIVED as Record<string, string>)[model];
  if (!path) throw new TenantContextMissingError(`No DERIVED path for model ${model}`);
  return path
    .split('.')
    .reverse()
    .reduce<Row>((acc, segment) => ({ [segment]: acc }), terminalFilter);
}

const eqFilter = (centerId: string): Row => ({ centerId });
const libraryReadCenter = (ctx: TenantContext): Row =>
  ctx.mode === 'center'
    ? { OR: [{ centerId: null }, { centerId: ctx.centerId }] }
    : { centerId: null }; // platform + anonymous

export async function applyTenantScoping(info: TenantQueryInfo): Promise<any> {
  const { model, operation, args, query } = info;
  if (!model) return query(args); // raw operations: controlled by the static guard test

  const klass = MODEL_TENANCY_CLASS[model];
  if (!klass) throw new TenantContextMissingError(`Unclassified model: ${model}`);

  const ctx = getTenantContext();
  if (!ctx) throw new TenantContextMissingError();
  if (ctx.mode === 'system') return query(args); // SystemDb escape hatch (allowlisted sites only)

  const write = isWrite(operation);

  switch (klass) {
    case 'DIRECT_REQUIRED':
    case 'USER': {
      if (ctx.mode === 'platform') throw new CenterContextRequiredError();
      if (ctx.mode === 'anonymous') throw new TenantContextMissingError();
      // center mode
      if (operation === 'create' || operation === 'createMany' || operation === 'createManyAndReturn') {
        if (klass === 'USER' && (args.data as Row)?.role === 'super_admin') throw crossCenterWrite();
        return query(forceCreateArgs(args, operation, ctx.centerId));
      }
      if (operation === 'upsert') {
        if (klass === 'USER' && (args.create as Row)?.role === 'super_admin') throw crossCenterWrite();
        return query(withWhere(forceCreateArgs(args, operation, ctx.centerId), eqFilter(ctx.centerId)));
      }
      return query(withWhere(args, eqFilter(ctx.centerId)));
    }

    case 'LIBRARY_NULLABLE': {
      if (ctx.mode === 'anonymous') {
        if (write) throw new TenantContextMissingError();
        return query(withWhere(args, { centerId: null }));
      }
      if (ctx.mode === 'platform') {
        if (isRead(operation)) return query(withWhere(args, { centerId: null }));
        if (write && operation !== 'create' && operation !== 'createMany' && operation !== 'createManyAndReturn') {
          if (operation === 'upsert') {
            return query(withWhere(forceCreateArgs(args, operation, null), { centerId: null }));
          }
          return query(withWhere(args, { centerId: null }));
        }
        return query(forceCreateArgs(args, operation, null));
      }
      // center mode
      // isDemo exists only on Test/MockExam — forcing it anywhere else would
      // fail Prisma validation (unknown field).
      const demoOpts = { forceIsDemoFalse: model === 'Test' || model === 'MockExam' };
      if (isRead(operation)) return query(withWhere(args, libraryReadCenter(ctx)));
      if (write && operation !== 'create' && operation !== 'createMany' && operation !== 'createManyAndReturn') {
        if (operation === 'upsert') {
          return query(
            withWhere(forceCreateArgs(args, operation, ctx.centerId, demoOpts), eqFilter(ctx.centerId)),
          );
        }
        return query(withWhere(args, eqFilter(ctx.centerId)));
      }
      return query(forceCreateArgs(args, operation, ctx.centerId, demoOpts));
    }

    case 'LOG_NULLABLE': {
      if (ctx.mode === 'anonymous') throw new TenantContextMissingError();
      if (ctx.mode === 'platform') {
        if (operation === 'create' || operation === 'createMany' || operation === 'createManyAndReturn') {
          return query(forceCreateArgs(args, operation, null));
        }
        if (operation === 'upsert') {
          return query(withWhere(forceCreateArgs(args, operation, null), { centerId: null }));
        }
        return query(withWhere(args, { centerId: null }));
      }
      // center mode
      if (operation === 'create' || operation === 'createMany' || operation === 'createManyAndReturn') {
        return query(forceCreateArgs(args, operation, ctx.centerId));
      }
      if (operation === 'upsert') {
        return query(withWhere(forceCreateArgs(args, operation, ctx.centerId), eqFilter(ctx.centerId)));
      }
      return query(withWhere(args, eqFilter(ctx.centerId)));
    }

    case 'PLATFORM_ONLY': {
      if (ctx.mode === 'platform') return query(args);
      if (write) {
        throw new AppException(
          'PLATFORM_ONLY_WRITE_FORBIDDEN',
          'This content can only be managed by the platform owner',
          403,
        );
      }
      return query(args); // public marketing reads in center/anonymous modes
    }

    case 'GLOBAL': {
      // Center model itself
      if (ctx.mode === 'platform') return query(args);
      if (ctx.mode === 'anonymous') throw new TenantContextMissingError();
      // center mode: own center only
      if (operation === 'create' || operation === 'createMany' || operation === 'createManyAndReturn') {
        throw crossCenterWrite();
      }
      if (operation === 'upsert') {
        if ((args.create as Row)?.id !== ctx.centerId) throw crossCenterWrite();
        return query(withWhere(args, { id: ctx.centerId }));
      }
      return query(withWhere(args, { id: ctx.centerId }));
    }

    case 'DERIVED': {
      const terminal = DERIVED_TERMINAL_CLASS[model];
      if (ctx.mode === 'anonymous') {
        // Library-subtree reads (e.g. question groupBy for the public demo
        // list) are scoped to NULL-center parents; everything else throws.
        if (terminal === 'LIBRARY_NULLABLE' && isRead(operation)) {
          return query(withWhere(args, derivedFilter(model, { centerId: null })));
        }
        throw new TenantContextMissingError();
      }
      if (ctx.mode === 'platform') {
        // Creates attach to an already-scoped parent row (FK + service checks).
        // This also covers the platform owner's own USER-derived rows
        // (RefreshToken/LoginEvent issued at super_admin login).
        if (operation === 'create' || operation === 'createMany' || operation === 'createManyAndReturn') {
          return query(args);
        }
        if (terminal === 'USER') {
          // Platform user's own derived rows only (centerId IS NULL users).
          return query(withWhere(args, derivedFilter(model, { centerId: null })));
        }
        if (terminal !== 'LIBRARY_NULLABLE') throw new CenterContextRequiredError();
        // platform library subtree (questions/sections of NULL exams): NULL only
        return query(withWhere(args, derivedFilter(model, { centerId: null })));
      }
      // center mode
      if (write && operation !== 'create' && operation !== 'createMany' && operation !== 'createManyAndReturn') {
        const terminalFilter = terminal === 'LIBRARY_NULLABLE' ? eqFilter(ctx.centerId) : eqFilter(ctx.centerId);
        return query(withWhere(args, derivedFilter(model, terminalFilter)));
      }
      if (!write) {
        const terminalFilter =
          terminal === 'LIBRARY_NULLABLE'
            ? { OR: [{ centerId: null }, { centerId: ctx.centerId }] }
            : eqFilter(ctx.centerId);
        return query(withWhere(args, derivedFilter(model, terminalFilter)));
      }
      return query(args); // creates: parent row must already be scoped by the caller
    }

    default:
      throw new TenantContextMissingError(`Unhandled tenancy class for ${model}`);
  }
}

/**
 * The $extends argument used by PrismaService (query extension only).
 * `getClient` resolves the extended client (assigned after $extends runs).
 *
 * RLS (§9.3): when RLS_MODE=shadow|enforce, each operation runs inside a
 * transaction that first sets app.center_id/app.mode/app.shadow_mode
 * (transaction-local), then re-dispatches on the tx client exactly once
 * (guard flag prevents re-wrapping). The DB-side pf_rls_config decides
 * off/shadow/enforce; the env var must match it (both default off).
 * This file is the ONLY place raw SQL (set_config) is used for RLS.
 *
 * Known weakening (enforce mode): wrapping is PER OPERATION. Inside a
 * user-level interactive $transaction, each operation still commits in its
 * own short RLS transaction (set_config is tx-local to that inner tx), so
 * RLS config does not span the outer transaction's lifetime and a rollback
 * of the outer tx cannot undo an already-committed inner RLS tx. App-level
 * tenant scoping (withWhere/forceCreate) is unaffected — it rewrites args
 * before dispatch. Accept for now; revisit if outer-tx-spanning RLS config
 * is needed (would require detecting an ambient interactive tx).
 */
export function tenantPrismaExtension(getClient: () => any) {
  return {
    query: {
      $allModels: {
        async $allOperations(info: TenantQueryInfo & { query: QueryFn }) {
          const { model, operation, args, query } = info;
          const mode = rlsMode();
          if (mode === 'off' || !model || rlsWrapped.getStore()) {
            return applyTenantScoping({ model, operation, args, query });
          }
          const ctx = getTenantContext();
          if (!ctx) return applyTenantScoping({ model, operation, args, query });
          const client = info.client ?? getClient();
          if (!client?.$transaction) return applyTenantScoping({ model, operation, args, query });

          const centerId = ctx.mode === 'center' ? ctx.centerId : '';
          const dbMode = mode === 'shadow' ? 'shadow' : ctx.mode;
          return client.$transaction(async (tx: any) => {
            await tx.$executeRawUnsafe(
              `SELECT set_config('app.center_id', $1, true), set_config('app.mode', $2, true), set_config('app.shadow_mode', $3, true)`,
              centerId,
              dbMode,
              ctx.mode,
            );
            const delegate = model.charAt(0).toLowerCase() + model.slice(1);
            return rlsWrapped.run(true, async () => (tx as any)[delegate][operation](args));
          });
        },
      },
    },
  };
}
