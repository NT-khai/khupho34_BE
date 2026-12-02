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
import { CreateCategoryDto, UpdateCategoryDto } from './category.dto.js';
import { CategoryService } from './category.service.js';

const categoryId = new UnsignedBigIntIdPipe('category');
const imageEditor = editorFile(maxImageBytes);

@Controller('categories')
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class CategoryController {
  constructor(private readonly categories: CategoryService, private readonly storage: PostImageStorage) {}

  @Post('editor')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(imageEditor)
  createFromEditor(@Req() request: Request, @Body('payload') payload: unknown, @UploadedFile() file?: PostImageUpload) {
    const input = readFileEditor(request, payload, 'logoUrl');
    return withPostImageUploads(this.storage, file ? [file] : [], async ([url]) =>
      this.categories.create(await validateFileEditor({ ...input, logoUrl: url }, CreateCategoryDto)),
    );
  }

  @Patch(':id/editor')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(imageEditor)
  updateFromEditor(@Req() request: Request, @Param('id', categoryId) id: bigint, @Body('payload') payload: unknown, @UploadedFile() file?: PostImageUpload) {
    const input = readFileEditor(request, payload, 'logoUrl');
    const { removeFile, ...fields } = input;
    if (removeFile !== undefined && (removeFile !== true || file)) {
      throw new BadRequestException('Choose a replacement logo or remove the current one.');
    }
    return withPostImageUploads(this.storage, file ? [file] : [], async ([url]) =>
      this.categories.update(id, await validateFileEditor({ ...fields, logoUrl: removeFile ? null : url }, UpdateCategoryDto)),
    );
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Req() request: Request, @Body() input: CreateCategoryDto) {
    requireJson(request);
    return this.categories.create(input);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query('page') page?: string) {
    return this.categories.list(page);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', categoryId) id: bigint) {
    return this.categories.get(id);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  update(
    @Req() request: Request,
    @Param('id', categoryId) id: bigint,
    @Body() input: UpdateCategoryDto,
  ) {
    requireJson(request);
    return this.categories.update(id, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async remove(@Param('id', categoryId) id: bigint): Promise<void> {
    await this.categories.remove(id);
  }
}
