import { Module } from '@nestjs/common';
import { AuthModule } from '../authentication/auth.module.js';
import { PostImageModule } from '../post-images/post-image.module.js';
import { PublicPostCacheModule } from '../news/public-post-cache.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PostController } from './post.controller.js';
import { PostEditorService } from './post-editor.service.js';
import { PostService } from './post.service.js';

@Module({
  imports: [AuthModule, PrismaModule, PostImageModule, PublicPostCacheModule],
  controllers: [PostController],
  providers: [PostService, PostEditorService],
})
export class PostModule {}
