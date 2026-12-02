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
import { CreateCommentDto, UpdateCommentDto } from './comment.dto.js';
import { CommentService } from './comment.service.js';

const postId = new UnsignedBigIntIdPipe('post');
const commentId = new UnsignedBigIntIdPipe('comment');

@Controller('posts/:postId/comments')
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class CommentController {
  constructor(private readonly comments: CommentService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  create(
    @Req() request: Request,
    @Param('postId', postId) post: bigint,
    @Body() input: CreateCommentDto,
  ) {
    requireJson(request);
    return this.comments.create(post, input);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Param('postId', postId) post: bigint) {
    return this.comments.list(post);
  }

  @Get(':commentId')
  @Header('Cache-Control', 'no-store')
  get(
    @Param('postId', postId) post: bigint,
    @Param('commentId', commentId) id: bigint,
  ) {
    return this.comments.get(post, id);
  }

  @Patch(':commentId')
  @Header('Cache-Control', 'no-store')
  update(
    @Req() request: Request,
    @Param('postId', postId) post: bigint,
    @Param('commentId', commentId) id: bigint,
    @Body() input: UpdateCommentDto,
  ) {
    requireJson(request);
    return this.comments.update(post, id, input);
  }

  @Delete(':commentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async remove(
    @Param('postId', postId) post: bigint,
    @Param('commentId', commentId) id: bigint,
  ): Promise<void> {
    await this.comments.remove(post, id);
  }
}
