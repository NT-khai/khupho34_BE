import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type comments } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  normalizeCommentName,
  normalizeCommentPhone,
  parseCommentPhone,
} from './comment-input.js';
import type { CreateCommentDto, UpdateCommentDto } from './comment.dto.js';

const commentOrder: Prisma.commentsOrderByWithRelationInput[] = [
  { created_at: 'desc' },
  { id: 'desc' },
];
const minuteMs = 60_000;
const duplicateWindowMs = 10 * minuteMs;
const maxCommentsPerMinute = 3;

function toResponse(comment: comments) {
  return {
    id: comment.id.toString(),
    postId: comment.post_id.toString(),
    fullName: comment.full_name,
    phone: comment.phone,
    content: comment.content,
    likesCount: comment.likes_count,
    createdAt: comment.created_at,
    updatedAt: comment.updated_at,
  };
}

function comparisonText(content: string): string {
  return content.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

async function lockPost(transaction: Prisma.TransactionClient, postId: bigint) {
  const rows = await transaction.$queryRaw<
    { id: bigint }[]
  >`SELECT id FROM posts WHERE id = ${postId} FOR UPDATE`;
  if (!rows.length) throw new NotFoundException('Post not found.');
}

function rethrowMissingComment(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2025'
  ) {
    throw new NotFoundException('Comment not found.');
  }
  throw error;
}

async function checkCommentSpam(
  transaction: Prisma.TransactionClient,
  postId: bigint,
  phone: string,
  content: string,
  currentId?: bigint,
) {
  const now = Date.now();
  const recent = await transaction.comments.findMany({
    where: {
      post_id: postId,
      phone: { in: [phone, '0' + phone.slice(3)] },
      id: currentId === undefined ? undefined : { not: currentId },
      created_at: { gte: new Date(now - duplicateWindowMs) },
    },
    select: { content: true, created_at: true },
  });
  const normalized = comparisonText(content);
  if (
    recent.some((comment) => comparisonText(comment.content) === normalized)
  ) {
    throw new ConflictException(
      'This phone number already posted the same comment recently.',
    );
  }
  if (
    currentId === undefined &&
    recent.filter((comment) => comment.created_at.getTime() >= now - minuteMs)
      .length >= maxCommentsPerMinute
  ) {
    throw new HttpException(
      'Too many comments from this phone number.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

@Injectable()
export class CommentService {
  constructor(private readonly prisma: PrismaService) {}

  async create(postId: bigint, input: CreateCommentDto) {
    const fullName = normalizeCommentName(input.fullName);
    const phone = normalizeCommentPhone(input.phone);
    const comment = await this.prisma.client.$transaction(
      async (transaction) => {
        await lockPost(transaction, postId);
        await checkCommentSpam(transaction, postId, phone, input.content);
        return transaction.comments.create({
          data: {
            post_id: postId,
            full_name: fullName,
            phone,
            content: input.content,
          },
        });
      },
    );
    return toResponse(comment);
  }

  async list(postId: bigint) {
    const post = await this.prisma.client.posts.findUnique({
      where: { id: postId },
      select: { comments: { orderBy: commentOrder } },
    });
    if (!post) throw new NotFoundException('Post not found.');
    return post.comments.map(toResponse);
  }

  async get(postId: bigint, id: bigint) {
    const comment = await this.prisma.client.comments.findUnique({
      where: { id, post_id: postId },
    });
    if (!comment) throw new NotFoundException('Comment not found.');
    return toResponse(comment);
  }

  async update(postId: bigint, id: bigint, input: UpdateCommentDto) {
    const { fullName, phone, content } = input;
    if (
      fullName === undefined &&
      phone === undefined &&
      content === undefined
    ) {
      throw new BadRequestException(
        'Provide at least one comment field to update.',
      );
    }
    const data = {
      full_name:
        fullName === undefined ? undefined : normalizeCommentName(fullName),
      phone: phone === undefined ? undefined : normalizeCommentPhone(phone),
      content,
      updated_at: new Date(),
    };
    const where = { id, post_id: postId };

    try {
      const comment = await this.prisma.client.$transaction(
        async (transaction) => {
          await lockPost(transaction, postId);
          const existing = await transaction.comments.findUnique({ where });
          if (!existing) throw new NotFoundException('Comment not found.');
          if (data.phone !== undefined || content !== undefined) {
            const checkedPhone =
              data.phone ?? parseCommentPhone(existing.phone);
            if (checkedPhone) {
              await checkCommentSpam(
                transaction,
                postId,
                checkedPhone,
                content ?? existing.content,
                id,
              );
            }
          }
          return transaction.comments.update({ where, data });
        },
      );
      return toResponse(comment);
    } catch (error) {
      rethrowMissingComment(error);
    }
  }

  async remove(postId: bigint, id: bigint): Promise<void> {
    try {
      await this.prisma.client.comments.delete({
        where: { id, post_id: postId },
        select: { id: true },
      });
    } catch (error) {
      rethrowMissingComment(error);
    }
  }
}
