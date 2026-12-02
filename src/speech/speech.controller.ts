import {
  Body,
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  StreamableFile,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request, Response } from 'express';
import { SuperAdminGuard } from '../authentication/super-admin.guard.js';
import { requireJson } from '../common/request-validation.js';
import { CreateSpeechDto } from './speech.dto.js';
import { SpeechService } from './speech.service.js';

@Controller('speech')
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
export class SpeechController {
  constructor(private readonly speech: SpeechService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async create(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    )
    input: CreateSpeechDto,
  ): Promise<StreamableFile> {
    requireJson(request);
    const abort = new AbortController();
    const onClose = () => abort.abort();
    response.once('close', onClose);
    try {
      const audio = await this.speech.convert(input, abort.signal);
      return new StreamableFile(
        audio,
        input.merge === false
          ? {
              type: 'application/zip',
              disposition: 'attachment; filename="giong-noi.zip"',
            }
          : {
              type: 'audio/mpeg',
              disposition: 'attachment; filename="giong-noi.mp3"',
            },
      );
    } finally {
      response.off('close', onClose);
    }
  }
}
