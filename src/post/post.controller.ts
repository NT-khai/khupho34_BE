import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  Get,
  ForbiddenException,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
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
import type { AuthUser } from '../authentication/auth-payload.js';
import { SuperAdminGuard } from '../authentication/super-admin.guard.js';
import {
  requireJson,
  UnsignedBigIntIdPipe,
} from '../common/request-validation.js';
import {
  maxImageBytes,
  maxImagesPerUpload,
  type PostImageUpload,
} from '../post-images/post-image-upload.js';
import { PostEditorService } from './post-editor.service.js';
import { CreatePostDto, UpdatePostDto } from './post.dto.js';
import { PostService } from './post.service.js';

const postId = new UnsignedBigIntIdPipe('post');
const editorFiles = FilesInterceptor('images', maxImagesPerUpload, {
  limits: {
    fileSize: maxImageBytes + 1,
    files: maxImagesPerUpload,
    fields: 1,
    fieldSize: 512 * 1024,
  },
});
const editorValidation = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
});

async function readEditorPayload<T extends CreatePostDto | UpdatePostDto>(
  request: Request,
  payload: unknown,
  dto: new () => T,
): Promise<{ input: T; gallery?: unknown; cover?: unknown }> {
  if (!request.is('multipart/form-data'))
    throw new UnsupportedMediaTypeException('Expected multipart/form-data.');
  if (request.get('X-Requested-With') !== 'XMLHttpRequest') {
    throw new ForbiddenException(
      'X-Requested-With: XMLHttpRequest is required.',
    );
  }
  let decoded: unknown;
  try {
    if (typeof payload === 'string') decoded = JSON.parse(payload);
  } catch {
    throw new BadRequestException('payload must be a JSON object.');
  }
  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
    throw new BadRequestException('payload must be a JSON object.');
  }
  const { gallery, cover, ...post } = decoded as Record<string, unknown>;
  if ('imageUrls' in post || 'thumbnailUrl' in post) {
    throw new BadRequestException('Use gallery and cover to select images.');
  }
  const input: T = await editorValidation.transform(post, {
    type: 'body',
    metatype: dto,
  });
  return { input, gallery, cover };
}

@Controller('posts')
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class PostController {
  constructor(
    private readonly posts: PostService,
    private readonly editor: PostEditorService,
  ) {}

  @Post('editor')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(editorFiles)
  async createFromEditor(
    @Req() request: Request & { user: AuthUser },
    @Body('payload') payload: unknown,
    @UploadedFiles() files: PostImageUpload[] = [],
  ) {
    const { input, ...media } = await readEditorPayload(
      request,
      payload,
      CreatePostDto,
    );
    return this.editor.create(input, media, files, request.user.id);
  }

  @Patch(':id/editor')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(editorFiles)
  async updateFromEditor(
    @Req() request: Request,
    @Param('id', postId) id: bigint,
    @Body('payload') payload: unknown,
    @UploadedFiles() files: PostImageUpload[] = [],
  ) {
    const { input, ...media } = await readEditorPayload(
      request,
      payload,
      UpdatePostDto,
    );
    return this.editor.update(id, input, media, files);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  create(
    @Req() request: Request & { user: AuthUser },
    @Body() input: CreatePostDto,
  ) {
    requireJson(request);
    return this.posts.create(input, request.user.id);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query('page') page?: string, @Query('q') query?: string) {
    return this.posts.list(page, query);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', postId) id: bigint) {
    return this.posts.get(id);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  update(
    @Req() request: Request,
    @Param('id', postId) id: bigint,
    @Body() input: UpdatePostDto,
  ) {
    requireJson(request);
    return this.posts.update(id, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async remove(@Param('id', postId) id: bigint): Promise<void> {
    await this.posts.remove(id);
  }
}
