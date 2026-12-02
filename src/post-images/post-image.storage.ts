import { Injectable } from '@nestjs/common';
import { LocalMediaStorage } from '../common/local-media-storage.js';

export const postImageFileRoute = 'uploads/post-images';

@Injectable()
export class PostImageStorage extends LocalMediaStorage {
  constructor() {
    super(process.env.POST_IMAGE_UPLOAD_DIR || postImageFileRoute, '.webp');
  }
}
