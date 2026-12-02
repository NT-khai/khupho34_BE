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
import { CreateFeedbackDto, UpdateFeedbackDto } from './feedback.dto.js';
import { FeedbackService } from './feedback.service.js';

const resourceId = new UnsignedBigIntIdPipe('feedback');

@Controller('feedbacks')
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class FeedbackController {
  constructor(private readonly feedbacks: FeedbackService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Req() request: Request, @Body() input: CreateFeedbackDto) {
    requireJson(request);
    return this.feedbacks.create(input);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list() {
    return this.feedbacks.list();
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', resourceId) id: bigint) {
    return this.feedbacks.get(id);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  update(
    @Req() request: Request,
    @Param('id', resourceId) id: bigint,
    @Body() input: UpdateFeedbackDto,
  ) {
    requireJson(request);
    return this.feedbacks.update(id, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async remove(@Param('id', resourceId) id: bigint): Promise<void> {
    await this.feedbacks.remove(id);
  }
}
