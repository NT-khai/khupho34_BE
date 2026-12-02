import { Module } from '@nestjs/common';
import { AuthModule } from '../authentication/auth.module.js';
import { PostImageModule } from '../post-images/post-image.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { BannerController } from './banner.controller.js';
import { BannerService } from './banner.service.js';

@Module({
  imports: [AuthModule, PrismaModule, PostImageModule],
  controllers: [BannerController],
  providers: [BannerService],
})
export class BannerModule {}
