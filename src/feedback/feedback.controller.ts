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
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { SuperAdminGuard } from '../authentication/super-admin.guard.js';
import {
  requireJson,
  UnsignedBigIntIdPipe,
} from '../common/request-validation.js';
import {
  CreateFeedbackDto,
  FeedbackSubmissionDto,
  UpdateFeedbackDto,
} from './feedback.dto.js';
import {
  feedbackImageSizeLimit,
  maxFeedbackImages,
} from './feedback-images.js';
import { FeedbackService } from './feedback.service.js';

const resourceId = new UnsignedBigIntIdPipe('feedback');
const imageId = new UnsignedBigIntIdPipe('feedback image');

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

  @Get(':id/images/:imageId')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async getImage(
    @Param('id', resourceId) feedback: bigint,
    @Param('imageId', imageId) image: bigint,
  ): Promise<StreamableFile> {
    return new StreamableFile(await this.feedbacks.getImage(feedback, image), {
      type: 'image/webp',
    });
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

@Controller('public/feedbacks')
export class PublicFeedbackController {
  constructor(private readonly feedbacks: FeedbackService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(
    FilesInterceptor('images', maxFeedbackImages, {
      limits: {
        fileSize: feedbackImageSizeLimit,
        files: maxFeedbackImages,
        fields: 5,
        fieldSize: 65_536,
      },
    }),
  )
  create(
    @Req() request: Request,
    @Body(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    )
    input: FeedbackSubmissionDto,
    @UploadedFiles() files: { buffer: Buffer }[] = [],
  ) {
    if (!request.is('multipart/form-data')) requireJson(request);
    return this.feedbacks.submit(input, files);
  }
}
