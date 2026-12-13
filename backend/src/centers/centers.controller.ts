import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { CurrentUser, Public } from '../common/decorators';
import { Roles } from '../common/decorators';
import { AuthUser } from '../common/types';
import { centerLogoMulterOptions } from './center-logo.multer';
import { CentersService } from './centers.service';
import {
  CreateCenterAdminDto,
  CreateCenterDto,
  QueryCentersDto,
  SuspendCenterDto,
  UpdateCenterDto,
} from './dto/centers.dto';

/**
 * Platform console + own-center endpoints (§8.1).
 * Platform routes additionally assert platform mode in the service
 * (an acting super_admin must not manage centers from inside acting mode).
 * `me`/`slug-preview` are declared before `:id`.
 */
@ApiTags('centers')
@ApiBearerAuth()
@Controller('centers')
export class CentersController {
  constructor(private readonly centers: CentersService) {}

  @Get('me')
  getMyCenter() {
    return this.centers.getMyCenter();
  }

  @Patch('me')
  @Roles('admin', 'super_admin')
  updateMyCenter(@CurrentUser() user: AuthUser, @Body() dto: UpdateCenterDto) {
    return this.centers.updateMyCenter(user, dto);
  }

  @Post('me/complete-setup')
  @Roles('admin', 'super_admin')
  completeSetup(@CurrentUser() user: AuthUser) {
    return this.centers.completeSetup(user);
  }

  @Post('me/logo')
  @ApiConsumes('multipart/form-data')
  @Roles('admin', 'super_admin')
  @UseInterceptors(FileInterceptor('file', centerLogoMulterOptions()))
  uploadLogo(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    return this.centers.uploadMyLogo(user, file);
  }

  @Get('me/storage-usage')
  @Roles('admin', 'super_admin')
  storageUsage() {
    return this.centers.getMyStorageUsage();
  }

  @Get('slug-preview')
  @Roles('super_admin')
  slugPreview(@Query('name') name: string) {
    return this.centers.slugAvailability(name ?? '');
  }

  @Get()
  @Roles('super_admin')
  list(@Query() q: QueryCentersDto) {
    return this.centers.list(q);
  }

  @Post()
  @Roles('super_admin')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCenterDto) {
    return this.centers.create(user, dto);
  }

  @Get(':id')
  @Roles('super_admin')
  getOne(@Param('id') id: string) {
    return this.centers.getOne(id);
  }

  /** Public logo asset — minted logoUrl points here (see toCenterDto). */
  @Public()
  @Get(':id/logo')
  logo(@Param('id') id: string, @Res() res: Response) {
    return this.centers.logo(id, res);
  }

  @Patch(':id')
  @Roles('super_admin')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateCenterDto) {
    return this.centers.update(user, id, dto);
  }

  @Post(':id/suspend')
  @Roles('super_admin')
  suspend(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SuspendCenterDto) {
    return this.centers.suspend(user, id, dto);
  }

  @Post(':id/resume')
  @Roles('super_admin')
  resume(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.centers.resume(user, id);
  }

  @Post(':id/admins')
  @Roles('super_admin')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  createAdmin(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateCenterAdminDto,
  ) {
    return this.centers.createAdmin(user, id, dto);
  }

  @Get(':id/admins')
  @Roles('super_admin')
  listAdmins(@Param('id') id: string) {
    return this.centers.listAdmins(id);
  }

  @Post(':id/admins/:userId/reset-password')
  @Roles('super_admin')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  resetAdminPassword(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ) {
    return this.centers.resetAdminPassword(user, id, userId);
  }
}
