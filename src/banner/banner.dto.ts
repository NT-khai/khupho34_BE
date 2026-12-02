import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  maxUnsignedInt,
  WebResourceUrl,
  WhenProvided,
} from '../common/resource-fields.js';
import { banners_status } from '../generated/prisma/enums.js';

class BannerOptionsDto {
  @IsOptional()
  @WebResourceUrl()
  linkUrl?: string | null;

  @WhenProvided()
  @IsEnum(banners_status)
  status?: banners_status;

  @WhenProvided()
  @IsInt()
  @Min(0)
  @Max(maxUnsignedInt)
  sortOrder?: number;
}

export class CreateBannerDto extends BannerOptionsDto {
  @WebResourceUrl()
  imageUrl!: string;
}

export class UpdateBannerDto extends BannerOptionsDto {
  @WhenProvided()
  @WebResourceUrl()
  imageUrl?: string;
}
