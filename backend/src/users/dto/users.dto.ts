import { Role } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';

export class QueryUsersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  /** O'quvchilarni guruh bo'yicha filtrlash */
  @IsOptional()
  @IsString()
  groupId?: string;

  /** Ism yoki email bo'yicha qidiruv */
  @IsOptional()
  @IsString()
  search?: string;

  /** Email holati bo'yicha filtr (qamrov hisoboti uchun) */
  @IsOptional()
  @IsIn(['missing', 'unverified', 'verified'])
  emailStatus?: 'missing' | 'unverified' | 'verified';
}

export class CreateUserDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  /** Phase 3: email is optional (verified-email flows only when present). */
  @IsOptional()
  @IsEmail({}, { message: "Email manzil formati noto'g'ri" })
  @MaxLength(254)
  email?: string;

  /** Custom username override; generated from the name when omitted. */
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9._-]{2,31}$/, { message: "Login formati noto'g'ri" })
  username?: string;

  /** Optional: a temporary password is generated when omitted (returned once). */
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password?: string;

  /** super_admin yaratib bo'lmaydi */
  @IsEnum(Role)
  role: Role;

  /** student uchun: darhol guruhga biriktirish */
  @IsOptional()
  @IsString()
  groupId?: string;

  /** parent uchun: darhol bog'lanadigan studentlar */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  studentIds?: string[];
}

/**
 * One bulk-import row. All fields optional at the DTO level so the service
 * can produce a per-row validation report (dry-run) instead of a blanket
 * 400 from the validation pipe.
 */
export class BulkUserRowDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  role?: string;

  /** Group NAME (resolved/created inside the caller's center). */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  group?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  parentName?: string;

  /** Sibling rows sharing a parentKey share one parent account. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  parentKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  username?: string;
}

export class BulkCreateUsersDto {
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => BulkUserRowDto)
  rows: BulkUserRowDto[];

  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;

  @IsOptional()
  @IsBoolean()
  createMissingGroups?: boolean;
}

export class LinkChildToParentDto {
  @IsString()
  @IsNotEmpty()
  studentId: string;
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  /** Email o'zgartirish — yangi manzil tasdiqlanmaguncha eskisi faol qoladi */
  @IsOptional()
  @IsEmail({}, { message: "Email manzil formati noto'g'ri" })
  @MaxLength(254)
  email?: string;

  /** Yangi parol (admin tiklab beradi) */
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password?: string;

  /** Rolni faqat super_admin o'zgartira oladi */
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  /** student: "Tasdiqlangan o'quvchi" statusi — barcha videolar bepul bo'ladi */
  @IsOptional()
  @IsBoolean()
  isApproved?: boolean;

  /** student: guruhga biriktirish (null = guruhdan chiqarish) */
  @IsOptional()
  @ValidateIf((o) => o.groupId !== null)
  @IsString()
  groupId?: string | null;

  /** Telegram chat ID — bildirishnomalar Telegramga ham boradi */
  @IsOptional()
  @ValidateIf((o) => o.telegramChatId !== null)
  @IsString()
  telegramChatId?: string | null;
}
