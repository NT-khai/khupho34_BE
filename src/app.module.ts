import { Module } from '@nestjs/common';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AppearanceModule } from './appearance/appearance.module.js';
import { AuthModule } from './authentication/auth.module.js';
import { BannerModule } from './banner/banner.module.js';
import { CategoryModule } from './category/category.module.js';
import { CommentModule } from './comment/comment.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { FeedbackModule } from './feedback/feedback.module.js';
import { NewsModule } from './news/news.module.js';
import { PopupNotificationModule } from './popup-notification/popup-notification.module.js';
import { PostModule } from './post/post.module.js';
import { PostImageModule } from './post-images/post-image.module.js';
import { PresenceModule } from './presence/presence.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ResolutionModule } from './resolution/resolution.module.js';
import { SpeechModule } from './speech/speech.module.js';
import { UserModule } from './user/user.module.js';
import { WorkScheduleModule } from './work-schedule/work-schedule.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    PrismaModule,
    PresenceModule,
    AuthModule,
    UserModule,
    CategoryModule,
    CommentModule,
    FeedbackModule,
    ResolutionModule,
    BannerModule,
    PopupNotificationModule,
    PostModule,
    PostImageModule,
    NewsModule,
    AppearanceModule,
    SpeechModule,
    DashboardModule,
    WorkScheduleModule,
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'api',
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
