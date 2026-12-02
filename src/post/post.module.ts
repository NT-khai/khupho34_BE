import { Module } from '@nestjs/common';
import { AuthModule } from '../authentication/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PostController } from './post.controller.js';
import { PostService } from './post.service.js';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [PostController],
  providers: [PostService],
})
export class PostModule {}
