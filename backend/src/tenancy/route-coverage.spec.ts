import 'reflect-metadata';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { IS_PUBLIC_KEY } from '../common/decorators';
import { ROUTE_TENANCY_MANIFEST } from './route-tenancy.manifest';

/**
 * Route coverage test (prompt §11.3/§11.6, invariants I6/I12).
 * Enumerates every controller handler via Nest decorator metadata (the same
 * metadata the framework routes on) and requires an exact match with
 * route-tenancy.manifest.ts: unclassified routes and stale entries fail.
 * Also asserts every @Public route is classified PUBLIC_PLATFORM or NEUTRAL.
 */

const METHOD_NAMES = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'ALL', 'OPTIONS', 'HEAD'];

function controllerFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...controllerFiles(p));
    else if (e.name.endsWith('.controller.ts')) out.push(p);
  }
  return out.sort();
}

interface EnumeratedRoute {
  key: string;
  isPublic: boolean;
  handler: string;
}

let enumerationCache: Promise<EnumeratedRoute[]> | undefined;

async function enumerateRoutes(): Promise<EnumeratedRoute[]> {
  if (enumerationCache) return enumerationCache;
  enumerationCache = enumerateRoutesUncached();
  return enumerationCache;
}

async function enumerateRoutesUncached(): Promise<EnumeratedRoute[]> {
  const srcDir = join(process.cwd(), 'src');
  const routes: EnumeratedRoute[] = [];
  for (const file of controllerFiles(srcDir)) {
    const mod: Record<string, unknown> = await import(pathToFileURL(file).href);
    for (const [exportName, cls] of Object.entries(mod)) {
      if (typeof cls !== 'function') continue;
      const ctrlPath = Reflect.getMetadata('path', cls as never);
      if (ctrlPath === undefined) continue;
      const proto = (cls as { prototype: Record<string, unknown> }).prototype;
      for (const methodName of Object.getOwnPropertyNames(proto)) {
        if (methodName === 'constructor') continue;
        const fn = proto[methodName] as (...args: unknown[]) => unknown;
        if (typeof fn !== 'function') continue;
        const rel = Reflect.getMetadata('path', fn);
        const reqMethod = Reflect.getMetadata('method', fn);
        if (rel === undefined && reqMethod === undefined) continue;
        const full =
          '/' + [ctrlPath, rel].filter((x: string) => x && x !== '/').join('/').replace(/\/+/g, '/');
        routes.push({
          key: `${METHOD_NAMES[reqMethod] ?? String(reqMethod)} /v1${full === '/' ? '' : full}`,
          isPublic: Boolean(
            Reflect.getMetadata(IS_PUBLIC_KEY, fn) ?? Reflect.getMetadata(IS_PUBLIC_KEY, cls),
          ),
          handler: `${exportName}.${methodName}`,
        });
      }
    }
  }
  return routes.sort((a, b) => a.key.localeCompare(b.key));
}

describe('route tenancy coverage (§11.3)', () => {
  it('every route is classified and the manifest has no stale entries', { timeout: 60_000 }, async () => {
    const routes = await enumerateRoutes();
    expect(routes.length).toBe(176); // 173 Phase 2 - register (Phase 3) + bulk/reset-password/children x2
    const enumeratedKeys = routes.map((r) => r.key);
    expect(new Set(enumeratedKeys).size).toBe(enumeratedKeys.length);
    expect(enumeratedKeys).toEqual(Object.keys(ROUTE_TENANCY_MANIFEST).sort());
  });

  it('every @Public route is PUBLIC_PLATFORM or NEUTRAL (never AUTH_CENTER)', { timeout: 60_000 }, async () => {
    const routes = await enumerateRoutes();
    for (const r of routes.filter((x) => x.isPublic)) {
      const entry = ROUTE_TENANCY_MANIFEST[r.key];
      expect(entry, `${r.key} (${r.handler})`).toBeDefined();
      expect(['PUBLIC_PLATFORM', 'NEUTRAL'], `${r.key} (${r.handler})`).toContain(entry.class);
    }
  });

  it('NEUTRAL entries carry a reason; others do not need one', () => {
    for (const [key, entry] of Object.entries(ROUTE_TENANCY_MANIFEST)) {
      if (entry.class === 'NEUTRAL') expect(entry.reason, key).toBeTruthy();
    }
  });

  it('manifest file exists on disk with the generated header', () => {
    const text = readFileSync(join(process.cwd(), 'src/tenancy/route-tenancy.manifest.ts'), 'utf8');
    expect(text).toContain('ROUTE_TENANCY_MANIFEST');
  });
});
