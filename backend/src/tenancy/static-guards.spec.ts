import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SYSTEM_SCOPE_ALLOWLIST } from './system-scope.allowlist';

/**
 * Static guards (prompt §11.6):
 * - every `runAsSystem(` call site (file + reason literal) must be in
 *   system-scope.allowlist.ts, and every allowlist entry must be used;
 * - no raw SQL ($queryRaw/$executeRaw*) and no stray `new PrismaClient(`
 *   anywhere in src/ outside src/tenancy/ and spec files;
 * - tenant-runner callbacks (runAsSystem/runInCenter/runPlatform/
 *   runAnonymous/runWithContext) must be `async` arrows — a bare
 *   PrismaPromise return defers execution until awaited outside als.run
 *   and loses the tenant context (tenant.service.ts). Any exception must
 *   be a named entry in ASYNC_CALLBACK_ALLOWLIST below (currently empty).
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

/**
 * Known non-async tenant-runner callbacks (should stay EMPTY: auth/http
 * pass-throughs ownAccount/runForUser and the `() => this.xInternal(...)`
 * sites in auth/email-token were converted to async arrows in the Phase 5
 * integration pass — prune-by-construction, add entries only with a reason
 * and an owner named here).
 * Key: `${file}::${runner}::${callbackHead}` (see callbackHead below).
 */
const ASYNC_CALLBACK_ALLOWLIST = new Map<string, string>([]);

/** Blank out comments (strings kept, newlines preserved for line numbers). */
function stripComments(text: string): string {
  let out = '';
  let instr: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const n = text[i + 1];
    if (instr) {
      out += c;
      if (c === '\\') {
        out += text[i + 1] ?? '';
        i++;
      } else if (c === instr) instr = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      instr = c;
      out += c;
      continue;
    }
    if (c === '/' && n === '/') {
      while (i < text.length && text[i] !== '\n') {
        out += ' ';
        i++;
      }
      i--;
      continue;
    }
    if (c === '/' && n === '*') {
      out += '  ';
      i++;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        out += text[i] === '\n' ? '\n' : ' ';
        i++;
      }
      out += ' ';
      continue;
    }
    out += c;
  }
  return out;
}

/** Split a call's arguments at top-level commas; `open` indexes the '('. */
function splitCallArgs(text: string, open: number): string[] {
  const args: string[] = [];
  let depth = 0;
  let cur = '';
  let instr: string | null = null;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (instr) {
      cur += c;
      if (c === '\\') {
        cur += text[i + 1] ?? '';
        i++;
      } else if (c === instr) instr = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      instr = c;
      cur += c;
      continue;
    }
    if (c === '(' || c === '{' || c === '[') {
      depth++;
      if (depth > 1) cur += c;
      continue;
    }
    if (c === ')' || c === '}' || c === ']') {
      depth--;
      if (depth === 0) {
        args.push(cur);
        return args;
      }
      cur += c;
      continue;
    }
    if (c === ',' && depth === 1) {
      args.push(cur);
      cur = '';
      continue;
    }
    cur += c;
  }
  args.push(cur);
  return args;
}

function callbackHead(cb: string): string {
  const t = cb.trim().replace(/\s+/g, ' ');
  const arrow = t.indexOf('=>');
  if (arrow < 0) return t.split('(')[0].trim();
  const params = t.slice(0, arrow).trim();
  const callee = t.slice(arrow + 2).trim().split('(')[0].trim();
  return `${params} => ${callee}`;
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

  it('tenant-runner callbacks are async arrows (allowlisted pass-throughs only)', () => {
    const found = new Set<string>();
    const offenders: string[] = [];
    const runnerRe = /\b(runAsSystem|runInCenter|runPlatform|runAnonymous|runWithContext)\s*\(/g;
    for (const file of scannedFiles()) {
      const text = stripComments(readFileSync(file, 'utf8'));
      for (const m of text.matchAll(runnerRe)) {
        const open = text.indexOf('(', m.index);
        const args = splitCallArgs(text, open);
        const cb = [...args].reverse().find((a) => a.trim()) ?? '';
        if (/^async\b/.test(cb.trim())) continue;
        const key = `${rel(file)}::${m[1]}::${callbackHead(cb)}`;
        found.add(key);
        if (!ASYNC_CALLBACK_ALLOWLIST.has(key)) {
          const line = text.slice(0, m.index).split('\n').length;
          offenders.push(`${rel(file)}:${line} ${m[1]}(${callbackHead(cb)})`);
        }
      }
    }
    expect(offenders, 'non-async tenant-runner callbacks (convert to async arrows)').toEqual([]);
    // Allowlist both directions: every entry must still be in use.
    expect([...found].sort()).toEqual([...ASYNC_CALLBACK_ALLOWLIST.keys()].sort());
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
