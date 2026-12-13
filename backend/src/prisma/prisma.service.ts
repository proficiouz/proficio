import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { tenantPrismaExtension } from '../tenancy/prisma-extension';

/**
 * PrismaService exposes the tenant-scoped extended client (prompt §6.3):
 * the constructor returns the `$extends`ed instance so every existing
 * `this.prisma.<model>` call site keeps working unchanged, now auto-scoped
 * to the current tenant context (and failing closed without one).
 * The unextended (system) behaviour is reached only inside an allowlisted
 * TenantService system-scope block, which the extension passes through.
 * Interactive transactions inherit the extension in Prisma 5.22 (verified).
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super();
    let extendedRef: any;
    const extended = this.$extends(tenantPrismaExtension(() => extendedRef));
    extendedRef = extended;
    const service = extended as unknown as PrismaService;
    // The returned object is not a PrismaService prototype instance, so
    // re-attach the lifecycle hooks Nest looks for on the instance.
    Object.assign(service, {
      onModuleInit: async () => {
        await extended.$connect();
      },
      onModuleDestroy: async () => {
        await extended.$disconnect();
      },
    });
    return service;
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
