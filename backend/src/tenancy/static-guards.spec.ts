import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SYSTEM_SCOPE_ALLOWLIST } from './system-scope.allowlist';

/**
 * Static guards (prompt §11.6):
 * - every `runAsSystem(` call site (file + reason literal) must be in
 *   system-scope.allowlist.ts, and every allowlist entry must be used;
 * - no raw SQL ($queryRaw/$executeRaw*) and no stray `new PrismaClient(`
 *   anywhere in src/ outside src/tenancy/ and spec files.
 */

const SRC = join(process.cwd(), 'src');

function tsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...tsFiles(p));
    else if (e.name.endsWith('.ts')) out.push(p);
  }
  return out.sort();
}

function rel(file: string): string {
  return relative(SRC, file).replace(/\\/g, '/');
}

function scannedFiles(): string[] {
  return tsFiles(SRC).filter((f) => {
    const r = rel(f);
    return !r.endsWith('.spec.ts') && !r.startsWith('tenancy/');
  });
}

describe('static guards (§11.6)', () => {
  it('runAsSystem call sites match the allowlist exactly (both directions)', () => {
    const allowed = new Set(SYSTEM_SCOPE_ALLOWLIST.map((e) => `${e.file}::${e.reason}`));
    const found = new Set<string>();
    for (const file of scannedFiles()) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(/runAsSystem\(\s*'([^']+)'/g)) {
        found.add(`${rel(file)}::${m[1]}`);
      }
      // Any runAsSystem( without a string-literal reason is also a violation.
      const total = [...text.matchAll(/runAsSystem\(/g)].length;
      const literal = [...text.matchAll(/runAsSystem\(\s*'[^']+'/g)].length;
      expect(total, `${rel(file)}: runAsSystem without literal reason`).toBe(literal);
    }
    expect([...found].sort()).toEqual([...allowed].sort());
  });

  it('no raw SQL or stray PrismaClient construction in src/', () => {
    const offenders: string[] = [];
    for (const file of scannedFiles()) {
      const text = readFileSync(file, 'utf8');
      if (/\$(queryRaw|executeRaw|queryRawUnsafe|executeRawUnsafe)\b/.test(text)) {
        offenders.push(`${rel(file)}: raw SQL`);
      }
      if (/new PrismaClient\(/.test(text)) {
        offenders.push(`${rel(file)}: new PrismaClient(`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
