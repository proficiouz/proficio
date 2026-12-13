import 'reflect-metadata';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StorageService } from './storage.service';

describe('StorageService', () => {
  let tmpDir: string;
  let storage: StorageService;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'proficio-storage-'));
    storage = new StorageService({ get: () => tmpDir } as never);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('onModuleInit creates centers and platform root dirs', () => {
    storage.onModuleInit();
    expect(fs.existsSync(path.join(tmpDir, 'centers'))).toBe(true);
    expect(fs.existsSync(path.join(tmpDir, 'platform'))).toBe(true);
  });

  it('move creates parent dirs and returns dstKey', () => {
    fs.mkdirSync(path.join(tmpDir, 'teachers'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'teachers', 'a.jpg'), 'hello');
    const result = storage.move(
      'teachers/a.jpg',
      'centers/center-1/teachers/a.jpg',
    );
    expect(result).toBe('centers/center-1/teachers/a.jpg');
    expect(fs.existsSync(path.join(tmpDir, 'centers', 'center-1', 'teachers', 'a.jpg'))).toBe(true);
    expect(fs.readFileSync(path.join(tmpDir, 'centers', 'center-1', 'teachers', 'a.jpg'), 'utf8')).toBe('hello');
    expect(fs.existsSync(path.join(tmpDir, 'teachers', 'a.jpg'))).toBe(false);
  });

  it('getCenterUsage sums nested files of one center only', () => {
    const write = (rel: string, content: string) => {
      const full = path.join(tmpDir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content);
    };
    write('centers/center-1/videos/v.mp4', '12345'); // 5
    write('centers/center-1/teachers/t.jpg', '123'); // 3
    write('centers/center-1/gallery/nested/g.jpg', '12'); // 2
    write('centers/center-2/videos/v.mp4', '1234567890'); // boshqa markaz — hisoblanmaydi
    write('videos/legacy.mp4', 'legacy'); // legacy flat — hisoblanmaydi

    expect(storage.getCenterUsage('center-1')).toEqual({
      bytes: 10,
      files: 3,
      prefix: 'centers/center-1/',
    });
  });

  it('getCenterUsage returns zeros for a missing center dir', () => {
    expect(storage.getCenterUsage('missing-center')).toEqual({
      bytes: 0,
      files: 0,
      prefix: 'centers/missing-center/',
    });
  });

  it('getCenterUsage rejects a traversal segment', () => {
    expect(() => storage.getCenterUsage('../outside')).toThrow();
    expect(() => storage.getCenterUsage('..')).toThrow();
  });
});
