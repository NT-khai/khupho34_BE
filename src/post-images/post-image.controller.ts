import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  StreamableFile,
  UnsupportedMediaTypeException,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { SuperAdminGuard } from '../authentication/super-admin.guard.js';
import {
  requireJson,
  UnsignedBigIntIdPipe,
} from '../common/request-validation.js';
import { UpdatePostImageDto } from './post-image.dto.js';
import { PostImageService } from './post-image.service.js';
import { maxImageBytes, maxImagesPerUpload } from './post-image-upload.js';
import { postImageContentType, PostImageStorage, postImageFileRoute } from './post-image.storage.js';

const postId = new UnsignedBigIntIdPipe('post');
const imageId = new UnsignedBigIntIdPipe('post image');

@Controller('posts/:postId/images')
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class PostImageController {
  constructor(private readonly images: PostImageService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(
    FilesInterceptor('images', maxImagesPerUpload, {
      // Multer rejects at the limit. Allow exactly 2 MiB and reject bytes beyond it.
      limits: {
        fileSize: maxImageBytes + 1,
        files: maxImagesPerUpload,
        fields: 0,
      },
    }),
  )
  upload(
    @Req() request: Request,
    @Param('postId', postId) id: bigint,
    @UploadedFiles() files: { buffer: Buffer }[] = [],
  ) {
    if (!request.is('multipart/form-data')) {
      throw new UnsupportedMediaTypeException('Expected multipart/form-data.');
    }
    // A cross-origin HTML form cannot set this header on a cookie-authenticated upload.
    if (request.get('X-Requested-With') !== 'XMLHttpRequest') {
      throw new ForbiddenException(
        'X-Requested-With: XMLHttpRequest is required.',
      );
    }
    return this.images.upload(id, files);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Param('postId', postId) id: bigint) {
    return this.images.list(id);
  }

  @Get(':imageId')
  @Header('Cache-Control', 'no-store')
  get(
    @Param('postId', postId) id: bigint,
    @Param('imageId', imageId) image: bigint,
  ) {
    return this.images.get(id, image);
  }

  @Patch(':imageId')
  @Header('Cache-Control', 'no-store')
  update(
    @Req() request: Request,
    @Param('postId', postId) id: bigint,
    @Param('imageId', imageId) image: bigint,
    @Body() input: UpdatePostImageDto,
  ) {
    requireJson(request);
    return this.images.update(id, image, input);
  }

  @Delete(':imageId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async remove(
    @Param('postId', postId) id: bigint,
    @Param('imageId', imageId) image: bigint,
  ): Promise<void> {
    await this.images.remove(id, image);
  }
}

@Controller(postImageFileRoute)
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
export class PostImageFileController {
  constructor(private readonly storage: PostImageStorage) {}

  @Get(':filename')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async get(@Param('filename') filename: string): Promise<StreamableFile> {
    return new StreamableFile(await this.storage.stream(filename), {
      type: postImageContentType(filename),
    });
  }
}
