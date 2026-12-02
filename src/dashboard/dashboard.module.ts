import { Module } from '@nestjs/common';
import { AuthModule } from '../authentication/auth.module.js';
import { FeedbackModule } from '../feedback/feedback.module.js';
import { PresenceModule } from '../presence/presence.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

@Module({
  imports: [AuthModule, PrismaModule, FeedbackModule, PresenceModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
