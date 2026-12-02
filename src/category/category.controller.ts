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
import { CreateCategoryDto, UpdateCategoryDto } from './category.dto.js';
import { CategoryService } from './category.service.js';

const categoryId = new UnsignedBigIntIdPipe('category');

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
  constructor(private readonly categories: CategoryService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Req() request: Request, @Body() input: CreateCategoryDto) {
    requireJson(request);
    return this.categories.create(input);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list() {
    return this.categories.list();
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
