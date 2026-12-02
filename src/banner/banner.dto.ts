import { IsEnum } from 'class-validator';
import { WebResourceUrl, WhenProvided } from '../common/resource-fields.js';
import { banners_status } from '../generated/prisma/enums.js';

class BannerOptionsDto {
  @WhenProvided()
  @IsEnum(banners_status)
  status?: banners_status;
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
