import { Module } from '@nestjs/common';
import { AuthModule } from '../authentication/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AppearanceController, PublicAppearanceController } from './appearance.controller.js';
import { AppearanceService } from './appearance.service.js';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [AppearanceController, PublicAppearanceController],
  providers: [AppearanceService],
})
export class AppearanceModule {}
