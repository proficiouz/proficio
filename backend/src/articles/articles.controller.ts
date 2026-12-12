import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, OptionalAuth, Roles } from '../common/decorators';
import { AuthUser } from '../common/types';
import { ArticlesService } from './articles.service';
import {
  CreateArticleDto,
  QueryArticlesDto,
  SendArticleEmailDto,
  UpdateArticleDto,
} from './dto/articles.dto';

@ApiTags('articles')
@Controller('articles')
export class ArticlesController {
  constructor(private readonly articles: ArticlesService) {}

  /**
   * Yangiliklar/maqolalar — Phase 2: OptionalAuth + library visibility
   * (anonymous sees platform NULL rows only; center users also own rows).
   */
  @OptionalAuth()
  @Get()
  list(@Query() q: QueryArticlesDto) {
    return this.articles.list(q);
  }

  /** Bitta maqola — OptionalAuth (library visibility) */
  @OptionalAuth()
  @Get(':id')
  getOne(@Param('id') id: string) {
    return this.articles.getOne(id);
  }

  /** Maqola joylash */
  @ApiBearerAuth()
  @Roles('admin', 'super_admin')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateArticleDto) {
    return this.articles.create(user, dto);
  }

  /** Maqolani tahrirlash */
  @ApiBearerAuth()
  @Roles('admin', 'super_admin')
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateArticleDto) {
    return this.articles.update(user, id, dto);
  }

  /** Maqolani o'chirish */
  @ApiBearerAuth()
  @Roles('admin', 'super_admin')
  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.articles.remove(user, id);
  }

  /** Emailga yuborishdan oldin qabul qiluvchilar soni */
  @ApiBearerAuth()
  @Roles('admin', 'super_admin')
  @Get(':id/email/audience')
  emailAudience(@Param('id') id: string) {
    return this.articles.emailAudience(id);
  }

  /** Yangilikni tasdiqlangan va rozilik bergan foydalanuvchilarga yuborish */
  @ApiBearerAuth()
  @Roles('admin', 'super_admin')
  @Post(':id/email')
  @HttpCode(200)
  sendEmail(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: SendArticleEmailDto,
  ) {
    return this.articles.sendEmail(user, id, dto);
  }
}
