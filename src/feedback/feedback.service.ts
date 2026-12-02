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
import { computePagination } from '../common/pagination.js';
import { Prisma, feedbacks_status, type feedbacks } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { rethrowRecordNotFound } from '../prisma/record-errors.js';
import type {
  FeedbackSubmissionDto,
  UpdateFeedbackDto,
} from './feedback.dto.js';
import { encodeFeedbackImage } from './feedback-images.js';
import { FeedbackNotifications } from './feedback-notifications.js';

const includeImages = {
  feedback_images: { select: { id: true }, orderBy: { id: 'asc' } },
} as const satisfies Prisma.feedbacksInclude;

function toResponse(
  feedback: Prisma.feedbacksGetPayload<{ include: typeof includeImages }>,
) {
  return {
    id: feedback.id.toString(),
    title: feedback.title,
    content: feedback.content,
    imageUrl: feedback.image_url,
    imageUrls: feedback.feedback_images.map(
      ({ id }) => '/feedbacks/' + feedback.id + '/images/' + id,
    ),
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
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: FeedbackNotifications,
  ) {}

  async reverseGeocode(latRaw?: string, lonRaw?: string) {
    const lat = Number(latRaw);
    const lon = Number(lonRaw);
    if (
      !latRaw ||
      !lonRaw ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      throw new BadRequestException('Provide valid lat and lon coordinates.');
    }

    type NominatimResponse = {
      display_name?: string;
      address?: Record<string, string | undefined>;
    };

    const formatAddress = (
      addr: Record<string, string | undefined> | undefined,
      fallback?: string,
    ) => {
      const a = addr ?? {};
      const street = [
        a.house_number,
        a.road ?? a.pedestrian ?? a.footway ?? a.path,
      ]
        .filter(Boolean)
        .join(' ');
      const parts = [
        street || a.amenity || a.building,
        a.quarter ?? a.neighbourhood ?? a.hamlet ?? a.residential,
        a.suburb ?? a.village ?? a.town,
        a.city_district ?? a.county,
        a.city ?? a.state ?? a.province,
      ].filter((item): item is string => Boolean(item && item.trim()));

      const uniqueParts = parts.filter(
        (part, index) =>
          parts.findIndex(
            (candidate) => candidate.toLowerCase() === part.toLowerCase(),
          ) === index,
      );
      return (uniqueParts.join(', ') || fallback || '').trim();
    };

    try {
      const url = new URL('https://nominatim.openstreetmap.org/reverse');
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('lat', lat.toFixed(6));
      url.searchParams.set('lon', lon.toFixed(6));
      url.searchParams.set('accept-language', 'vi');
      url.searchParams.set('addressdetails', '1');

      const response = await fetch(url, {
        headers: {
          'User-Agent': 'KhuPho34Portal/1.0',
          'Accept-Language': 'vi',
        },
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) {
        const data = (await response.json()) as NominatimResponse;
        const address = formatAddress(data.address, data.display_name);
        if (address) {
          return { address: address.slice(0, 255) };
        }
      }
    } catch {
      // Fall through to secondary reverse geocoder.
    }

    try {
      const fallbackUrl = new URL(
        'https://api.bigdatacloud.net/data/reverse-geocode-client',
      );
      fallbackUrl.searchParams.set('latitude', lat.toFixed(6));
      fallbackUrl.searchParams.set('longitude', lon.toFixed(6));
      fallbackUrl.searchParams.set('localityLanguage', 'vi');
      const fallbackResponse = await fetch(fallbackUrl, {
        signal: AbortSignal.timeout(5000),
      });
      if (fallbackResponse.ok) {
        const data = (await fallbackResponse.json()) as {
          locality?: string;
          city?: string;
          principalSubdivision?: string;
          localityInfo?: {
            administrative?: { name?: string; order?: number }[];
          };
        };
        const adminNames = (data.localityInfo?.administrative ?? [])
          .slice()
          .sort((a, b) => (b.order ?? 0) - (a.order ?? 0))
          .map((item) => item.name)
          .filter((name): name is string => Boolean(name && name.trim()));
        const combined = [
          data.locality,
          data.city,
          data.principalSubdivision,
          ...adminNames,
        ].filter((item): item is string => Boolean(item && item.trim()));
        const unique = combined.filter(
          (part, index) =>
            combined.findIndex(
              (candidate) => candidate.toLowerCase() === part.toLowerCase(),
            ) === index,
        );
        const address = unique.slice(0, 4).join(', ').trim();
        if (address) {
          return { address: address.slice(0, 255) };
        }
      }
    } catch {
      // Handled below.
    }

    throw new ServiceUnavailableException(
      'Could not resolve a street address from GPS.',
    );
  }

  async submit(input: FeedbackSubmissionDto, files: { buffer: Buffer }[]) {
    const senderName = normalizeSenderName(input.senderName);
    const senderPhone = normalizeSenderPhone(input.senderPhone);
    const images: { data: Buffer<ArrayBuffer> }[] = [];
    for (const { buffer } of files) {
      images.push({ data: await encodeFeedbackImage(buffer) });
    }
    const feedback = await this.withSpamTransaction(async (transaction) => {
      await checkFeedbackSpam(transaction, senderPhone, input);
      return transaction.feedbacks.create({
        data: {
          title: input.title,
          content: input.content,
          sender_name: senderName,
          sender_phone: senderPhone,
          location: input.location,
          feedback_images: images.length ? { create: images } : undefined,
        },
        select: { id: true, status: true },
      });
    });
    this.events.feedbackCreated();
    return { id: feedback.id.toString(), status: feedback.status };
  }

  async notifications(after: bigint) {
    const feedbacks = this.prisma.client.feedbacks;
    const [items, unread] = await Promise.all([
      feedbacks.findMany({
        select: { id: true, title: true, created_at: true },
        orderBy: { id: 'desc' },
        take: 10,
      }),
      feedbacks.count({ where: { id: { gt: after } } }),
    ]);
    return { unread, items: items.map(({ id, title, created_at }) => ({ id: id.toString(), title, createdAt: created_at })) };
  }

  async list(
    rawPage?: string,
    rawStatus?: string,
    rawQuery?: string,
    focusId?: bigint,
  ) {
    if (
      rawPage === undefined &&
      rawStatus === undefined &&
      rawQuery === undefined &&
      focusId === undefined
    ) {
      const feedbacks = await this.prisma.client.feedbacks.findMany({
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        include: includeImages,
      });
      return feedbacks.map(toResponse);
    }

    const query = rawQuery?.trim().slice(0, 120) ?? '';
    const queryId = /^[1-9]\d{0,19}$/.test(query) ? BigInt(query) : null;
    const statusFilter =
      rawStatus === feedbacks_status.PENDING ||
      rawStatus === feedbacks_status.PROCESSING ||
      rawStatus === feedbacks_status.RESOLVED
        ? rawStatus
        : undefined;

    const searchWhere: Prisma.feedbacksWhereInput = query
      ? {
          OR: [
            { title: { contains: query } },
            { content: { contains: query } },
            { sender_name: { contains: query } },
            { sender_phone: { contains: query } },
            { location: { contains: query } },
            ...(queryId !== null && queryId <= 18_446_744_073_709_551_615n
              ? [{ id: queryId }]
              : []),
          ],
        }
      : {};

    const where: Prisma.feedbacksWhereInput = {
      ...searchWhere,
      ...(statusFilter ? { status: statusFilter } : {}),
    };

    const [total, statusGroups] = await Promise.all([
      this.prisma.client.feedbacks.count({ where }),
      this.prisma.client.feedbacks.groupBy({
        by: ['status'],
        _count: { id: true },
      }),
    ]);

    const counts = { all: 0, pending: 0, processing: 0, resolved: 0 };
    for (const group of statusGroups) {
      const n = group._count.id;
      counts.all += n;
      if (group.status === feedbacks_status.PENDING) counts.pending = n;
      else if (group.status === feedbacks_status.PROCESSING) counts.processing = n;
      else if (group.status === feedbacks_status.RESOLVED) counts.resolved = n;
    }

    const limit = 5;
    let requestedPage = rawPage;
    if (focusId !== undefined) {
      const target = await this.prisma.client.feedbacks.findFirst({
        where: { ...where, id: focusId },
        select: { id: true, created_at: true },
      });
      if (target) {
        const preceding = await this.prisma.client.feedbacks.count({
          where: {
            AND: [where, {
              OR: [
                { created_at: { gt: target.created_at } },
                { created_at: target.created_at, id: { gt: target.id } },
              ],
            }],
          },
        });
        requestedPage = String(Math.floor(preceding / limit) + 1);
      }
    }

    const { page, pageSize, totalPages, skip, take } = computePagination(
      requestedPage,
      total,
      limit,
    );
    const feedbacks = await this.prisma.client.feedbacks.findMany({
      where,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      include: includeImages,
      skip,
      take,
    });
    return {
      items: feedbacks.map(toResponse),
      page,
      pageSize,
      total,
      totalPages,
      counts,
    };
  }

  async get(id: bigint) {
    const feedback = await this.prisma.client.feedbacks.findUnique({
      where: { id },
      include: includeImages,
    });
    if (!feedback) throw new NotFoundException('Feedback not found.');
    return toResponse(feedback);
  }

  async getImage(feedbackId: bigint, imageId: bigint): Promise<Uint8Array> {
    const image = await this.prisma.client.feedback_images.findUnique({
      where: { id: imageId, feedback_id: feedbackId },
      select: { data: true },
    });
    if (!image) throw new NotFoundException('Feedback image not found.');
    return image.data;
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
          await this.prisma.client.feedbacks.update({
            where,
            data,
            include: includeImages,
          }),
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
        return transaction.feedbacks.update({
          where,
          data,
          include: includeImages,
        });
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
