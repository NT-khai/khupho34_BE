import { Controller, Get, Header, Param, StreamableFile } from '@nestjs/common';
import { UnsignedBigIntIdPipe } from '../common/request-validation.js';
import { NewsService } from './news.service.js';

const postId = new UnsignedBigIntIdPipe('post');

@Controller('public/news')
export class NewsController {
  constructor(private readonly news: NewsService) {}

  @Get('categories')
  listCategories() {
    return this.news.listCategories();
  }

  @Get('categories/:slug')
  getCategory(@Param('slug') slug: string) {
    return this.news.getCategory(slug);
  }

  @Get('posts')
  listLatestPosts() {
    return this.news.listLatestPosts();
  }

  @Get('categories/:slug/posts/:id')
  getPost(@Param('slug') slug: string, @Param('id', postId) id: bigint) {
    return this.news.getPost(slug, id);
  }

  @Get('images/:filename')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async getImage(@Param('filename') filename: string): Promise<StreamableFile> {
    return new StreamableFile(await this.news.streamImage(filename), {
      type: 'image/webp',
    });
  }
}
