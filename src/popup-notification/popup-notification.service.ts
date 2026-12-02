import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { computePagination } from '../common/pagination.js';
import type {
  popup_notifications,
  Prisma,
} from '../generated/prisma/client.js';
import {
  PostImageStorage,
  postImageFileRoute,
} from '../post-images/post-image.storage.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { rethrowRecordNotFound } from '../prisma/record-errors.js';
import type {
  CreatePopupNotificationDto,
  UpdatePopupNotificationDto,
} from './popup-notification.dto.js';

function activePopupAt(now: Date): Prisma.popup_notificationsWhereInput {
  return {
    status: 'active',
    start_at: { lte: now },
    OR: [{ end_at: null }, { end_at: { gt: now } }],
  };
}

function publicPopup(
  popup: Pick<popup_notifications, 'id' | 'title' | 'content' | 'image_url'>,
) {
  return {
    id: popup.id.toString(),
    title: popup.title,
    content: popup.content,
    imageUrl: popup.image_url,
  };
}

function toResponse(popup: popup_notifications) {
  return {
    ...publicPopup(popup),
    status: popup.status,
    startAt: popup.start_at,
    endAt: popup.end_at,
  };
}

function schedule(startAt: string, endAt: string | null) {
  const start = new Date(startAt);
  const end = endAt === null ? null : new Date(endAt);
  if (
    !Number.isFinite(start.getTime()) ||
    start.getUTCFullYear() < 1000 ||
    start.getUTCFullYear() > 9999 ||
    (end !== null && (!(start < end) || end.getUTCFullYear() > 9999))
  ) {
    throw new BadRequestException('The popup time range is invalid.');
  }
  return { start_at: start, end_at: end };
}

@Injectable()
export class PopupNotificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly images: PostImageStorage,
  ) {}

  async active() {
    const popup = await this.prisma.client.popup_notifications.findFirst({
      where: activePopupAt(new Date()),
      orderBy: { id: 'desc' },
      select: { id: true, title: true, content: true, image_url: true },
    });
    return { popup: popup ? publicPopup(popup) : null };
  }

  async streamImage(filename: string) {
    const popup = await this.prisma.client.popup_notifications.findFirst({
      where: {
        ...activePopupAt(new Date()),
        image_url: '/' + postImageFileRoute + '/' + filename,
      },
      select: { id: true },
    });
    if (!popup) throw new NotFoundException('Popup image not found.');
    return this.images.stream(filename);
  }

  async list(rawPage: string | undefined) {
    const table = this.prisma.client.popup_notifications;
    const { skip, take, ...pagination } = computePagination(
      rawPage,
      await table.count(),
      5,
    );
    const items = await table.findMany({ orderBy: { id: 'desc' }, skip, take });
    return { ...pagination, items: items.map(toResponse) };
  }

  async create(input: CreatePopupNotificationDto) {
    return toResponse(
      await this.prisma.client.popup_notifications.create({
        data: {
          title: input.title,
          content: input.content,
          image_url: input.imageUrl,
          status: input.status,
          ...schedule(input.startAt, input.endAt ?? null),
        },
      }),
    );
  }

  async update(id: bigint, input: UpdatePopupNotificationDto) {
    const { startAt, endAt } = input;
    if ((startAt === undefined) !== (endAt === undefined)) {
      throw new BadRequestException(
        'Send startAt and endAt together when changing the schedule.',
      );
    }
    try {
      return toResponse(
        await this.prisma.client.popup_notifications.update({
          where: { id },
          data: {
            title: input.title,
            content: input.content,
            image_url: input.imageUrl,
            status: input.status,
            updated_at: new Date(),
            ...(startAt !== undefined && endAt !== undefined
              ? schedule(startAt, endAt)
              : {}),
          },
        }),
      );
    } catch (error) {
      rethrowRecordNotFound(error, 'Popup notification');
    }
  }

  async remove(id: bigint) {
    try {
      await this.prisma.client.popup_notifications.delete({ where: { id } });
    } catch (error) {
      rethrowRecordNotFound(error, 'Popup notification');
    }
  }
}
