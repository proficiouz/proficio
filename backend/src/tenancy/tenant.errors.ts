import { AppException } from '../common/app.exception';

/** No tenant context at all on a tenant-model query (programmer error, HTTP 500). */
export class TenantContextMissingError extends AppException {
  constructor(message = 'Tenant context is required for this operation') {
    super('TENANT_CONTEXT_MISSING', message, 500);
  }
}

/**
 * Platform-mode (super_admin without acting center) access to a tenant model.
 * HTTP 409 CENTER_CONTEXT_REQUIRED — the frontend turns this into a redirect
 * to /platform/centers (Phase 4).
 */
export class CenterContextRequiredError extends AppException {
  constructor(message = 'A center context is required for this operation') {
    super('CENTER_CONTEXT_REQUIRED', message, 409);
  }
}
