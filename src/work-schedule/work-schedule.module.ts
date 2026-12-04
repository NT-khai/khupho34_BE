import { Module } from '@nestjs/common';
import { AuthModule } from '../authentication/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { WorkScheduleController } from './work-schedule.controller.js';
import { WorkScheduleService } from './work-schedule.service.js';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [WorkScheduleController],
  providers: [WorkScheduleService],
})
export class WorkScheduleModule {}
