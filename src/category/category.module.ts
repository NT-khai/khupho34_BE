import { Module } from '@nestjs/common';
import { AuthModule } from '../authentication/auth.module.js';
import { PublicPostCacheModule } from '../news/public-post-cache.module.js';
import { PostImageModule } from '../post-images/post-image.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { CategoryController } from './category.controller.js';
import { CategoryService } from './category.service.js';

@Module({
  imports: [AuthModule, PrismaModule, PostImageModule, PublicPostCacheModule],
  controllers: [CategoryController],
  providers: [CategoryService],
})
export class CategoryModule {}
