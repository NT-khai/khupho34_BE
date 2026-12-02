import { Module } from '@nestjs/common';
import { AuthModule } from '../authentication/auth.module.js';
import { PostImageModule } from '../post-images/post-image.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import {
  PopupNotificationController,
  PublicPopupNotificationController,
} from './popup-notification.controller.js';
import { PopupNotificationService } from './popup-notification.service.js';

@Module({
  imports: [AuthModule, PrismaModule, PostImageModule],
  controllers: [PopupNotificationController, PublicPopupNotificationController],
  providers: [PopupNotificationService],
})
export class PopupNotificationModule {}
