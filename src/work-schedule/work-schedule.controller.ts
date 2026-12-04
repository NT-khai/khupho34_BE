import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { SuperAdminGuard } from '../authentication/super-admin.guard.js';
import {
  requireJson,
  UnsignedBigIntIdPipe,
} from '../common/request-validation.js';
import {
  CreateWorkScheduleDto,
  UpdateWorkScheduleDto,
  UpdateWorkWeekStatusDto,
} from './work-schedule.dto.js';
import { WorkScheduleService } from './work-schedule.service.js';

const resourceId = new UnsignedBigIntIdPipe('work schedule');

@Controller('work-schedules')
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class WorkScheduleController {
  constructor(private readonly schedules: WorkScheduleService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Req() request: Request, @Body() input: CreateWorkScheduleDto) {
    requireJson(request);
    return this.schedules.create(input);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query('page') page?: string) {
    return this.schedules.list(page);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', resourceId) id: bigint) {
    return this.schedules.get(id);
  }

  @Patch('week-status')
  @Header('Cache-Control', 'no-store')
  updateWeekStatus(
    @Req() request: Request,
    @Body() input: UpdateWorkWeekStatusDto,
  ) {
    requireJson(request);
    return this.schedules.updateWeekStatus(input);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  update(
    @Req() request: Request,
    @Param('id', resourceId) id: bigint,
    @Body() input: UpdateWorkScheduleDto,
  ) {
    requireJson(request);
    return this.schedules.update(id, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  remove(@Param('id', resourceId) id: bigint) {
    return this.schedules.remove(id);
  }
}
