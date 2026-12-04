import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { computePagination } from '../common/pagination.js';
import type { Prisma, work_schedules } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { rethrowRecordNotFound } from '../prisma/record-errors.js';
import type {
  CreateWorkScheduleDto,
  UpdateWorkScheduleDto,
  UpdateWorkWeekStatusDto,
} from './work-schedule.dto.js';

const resourceName = 'Work schedule';
const orderBy = [
  { work_date: 'desc' },
  { start_time: 'asc' },
  { id: 'desc' },
] satisfies Prisma.work_schedulesOrderByWithRelationInput[];

function toResponse(row: work_schedules) {
  return {
    id: row.id.toString(),
    workDate: row.work_date.toISOString().slice(0, 10),
    startTime: row.start_time?.toISOString().slice(11, 19) ?? null,
    title: row.title,
    content: row.content,
    priority: row.priority,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toTime(value?: string | null) {
  if (value == null) return value;
  const time = value.length === 5 ? `${value}:00` : value;
  return new Date(`1970-01-01T${time}Z`);
}

function toOptions(input: UpdateWorkScheduleDto) {
  const content =
    input.content === undefined ? undefined : input.content?.trim() || null;
  if (content && Buffer.byteLength(content) > 65_535) {
    throw new BadRequestException(
      'Work schedule content exceeds 65,535 bytes.',
    );
  }
  return {
    start_time: toTime(input.startTime),
    content,
    priority: input.priority,
    status: input.status,
  };
}

@Injectable()
export class WorkScheduleService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateWorkScheduleDto) {
    const row = await this.prisma.client.work_schedules.create({
      data: {
        ...toOptions(input),
        work_date: new Date(`${input.workDate}T00:00:00Z`),
        title: input.title,
      },
    });
    return toResponse(row);
  }

  async list(rawPage?: string) {
    const schedules = this.prisma.client.work_schedules;
    if (rawPage === undefined) {
      return (await schedules.findMany({ orderBy })).map(toResponse);
    }
    const total = await schedules.count();
    const { skip, take, ...pagination } = computePagination(rawPage, total, 10);
    const items = await schedules.findMany({ orderBy, skip, take });
    return { items: items.map(toResponse), ...pagination };
  }

  async get(id: bigint) {
    const row = await this.prisma.client.work_schedules.findUnique({
      where: { id },
    });
    if (!row) throw new NotFoundException(`${resourceName} not found.`);
    return toResponse(row);
  }

  async update(id: bigint, input: UpdateWorkScheduleDto) {
    const data = {
      ...toOptions(input),
      work_date: input.workDate
        ? new Date(`${input.workDate}T00:00:00Z`)
        : undefined,
      title: input.title,
    };
    if (Object.values(data).every((value) => value === undefined)) {
      throw new BadRequestException(
        'Provide at least one work schedule field to update.',
      );
    }

    try {
      const row = await this.prisma.client.work_schedules.update({
        where: { id },
        data: { ...data, updated_at: new Date() },
      });
      return toResponse(row);
    } catch (error) {
      rethrowRecordNotFound(error, resourceName);
    }
  }

  async updateWeekStatus({ weekStart, status }: UpdateWorkWeekStatusDto) {
    const monday = new Date(`${weekStart}T00:00:00Z`);
    if (monday.getUTCDay() !== 1) {
      throw new BadRequestException('weekStart must be a Monday.');
    }
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);
    const workDate = {
      gte: monday,
      lte:
        sunday.getUTCFullYear() > 9999
          ? new Date('9999-12-31T00:00:00Z')
          : sunday,
    };
    const schedules = this.prisma.client.work_schedules;
    const [changed, items] = await this.prisma.client.$transaction([
      schedules.updateMany({
        where: { work_date: workDate, status: { not: status } },
        data: { status, updated_at: new Date() },
      }),
      schedules.findMany({ where: { work_date: workDate }, orderBy }),
    ]);
    return { count: changed.count, items: items.map(toResponse) };
  }

  async remove(id: bigint): Promise<void> {
    try {
      await this.prisma.client.work_schedules.delete({
        where: { id },
        select: { id: true },
      });
    } catch (error) {
      rethrowRecordNotFound(error, resourceName);
    }
  }
}
