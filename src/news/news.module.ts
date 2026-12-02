import { Module } from '@nestjs/common';
import { PostImageModule } from '../post-images/post-image.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { NewsController } from './news.controller.js';
import { NewsService } from './news.service.js';

@Module({
  imports: [PrismaModule, PostImageModule],
  controllers: [NewsController],
  providers: [NewsService],
})
export class NewsModule {}
