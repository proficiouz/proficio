import { randomUUID } from 'crypto';
import * as fs from 'fs';
import { diskStorage } from 'multer';
import * as path from 'path';
import { AppException } from '../common/app.exception';
import { getTenantContext } from '../tenancy/tenant-context';

/**
 * Center logo upload — written to <STORAGE_DIR>/centers/<centerId>/logo/.
 * Images only (.jpg/.jpeg/.png/.webp — no SVG, matching the existing
 * image filters), max 5 MB. The center id comes from the guard-resolved
 * request (tenantContext/user), never from form data.
 */
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

function centerIdFromReq(req: unknown): string | undefined {
  const r = req as {
    tenantContext?: { mode: string; centerId?: string };
    user?: { centerId?: string | null; actingCenterId?: string | null };
  };
  if (r.tenantContext?.mode === 'center') return r.tenantContext.centerId;
  const ctx = getTenantContext();
  if (ctx?.mode === 'center') return ctx.centerId;
  return r.user?.centerId ?? r.user?.actingCenterId ?? undefined;
}

export function centerLogoMulterOptions() {
  return {
    storage: diskStorage({
      destination: (
        req: unknown,
        _file: Express.Multer.File,
        cb: (error: Error | null, destination: string) => void,
      ) => {
        const centerId = centerIdFromReq(req);
        if (!centerId) {
          return cb(new AppException('CENTER_CONTEXT_REQUIRED', "Markaz konteksti topilmadi", 409), '');
        }
        const dir = path.join(
          path.resolve(process.env.STORAGE_DIR ?? './storage'),
          'centers',
          centerId,
          'logo',
        );
        fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
      },
      filename: (
        _req: unknown,
        file: Express.Multer.File,
        cb: (error: Error | null, filename: string) => void,
      ) => cb(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`),
    }),
    limits: {
      fileSize: 5 * 1024 * 1024, // 5 MB
      // GHSA-72gw-mp4g-v24j: deeply nested field names DoS — explicit depth
      fieldNestingDepth: 5,
      fields: 20,
      files: 1,
      fieldSize: 1024 * 1024,
    },
    fileFilter: (
      _req: unknown,
      file: Express.Multer.File,
      cb: (error: Error | null, acceptFile: boolean) => void,
    ) => {
      // mimetype is client-controlled — extension allowlist decides.
      const ext = path.extname(file.originalname).toLowerCase();
      if (!file.mimetype.startsWith('image/') || !IMAGE_EXTS.has(ext)) {
        return cb(new AppException('INVALID_FILE_TYPE', "Logo rasm fayli bo'lishi kerak (jpg, png, webp)", 400), false);
      }
      cb(null, true);
    },
  };
}
