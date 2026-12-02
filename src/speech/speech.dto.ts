import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  Length,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export class CreateSpeechDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 20_000)
  text!: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['vi-VN-HoaiMyNeural', 'vi-VN-NamMinhNeural'])
  voice?: 'vi-VN-HoaiMyNeural' | 'vi-VN-NamMinhNeural';

  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(-50)
  @Max(100)
  rate?: number;

  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  merge?: boolean;
}
