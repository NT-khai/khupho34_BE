import { Module } from '@nestjs/common';
import { AuthModule } from '../authentication/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ResolutionController } from './resolution.controller.js';
import { ResolutionService } from './resolution.service.js';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [ResolutionController],
  providers: [ResolutionService],
})
export class ResolutionModule {}
