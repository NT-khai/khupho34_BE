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
import type { AuthUser } from '../authentication/auth-payload.js';
import { SuperAdminGuard } from '../authentication/super-admin.guard.js';
import {
  requireJson,
  UnsignedBigIntIdPipe,
} from '../common/request-validation.js';
import { CreatePostDto, UpdatePostDto } from './post.dto.js';
import { PostService } from './post.service.js';

const postId = new UnsignedBigIntIdPipe('post');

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
  constructor(private readonly posts: PostService) {}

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
  list() {
    return this.posts.list();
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
