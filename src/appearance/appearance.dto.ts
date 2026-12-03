import { IsBoolean, IsEnum } from 'class-validator';
import { site_appearance_effect } from '../generated/prisma/enums.js';

export class UpdateAppearanceDto {
  @IsEnum(site_appearance_effect)
  effect!: site_appearance_effect;

  @IsBoolean()
  mourning!: boolean;
}
