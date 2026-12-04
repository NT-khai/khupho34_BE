import { Injectable } from '@nestjs/common';
import { MediaStorage } from '../common/media-storage.js';

export const postImageFileRoute = 'uploads/post-images';

export function postImageContentType(filename: string): 'image/png' | 'image/webp' {
  return filename.endsWith('.png') ? 'image/png' : 'image/webp';
}

@Injectable()
export class PostImageStorage extends MediaStorage {
  constructor() {
    super(process.env.POST_IMAGE_UPLOAD_DIR || postImageFileRoute, 'post-images', ['.webp', '.png']);
  }
}
