import { Role } from '@prisma/client';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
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

  /** Majburiy email — asosiy kirish identifikatori; tasdiqlash havolasi yuboriladi */
  @IsEmail({}, { message: "Email manzil formati noto'g'ri" })
  @MaxLength(254)
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;

  /** super_admin yaratib bo'lmaydi; admin'ni faqat super_admin qo'shadi */
  @IsEnum(Role)
  role: Role;

  /** student uchun: darhol guruhga biriktirish */
  @IsOptional()
  @IsString()
  groupId?: string;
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
