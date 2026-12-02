import { BadRequestException, Injectable } from '@nestjs/common';
import { PostImageStorage } from '../post-images/post-image.storage.js';
import {
  type PostImageUpload,
  withPostImageUploads,
} from '../post-images/post-image-upload.js';
import type { CreatePostDto, UpdatePostDto } from './post.dto.js';
import { PostService } from './post.service.js';

type MediaSelection = { gallery?: unknown; cover?: unknown };
type MediaReference = string | number;

function resolveSelection(
  selection: MediaSelection,
  allowed: Set<string>,
  fileCount: number,
) {
  const usedFiles = new Set<number>();
  function reference(value: unknown): MediaReference {
    if (typeof value === 'string' && allowed.has(value)) return value;
    if (
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= 0 &&
      value < fileCount
    ) {
      usedFiles.add(value);
      return value;
    }
    throw new BadRequestException(
      'The selected image does not belong to this post or upload.',
    );
  }

  if (selection.gallery !== undefined && !Array.isArray(selection.gallery)) {
    throw new BadRequestException('gallery must be an array.');
  }
  const gallery = selection.gallery?.map(reference);
  const cover =
    selection.cover == null ? selection.cover : reference(selection.cover);
  if (usedFiles.size !== fileCount) {
    throw new BadRequestException(
      'Every uploaded file must be included in the gallery or selected as the cover.',
    );
  }
  return (urls: string[]) => {
    const url = (value: MediaReference) =>
      typeof value === 'string' ? value : urls[value];
    return {
      imageUrls: gallery?.map(url),
      thumbnailUrl: cover == null ? cover : url(cover),
    };
  };
}

@Injectable()
export class PostEditorService {
  constructor(
    private readonly posts: PostService,
    private readonly storage: PostImageStorage,
  ) {}

  create(
    input: CreatePostDto,
    media: MediaSelection,
    files: PostImageUpload[],
    userId: string,
  ) {
    const resolve = resolveSelection(media, new Set(), files.length);
    const { title, content, categoryId, authorId } = input;
    return withPostImageUploads(this.storage, files, (urls) =>
      this.posts.create(
        { title, content, categoryId, authorId, ...resolve(urls) },
        userId,
      ),
    );
  }

  async update(
    id: bigint,
    input: UpdatePostDto,
    media: MediaSelection,
    files: PostImageUpload[],
  ) {
    if (
      media.gallery === undefined &&
      media.cover === undefined &&
      files.length === 0
    ) {
      return this.posts.update(id, input);
    }
    const current = await this.posts.get(id);
    const allowed = new Set(current.imageUrls);
    if (current.thumbnailUrl) allowed.add(current.thumbnailUrl);
    const resolve = resolveSelection(media, allowed, files.length);
    const { title, content, categoryId, authorId } = input;
    return withPostImageUploads(this.storage, files, (urls) =>
      this.posts.update(id, {
        title,
        content,
        categoryId,
        authorId,
        ...resolve(urls),
      }),
    );
  }
}
