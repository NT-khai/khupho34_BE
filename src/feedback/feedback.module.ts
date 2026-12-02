import { Module } from '@nestjs/common';
import { AuthModule } from '../authentication/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import {
  FeedbackController,
  PublicFeedbackController,
} from './feedback.controller.js';
import { FeedbackService } from './feedback.service.js';
import { FeedbackNotifications } from './feedback-notifications.js';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [FeedbackController, PublicFeedbackController],
  providers: [FeedbackService, FeedbackNotifications],
  exports: [FeedbackNotifications],
})
export class FeedbackModule {}
