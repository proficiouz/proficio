import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { TenantContext, tenantStorage } from './tenant-context';

/**
 * Wraps handler execution in the tenant context JwtAuthGuard resolved from
 * the DB-loaded user (stashed on the request). Registered FIRST among
 * APP_INTERCEPTORs so guards-after-auth, other interceptors and handlers all
 * run inside the context. `als.run` (not the guard's enterWith) is what
 * guarantees propagation through Nest's handler invocation.
 */
@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<{ tenantContext?: TenantContext }>();
    const ctx: TenantContext = req.tenantContext ?? { mode: 'anonymous' };
    return new Observable((subscriber) => {
      const subscription = tenantStorage.run(ctx, () =>
        next.handle().subscribe({
          next: (v) => subscriber.next(v),
          error: (e) => subscriber.error(e),
          complete: () => subscriber.complete(),
        }),
      );
      return () => subscription.unsubscribe();
    });
  }
}
