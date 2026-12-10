import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateImportPackage } from './mock-import-validate';

describe('Full CDI package (local check)', () => {
  it('validates clean', () => {
    const raw = readFileSync(resolve(__dirname, '../../../tools/cdi-import/full-cdi-reading.package.json'), 'utf8');
    const pkg = JSON.parse(raw);
    const report = validateImportPackage(pkg, { rawText: raw });
    // eslint-disable-next-line no-console
    console.log('CDI REPORT', JSON.stringify(report, null, 1).slice(0, 4000));
    expect(report.canImport).toBe(true);
    expect(report.counts.questions).toBe(40);
    expect(report.counts.groups).toBe(8);
  });
});
