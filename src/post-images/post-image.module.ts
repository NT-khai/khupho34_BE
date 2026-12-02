import { Module } from '@nestjs/common';
import { AuthModule } from '../authentication/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import {
  PostImageController,
  PostImageFileController,
} from './post-image.controller.js';
import { PostImageService } from './post-image.service.js';
import { PostImageStorage } from './post-image.storage.js';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [PostImageController, PostImageFileController],
  providers: [PostImageService, PostImageStorage],
  exports: [PostImageStorage],
})
export class PostImageModule {}
