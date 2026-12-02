import { Transform } from 'class-transformer';
import {
  IsArray,
  IsOptional,
  IsString,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';

class PostDetailsDto {
  @IsOptional()
  @IsString()
  authorId?: string | null;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 500)
  thumbnailUrl?: string | null;

  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @IsString({ each: true })
  @Length(1, 500, { each: true })
  @Matches(/\S/, { each: true })
  imageUrls?: string[];
}

export class CreatePostDto extends PostDetailsDto {
  @IsString()
  categoryId!: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 255)
  title!: string;

  @IsString()
  @Matches(/\S/)
  content!: string;
}

export class UpdatePostDto extends PostDetailsDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  categoryId?: string;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 255)
  title?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Matches(/\S/)
  content?: string;
}
