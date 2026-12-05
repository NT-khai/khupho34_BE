import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { CommentModule } from '../comment/comment.module.js';
import { PostImageModule } from '../post-images/post-image.module.js';
import { PresenceModule } from '../presence/presence.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { NewsController } from './news.controller.js';
import { NewsService } from './news.service.js';
import { PublicPostCacheModule } from './public-post-cache.module.js';

@Module({
  imports: [
    PrismaModule,
    PostImageModule,
    CommentModule,
    PresenceModule,
    PublicPostCacheModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
  ],
  controllers: [NewsController],
  providers: [NewsService],
})
export class NewsModule {}
