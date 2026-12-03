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
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { SuperAdminGuard } from '../authentication/super-admin.guard.js';
import {
  editorFile,
  readFileEditor,
  validateFileEditor,
} from '../common/file-editor.js';
import { UnsignedBigIntIdPipe } from '../common/request-validation.js';
import {
  maxImageBytes,
  type PostImageUpload,
  withPostImageUploads,
} from '../post-images/post-image-upload.js';
import {
  postImageContentType,
  PostImageStorage,
} from '../post-images/post-image.storage.js';
import {
  CreatePopupNotificationDto,
  UpdatePopupNotificationDto,
} from './popup-notification.dto.js';
import { PopupNotificationService } from './popup-notification.service.js';

const resourceId = new UnsignedBigIntIdPipe('popup notification');
const popupImage = editorFile(maxImageBytes, 32 * 1024);

@Controller('popup-notifications')
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
export class PopupNotificationController {
  constructor(
    private readonly popups: PopupNotificationService,
    private readonly storage: PostImageStorage,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query('page') page?: string) {
    return this.popups.list(page);
  }

  @Post('editor')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(popupImage)
  create(
    @Req() request: Request,
    @Body('payload') payload: unknown,
    @UploadedFile() file?: PostImageUpload,
  ) {
    const input = readFileEditor(request, payload, 'imageUrl');
    return withPostImageUploads(
      this.storage,
      file ? [file] : [],
      async ([imageUrl]) =>
        this.popups.create(
          await validateFileEditor(
            { ...input, imageUrl },
            CreatePopupNotificationDto,
          ),
        ),
    );
  }

  @Patch(':id/editor')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(popupImage)
  update(
    @Req() request: Request,
    @Param('id', resourceId) id: bigint,
    @Body('payload') payload: unknown,
    @UploadedFile() file?: PostImageUpload,
  ) {
    const { removeFile, ...input } = readFileEditor(
      request,
      payload,
      'imageUrl',
    );
    if (removeFile !== undefined && (removeFile !== true || file)) {
      throw new BadRequestException(
        'Send removeFile: true without a replacement image.',
      );
    }
    return withPostImageUploads(
      this.storage,
      file ? [file] : [],
      async ([imageUrl]) =>
        this.popups.update(
          id,
          await validateFileEditor(
            { ...input, imageUrl: removeFile ? null : imageUrl },
            UpdatePopupNotificationDto,
          ),
        ),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', resourceId) id: bigint): Promise<void> {
    await this.popups.remove(id);
  }
}

@Controller('public/popup-notifications')
export class PublicPopupNotificationController {
  constructor(private readonly popups: PopupNotificationService) {}

  @Get('active')
  @Header('Cache-Control', 'no-store')
  active() {
    return this.popups.active();
  }

  @Get('images/:filename')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async image(@Param('filename') filename: string) {
    return new StreamableFile(await this.popups.streamImage(filename), {
      type: postImageContentType(filename),
    });
  }
}
