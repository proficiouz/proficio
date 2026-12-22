import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { CurrentUser, Public, Roles } from '../common/decorators';
import { AuthUser } from '../common/types';
import { CreateGalleryDto, UpdateGalleryDto } from './dto/gallery.dto';
import { galleryMulterOptions } from './gallery.multer';
import { GalleryService } from './gallery.service';

/**
 * NOTE (2026-12-22): Gallery is DISABLED in the frontend — the /gallery page,
 * sidebar nav item, hooks and UI components were removed from `frontend/`
 * entirely. This API is intentionally kept (backend routes/logic untouched)
 * but is no longer called by the web UI. Do not re-add a frontend gallery
 * without a new product decision.
 */
@ApiTags('gallery')
@Controller('gallery')
export class GalleryController {
  constructor(private readonly gallery: GalleryService) {}

  /** Galereya — ochiq, faqat faol rasmlar (API qoldirilgan, frontendda disabled) */
  @Public()
  @Get()
  list() {
    return this.gallery.listPublic();
  }

  /** To'liq ro'yxat (yashirilganlar ham) — platform only (A1) */
  @ApiBearerAuth()
  @Roles('super_admin')
  @Get('all')
  listAll() {
    return this.gallery.listAll();
  }

  /** Rasm — ochiq, keshlanadi */
  @Public()
  @Get(':id/image')
  image(@Param('id') id: string, @Res() res: Response) {
    return this.gallery.image(id, res);
  }

  /** Rasm qo'shish (platform only, A1) */
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @Roles('super_admin')
  @Post()
  @UseInterceptors(FileInterceptor('image', galleryMulterOptions()))
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateGalleryDto,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.gallery.create(user, dto, file);
  }

  /** Tahrirlash (platform only, A1) */
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @Roles('super_admin')
  @Patch(':id')
  @UseInterceptors(FileInterceptor('image', galleryMulterOptions()))
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateGalleryDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.gallery.update(user, id, dto, file);
  }

  /** O'chirish (platform only, A1) */
  @ApiBearerAuth()
  @Roles('super_admin')
  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.gallery.remove(user, id);
  }
}
