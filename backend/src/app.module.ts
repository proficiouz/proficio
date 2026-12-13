import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { ArticlesModule } from './articles/articles.module';
import { AttendanceModule } from './attendance/attendance.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { AccessModule } from './common/access.module';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { JwtAuthGuard } from './common/jwt-auth.guard';
import { RolesGuard } from './common/roles.guard';
import { TransformInterceptor } from './common/transform.interceptor';
import { GameModule } from './game/game.module';
import { GroupsModule } from './groups/groups.module';
import { MailModule } from './mail/mail.module';
import { MockModule } from './mock/mock.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PaymentsModule } from './payments/payments.module';
import { PointsModule } from './points/points.module';
import { PrismaModule } from './prisma/prisma.module';
import { SettingsModule } from './settings/settings.module';
import { StatsModule } from './stats/stats.module';
import { GalleryModule } from './gallery/gallery.module';
import { TeachersModule } from './teachers/teachers.module';
import { TelegramModule } from './telegram/telegram.module';
import { TenantContextInterceptor } from './tenancy/tenant-context.interceptor';
import { TenancyModule } from './tenancy/tenancy.module';
import { TestsModule } from './tests/tests.module';
import { UsersModule } from './users/users.module';
import { VideosModule } from './videos/videos.module';
import { CentersModule } from './centers/centers.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Oylik ball reset uchun cron rejalashtiruvchi
    ScheduleModule.forRoot(),
    // Umumiy rate-limit: bitta IP dan daqiqasiga 300 so'rov
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    PrismaModule,
    TenancyModule,
    AccessModule,
    AuditModule,
    SettingsModule,
    TelegramModule,
    NotificationsModule,
    AuthModule,
    MailModule,
    UsersModule,
    GroupsModule,
    AttendanceModule,
    PaymentsModule,
    PointsModule,
    GameModule,
    TestsModule,
    MockModule,
    VideosModule,
    ArticlesModule,
    TeachersModule,
    GalleryModule,
    StatsModule,
    CentersModule,
  ],
  controllers: [AppController],
  providers: [
    // Guardlar ro'yxat tartibida ishlaydi: throttle → auth → rol
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    // Tenant context must wrap everything downstream (registered first).
    { provide: APP_INTERCEPTOR, useClass: TenantContextInterceptor },
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
