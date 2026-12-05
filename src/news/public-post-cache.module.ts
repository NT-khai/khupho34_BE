import { Module } from '@nestjs/common';
import { PublicPostCache } from './public-post-cache.js';

@Module({ providers: [PublicPostCache], exports: [PublicPostCache] })
export class PublicPostCacheModule {}
