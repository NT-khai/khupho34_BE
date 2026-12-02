import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsString,
  Length,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { RegisterDto } from '../authentication/auth.dto.js';
import { users_role } from '../generated/prisma/enums.js';

export class CreateUserDto extends RegisterDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(users_role)
  role?: users_role;
}

export class UpdateUserDto {
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 100)
  fullName?: string;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(191)
  email?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Length(12, 128)
  password?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(users_role)
  role?: users_role;
}
