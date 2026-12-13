import { Module } from '@nestjs/common';
import { IdentityService } from '../auth/identity.service';
import { StorageService } from '../videos/storage.service';
import { CentersController } from './centers.controller';
import { CentersService } from './centers.service';

@Module({
  controllers: [CentersController],
  // IdentityService/StorageService are stateless (Prisma + Tenant/Config are
  // global); local instances avoid AuthModule/VideosModule cycles.
  providers: [CentersService, IdentityService, StorageService],
  exports: [CentersService],
})
export class CentersModule {}
