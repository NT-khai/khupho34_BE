import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  comparisonText,
  duplicateSubmissionWindowMs,
  enforceSubmissionLimits,
  normalizeSenderName,
  normalizeSenderPhone,
  parseSenderPhone,
  senderPhoneVariants,
} from '../common/submission-validation.js';
import { Prisma, type feedbacks } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { rethrowRecordNotFound } from '../prisma/record-errors.js';
import type { CreateFeedbackDto, UpdateFeedbackDto } from './feedback.dto.js';

function toResponse(feedback: feedbacks) {
  return {
    id: feedback.id.toString(),
    title: feedback.title,
    content: feedback.content,
    imageUrl: feedback.image_url,
    senderName: feedback.sender_name,
    senderPhone: feedback.sender_phone,
    location: feedback.location,
    status: feedback.status,
    createdAt: feedback.created_at,
    updatedAt: feedback.updated_at,
  };
}

async function checkFeedbackSpam(
  transaction: Prisma.TransactionClient,
  phone: string,
  input: Pick<feedbacks, 'title' | 'content' | 'location'>,
  currentId?: bigint,
) {
  const now = Date.now();
  const recent = await transaction.feedbacks.findMany({
    where: {
      sender_phone: { in: senderPhoneVariants(phone) },
      id: currentId === undefined ? undefined : { not: currentId },
      created_at: { gte: new Date(now - duplicateSubmissionWindowMs) },
    },
    select: { title: true, content: true, location: true, created_at: true },
  });
  const title = comparisonText(input.title);
  const content = comparisonText(input.content);
  const location = comparisonText(input.location);
  enforceSubmissionLimits(
    recent,
    (feedback) =>
      comparisonText(feedback.title) === title &&
      comparisonText(feedback.content) === content &&
      comparisonText(feedback.location) === location,
    now,
    'feedback',
    currentId === undefined,
  );
}

@Injectable()
export class FeedbackService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateFeedbackDto) {
    const senderName = normalizeSenderName(input.senderName);
    const senderPhone = normalizeSenderPhone(input.senderPhone);
    const feedback = await this.withSpamTransaction(async (transaction) => {
      await checkFeedbackSpam(transaction, senderPhone, input);
      return transaction.feedbacks.create({
        data: {
          title: input.title,
          content: input.content,
          image_url: input.imageUrl,
          sender_name: senderName,
          sender_phone: senderPhone,
          location: input.location,
          status: input.status,
        },
      });
    });
    return toResponse(feedback);
  }

  async list() {
    const feedbacks = await this.prisma.client.feedbacks.findMany({
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
    return feedbacks.map(toResponse);
  }

  async get(id: bigint) {
    const feedback = await this.prisma.client.feedbacks.findUnique({
      where: { id },
    });
    if (!feedback) throw new NotFoundException('Feedback not found.');
    return toResponse(feedback);
  }

  async update(id: bigint, input: UpdateFeedbackDto) {
    const {
      title,
      content,
      imageUrl,
      senderName,
      senderPhone,
      location,
      status,
    } = input;
    if (
      [
        title,
        content,
        imageUrl,
        senderName,
        senderPhone,
        location,
        status,
      ].every((value) => value === undefined)
    ) {
      throw new BadRequestException(
        'Provide at least one feedback field to update.',
      );
    }
    const data = {
      title,
      content,
      image_url: imageUrl,
      sender_name:
        senderName === undefined ? undefined : normalizeSenderName(senderName),
      sender_phone:
        senderPhone === undefined
          ? undefined
          : normalizeSenderPhone(senderPhone),
      location,
      status,
      updated_at: new Date(),
    };
    const where = { id };
    try {
      if (
        [title, content, location, senderPhone].every(
          (value) => value === undefined,
        )
      ) {
        return toResponse(
          await this.prisma.client.feedbacks.update({ where, data }),
        );
      }
      const feedback = await this.withSpamTransaction(async (transaction) => {
        const existing = await transaction.feedbacks.findUnique({ where });
        if (!existing) throw new NotFoundException('Feedback not found.');
        const phone =
          data.sender_phone ?? parseSenderPhone(existing.sender_phone);
        if (phone) {
          await checkFeedbackSpam(
            transaction,
            phone,
            {
              title: title ?? existing.title,
              content: content ?? existing.content,
              location: location ?? existing.location,
            },
            id,
          );
        }
        return transaction.feedbacks.update({ where, data });
      });
      return toResponse(feedback);
    } catch (error) {
      rethrowRecordNotFound(error, 'Feedback');
    }
  }

  async remove(id: bigint): Promise<void> {
    try {
      await this.prisma.client.feedbacks.delete({
        where: { id },
        select: { id: true },
      });
    } catch (error) {
      rethrowRecordNotFound(error, 'Feedback');
    }
  }

  private async withSpamTransaction<T>(
    work: (transaction: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.prisma.client.$transaction(work, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error) {
        if (
          !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          error.code !== 'P2034'
        ) {
          throw error;
        }
      }
    }
    throw new ServiceUnavailableException(
      'Concurrent feedback update. Please try again.',
    );
  }
}
