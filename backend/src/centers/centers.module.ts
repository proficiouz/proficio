import { Module } from '@nestjs/common';
import { IdentityService } from '../auth/identity.service';
import { CentersController } from './centers.controller';
import { CentersService } from './centers.service';

@Module({
  controllers: [CentersController],
  // IdentityService is stateless (Prisma + Tenant are global); providing a
  // local instance avoids an AuthModule cycle for one consumer.
  providers: [CentersService, IdentityService],
  exports: [CentersService],
})
export class CentersModule {}
