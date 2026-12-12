import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MODEL_TENANCY_CLASS, TENANCY } from './tenancy.config';

/**
 * Phase 1 skeleton of the §11.2 schema-coverage test.
 *
 * Checks implemented now: every Prisma model is classified in exactly one
 * TENANCY bucket; DIRECT_REQUIRED models carry a required `centerId`;
 * USER/LIBRARY/LOG models carry an optional `centerId`; PLATFORM_ONLY and
 * DERIVED models carry no `centerId` of their own. An unclassified new model
 * fails here (invariant I12).
 *
 * Phase 2 upgrades the schema parsing to Prisma DMMF (prompt §11.2) when
 * `@prisma/internals` becomes available, and adds DERIVED-path resolution +
 * trigger presence checks. The parser below is brace-aware (not a naive
 * line regex) but is still a skeleton.
 */
function parseModels(schema: string): Map<string, string> {
  const models = new Map<string, string>();
  const re = /^model\s+(\w+)\s*\{/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(schema)) !== null) {
    const name = m[1];
    let depth = 1;
    let i = re.lastIndex;
    const start = i;
    while (i < schema.length && depth > 0) {
      if (schema[i] === '{') depth++;
      else if (schema[i] === '}') depth--;
      i++;
    }
    models.set(name, schema.slice(start, i - 1));
  }
  return models;
}

const schema = readFileSync(join(process.cwd(), 'prisma/schema.prisma'), 'utf8');
const models = parseModels(schema);

describe('schema coverage (Phase 1 skeleton, §11.2)', () => {
  it('parses all models including the new Center', () => {
    expect(models.size).toBe(41); // 40 pre-existing + Center
    expect(models.has('Center')).toBe(true);
  });

  it('every model is classified exactly once', () => {
    const classified = Object.keys(MODEL_TENANCY_CLASS);
    expect(classified.length).toBe(models.size);
    for (const name of models.keys()) {
      expect(MODEL_TENANCY_CLASS[name], `unclassified model: ${name}`).toBeDefined();
    }
    // No bucket lists a model twice or a non-existent model.
    const all = [
      ...TENANCY.DIRECT_REQUIRED,
      ...TENANCY.USER,
      ...TENANCY.LIBRARY_NULLABLE,
      ...TENANCY.LOG_NULLABLE,
      ...TENANCY.PLATFORM_ONLY,
      ...TENANCY.GLOBAL,
      ...Object.keys(TENANCY.DERIVED),
    ];
    expect(new Set(all).size).toBe(all.length);
    for (const name of all) expect(models.has(name), `unknown model: ${name}`).toBe(true);
  });

  it('DIRECT_REQUIRED models have a required centerId', () => {
    for (const name of TENANCY.DIRECT_REQUIRED) {
      // Required String (not String?, no TEMP default since §6.10)
      expect(models.get(name), name).toMatch(/^\s*centerId\s+String\s*$/m);
    }
  });

  it('USER / LIBRARY / LOG models have an optional centerId', () => {
    for (const name of [...TENANCY.USER, ...TENANCY.LIBRARY_NULLABLE, ...TENANCY.LOG_NULLABLE]) {
      expect(models.get(name), name).toMatch(/^\s*centerId\s+String\?/m);
    }
  });

  it('PLATFORM_ONLY and DERIVED models have no own centerId', () => {
    for (const name of [...TENANCY.PLATFORM_ONLY, ...Object.keys(TENANCY.DERIVED)]) {
      expect(models.get(name), name).not.toMatch(/^\s*centerId\s/m);
    }
  });
});
