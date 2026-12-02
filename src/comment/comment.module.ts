import { Module } from '@nestjs/common';
import { AuthModule } from '../authentication/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { CommentController } from './comment.controller.js';
import { CommentService } from './comment.service.js';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [CommentController],
  providers: [CommentService],
  exports: [CommentService],
})
export class CommentModule {}
