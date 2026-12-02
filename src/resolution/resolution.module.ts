import { Module } from '@nestjs/common';
import { AuthModule } from '../authentication/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ResolutionController, ResolutionFileController } from './resolution.controller.js';
import { ResolutionService } from './resolution.service.js';
import { ResolutionStorage } from './resolution-storage.js';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [ResolutionController, ResolutionFileController],
  providers: [ResolutionService, ResolutionStorage],
})
export class ResolutionModule {}
