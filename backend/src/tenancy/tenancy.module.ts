import { Global, Module } from '@nestjs/common';
import { TenantService } from './tenant.service';

/**
 * Tenant core (Phase 2, prompt §6): TenantService + context storage.
 * Global so JwtAuthGuard (AppModule APP_GUARD) and every feature module can
 * inject TenantService without wiring changes. The Prisma extension itself
 * reads the storage singleton directly (see prisma-extension.ts).
 */
@Global()
@Module({
  providers: [TenantService],
  exports: [TenantService],
})
export class TenancyModule {}
