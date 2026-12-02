import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Post,
  Query,
  Req,
  StreamableFile,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { CreateCommentDto } from '../comment/comment.dto.js';
import {
  requireJson,
  UnsignedBigIntIdPipe,
} from '../common/request-validation.js';
import { PresenceService } from '../presence/presence.service.js';
import { postImageContentType } from '../post-images/post-image.storage.js';
import { NewsService } from './news.service.js';

const postId = new UnsignedBigIntIdPipe('post');

@Controller('public/news')
export class NewsController {
  constructor(
    private readonly news: NewsService,
    private readonly presence: PresenceService,
  ) {}

  @Post('presence')
  @Header('Cache-Control', 'no-store')
  pingPresence(@Body() body?: { visitorId?: unknown }) {
    return { activeVisitors: this.presence.ping(body?.visitorId) };
  }

  @Post('presence/leave')
  @Header('Cache-Control', 'no-store')
  leavePresence(@Body() body?: { visitorId?: unknown }) {
    this.presence.leave(body?.visitorId);
    return { ok: true };
  }

  @Get('banners')
  @Header('Cache-Control', 'no-store')
  listBanners() {
    return this.news.listBanners();
  }

  @Get('categories')
  listCategories() {
    return this.news.listCategories();
  }

  @Get('categories/:slug')
  @Header('Cache-Control', 'no-store')
  getCategory(
    @Param('slug') slug: string,
    @Query('q') query?: string,
    @Query('page') page?: string,
  ) {
    return this.news.getCategory(slug, query, page);
  }

  @Get('posts')
  @Header('Cache-Control', 'no-store')
  listLatestPosts(
    @Query('q') query?: string,
    @Query('page') page?: string,
  ) {
    return this.news.listLatestPosts(query, page);
  }

  @Get('categories/:slug/posts/:id')
  getPost(@Param('slug') slug: string, @Param('id', postId) id: bigint) {
    return this.news.getPost(slug, id);
  }

  @Post('posts/:id/like')
  @Header('Cache-Control', 'no-store')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  likePost(@Param('id', postId) id: bigint) {
    return this.news.likePost(id);
  }

  @Delete('posts/:id/like')
  @Header('Cache-Control', 'no-store')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  unlikePost(@Param('id', postId) id: bigint) {
    return this.news.unlikePost(id);
  }

  @Get('posts/:id/comments')
  @Header('Cache-Control', 'no-store')
  listPostComments(@Param('id', postId) id: bigint) {
    return this.news.listPostComments(id);
  }

  @Post('posts/:id/comments')
  @Header('Cache-Control', 'no-store')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UsePipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  )
  createPostComment(
    @Req() request: Request,
    @Param('id', postId) id: bigint,
    @Body() input: CreateCommentDto,
  ) {
    requireJson(request);
    return this.news.createPostComment(id, input);
  }

  @Get('images/:filename')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async getImage(@Param('filename') filename: string): Promise<StreamableFile> {
    return new StreamableFile(await this.news.streamImage(filename), {
      type: postImageContentType(filename),
    });
  }
}
