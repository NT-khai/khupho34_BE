import { Injectable } from '@nestjs/common';
import { LocalMediaStorage } from '../common/local-media-storage.js';

export const postImageFileRoute = 'uploads/post-images';

export function postImageContentType(filename: string): 'image/png' | 'image/webp' {
  return filename.endsWith('.png') ? 'image/png' : 'image/webp';
}

@Injectable()
export class PostImageStorage extends LocalMediaStorage {
  constructor() {
    super(process.env.POST_IMAGE_UPLOAD_DIR || postImageFileRoute, ['.webp', '.png']);
  }
}
