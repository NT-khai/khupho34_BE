import {
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';
import { TrimmedText, WhenProvided } from '../common/resource-fields.js';
import {
  work_schedules_priority,
  work_schedules_status,
} from '../generated/prisma/enums.js';

const workDate = /^[1-9]\d{3}-\d{2}-\d{2}$/;
const workTime = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

class WorkScheduleOptionsDto {
  @IsOptional()
  @Matches(workTime)
  startTime?: string | null;

  @IsOptional()
  @IsString()
  content?: string | null;

  @WhenProvided()
  @IsEnum(work_schedules_priority)
  priority?: work_schedules_priority;

  @WhenProvided()
  @IsEnum(work_schedules_status)
  status?: work_schedules_status;
}

export class CreateWorkScheduleDto extends WorkScheduleOptionsDto {
  @Matches(workDate)
  @IsISO8601({ strict: true })
  workDate!: string;

  @TrimmedText(255)
  title!: string;
}

export class UpdateWorkScheduleDto extends WorkScheduleOptionsDto {
  @WhenProvided()
  @Matches(workDate)
  @IsISO8601({ strict: true })
  workDate?: string;

  @WhenProvided()
  @TrimmedText(255)
  title?: string;
}

export class UpdateWorkWeekStatusDto {
  @Matches(workDate)
  @IsISO8601({ strict: true })
  weekStart!: string;

  @IsEnum(work_schedules_status)
  status!: work_schedules_status;
}
