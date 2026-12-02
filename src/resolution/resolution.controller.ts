import {
  BadRequestException,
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
  StreamableFile,
  UploadedFile,
  UseInterceptors,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { editorFile, readFileEditor, validateFileEditor } from '../common/file-editor.js';
import { SuperAdminGuard } from '../authentication/super-admin.guard.js';
import {
  requireJson,
  UnsignedBigIntIdPipe,
} from '../common/request-validation.js';
import { CreateResolutionDto, UpdateResolutionDto } from './resolution.dto.js';
import { ResolutionService } from './resolution.service.js';
import { maxResolutionBytes, resolutionFileRoute, ResolutionStorage } from './resolution-storage.js';

const resourceId = new UnsignedBigIntIdPipe('resolution');
const pdfEditor = editorFile(maxResolutionBytes);

@Controller('resolutions')
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class ResolutionController {
  constructor(private readonly resolutions: ResolutionService, private readonly storage: ResolutionStorage) {}

  @Post('editor')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(pdfEditor)
  createFromEditor(@Req() request: Request, @Body('payload') payload: unknown, @UploadedFile() file?: { buffer: Buffer }) {
    const input = readFileEditor(request, payload, 'pdfUrl');
    if (!file) throw new BadRequestException('Choose a PDF file.');
    return this.storage.withPdf(file, async (url) =>
      this.resolutions.create(await validateFileEditor({ ...input, pdfUrl: url }, CreateResolutionDto)),
    );
  }

  @Patch(':id/editor')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(pdfEditor)
  updateFromEditor(@Req() request: Request, @Param('id', resourceId) id: bigint, @Body('payload') payload: unknown, @UploadedFile() file?: { buffer: Buffer }) {
    const input = readFileEditor(request, payload, 'pdfUrl');
    return this.storage.withPdf(file, async (url) =>
      this.resolutions.update(id, await validateFileEditor({ ...input, pdfUrl: url }, UpdateResolutionDto)),
    );
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Req() request: Request, @Body() input: CreateResolutionDto) {
    requireJson(request);
    return this.resolutions.create(input);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query('page') page?: string) {
    return this.resolutions.list(page);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', resourceId) id: bigint) {
    return this.resolutions.get(id);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  update(
    @Req() request: Request,
    @Param('id', resourceId) id: bigint,
    @Body() input: UpdateResolutionDto,
  ) {
    requireJson(request);
    return this.resolutions.update(id, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async remove(@Param('id', resourceId) id: bigint): Promise<void> {
    await this.resolutions.remove(id);
  }
}

@Controller(resolutionFileRoute)
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
export class ResolutionFileController {
  constructor(private readonly storage: ResolutionStorage) {}

  @Get(':filename')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async serve(@Param('filename') filename: string, @Query('inline') inline?: string) {
    return new StreamableFile(await this.storage.stream(filename), {
      type: 'application/pdf',
      disposition: `${inline === '1' ? 'inline' : 'attachment'}; filename="nghi-quyet.pdf"`,
    });
  }
}

@Controller('public/resolutions')
export class PublicResolutionController {
  constructor(
    private readonly resolutions: ResolutionService,
    private readonly storage: ResolutionStorage,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query('page') page?: string) {
    return this.resolutions.list(page);
  }

  @Get('files/:filename')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async viewInline(@Param('filename') filename: string) {
    await this.resolutions.assertPublicPdf(filename);
    return new StreamableFile(await this.storage.stream(filename), {
      type: 'application/pdf',
      disposition: 'inline; filename="nghi-quyet.pdf"',
    });
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', resourceId) id: bigint) {
    return this.resolutions.get(id);
  }

  @Post(':id/like')
  @Header('Cache-Control', 'no-store')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  like(@Param('id', resourceId) id: bigint) {
    return this.resolutions.like(id);
  }

  @Delete(':id/like')
  @Header('Cache-Control', 'no-store')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  unlike(@Param('id', resourceId) id: bigint) {
    return this.resolutions.unlike(id);
  }
}
