import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from '../authentication/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import {
  PublicResolutionController,
  ResolutionController,
  ResolutionFileController,
} from './resolution.controller.js';
import { ResolutionService } from './resolution.service.js';
import { ResolutionStorage } from './resolution-storage.js';

@Module({
  imports: [
    AuthModule,
    PrismaModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 30 }]),
  ],
  controllers: [
    ResolutionController,
    ResolutionFileController,
    PublicResolutionController,
  ],
  providers: [ResolutionService, ResolutionStorage],
})
export class ResolutionModule {}
