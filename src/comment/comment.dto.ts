import { Transform } from 'class-transformer';
import { IsString, Length, ValidateIf } from 'class-validator';

export class CreateCommentDto {
  @IsString()
  @Length(1, 150)
  fullName!: string;

  @IsString()
  @Length(1, 40)
  phone!: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 16_000)
  content!: string;
}

export class UpdateCommentDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Length(1, 150)
  fullName?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Length(1, 40)
  phone?: string;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 16_000)
  content?: string;
}
