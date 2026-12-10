import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateImportPackage } from './mock-import-validate';

describe('Full CDI listening package (local check)', () => {
  it('imports clean; only publish is blocked by unbound media', () => {
    const raw = readFileSync(resolve(__dirname, '../../../tools/cdi-import/full-cdi-listening.package.json'), 'utf8');
    const pkg = JSON.parse(raw);
    const report = validateImportPackage(pkg, { rawText: raw });
    const blocking = report.issues.filter((i) => i.blocks.includes('import'));
    // eslint-disable-next-line no-console
    console.log('CDI-LISTENING REPORT', JSON.stringify(report).slice(0, 2500));
    expect(blocking).toEqual([]);
    expect(report.canImport).toBe(true);
    expect(report.counts.questions).toBe(38);
    expect(report.counts.groups).toBe(7);
  });
});
