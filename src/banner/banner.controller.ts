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
  UploadedFile,
  UseInterceptors,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { editorFile, readFileEditor, validateFileEditor } from '../common/file-editor.js';
import { PostImageStorage } from '../post-images/post-image.storage.js';
import { maxImageBytes, type PostImageUpload, withPostImageUploads } from '../post-images/post-image-upload.js';
import { SuperAdminGuard } from '../authentication/super-admin.guard.js';
import {
  requireJson,
  UnsignedBigIntIdPipe,
} from '../common/request-validation.js';
import { CreateBannerDto, UpdateBannerDto } from './banner.dto.js';
import { BannerService } from './banner.service.js';

const resourceId = new UnsignedBigIntIdPipe('banner');
const imageEditor = editorFile(maxImageBytes);

@Controller('banners')
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class BannerController {
  constructor(private readonly banners: BannerService, private readonly storage: PostImageStorage) {}

  @Post('editor')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(imageEditor)
  createFromEditor(@Req() request: Request, @Body('payload') payload: unknown, @UploadedFile() file?: PostImageUpload) {
    const input = readFileEditor(request, payload, 'imageUrl');
    if (!file) throw new BadRequestException('Choose a banner image.');
    return withPostImageUploads(this.storage, file ? [file] : [], async ([url]) =>
      this.banners.create(await validateFileEditor({ ...input, imageUrl: url }, CreateBannerDto)),
    );
  }

  @Patch(':id/editor')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(imageEditor)
  updateFromEditor(@Req() request: Request, @Param('id', resourceId) id: bigint, @Body('payload') payload: unknown, @UploadedFile() file?: PostImageUpload) {
    const input = readFileEditor(request, payload, 'imageUrl');
    return withPostImageUploads(this.storage, file ? [file] : [], async ([url]) =>
      this.banners.update(id, await validateFileEditor({ ...input, imageUrl: url }, UpdateBannerDto)),
    );
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Req() request: Request, @Body() input: CreateBannerDto) {
    requireJson(request);
    return this.banners.create(input);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query('page') page?: string) {
    return this.banners.list(page);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', resourceId) id: bigint) {
    return this.banners.get(id);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  update(
    @Req() request: Request,
    @Param('id', resourceId) id: bigint,
    @Body() input: UpdateBannerDto,
  ) {
    requireJson(request);
    return this.banners.update(id, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async remove(@Param('id', resourceId) id: bigint): Promise<void> {
    await this.banners.remove(id);
  }
}
