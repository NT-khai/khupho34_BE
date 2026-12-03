import { applyDecorators } from '@nestjs/common';
import { IsByteLength, IsEnum, IsISO8601, IsOptional, Matches } from 'class-validator';
import {
  TrimmedText,
  WebResourceUrl,
  WhenProvided,
} from '../common/resource-fields.js';
import { popup_notifications_status } from '../generated/prisma/enums.js';

function ScheduledTime() {
  return applyDecorators(
    IsISO8601({ strict: true, strictSeparator: true }),
    Matches(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.0{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/,
    ),
  );
}

class PopupNotificationOptions {
  @IsOptional()
  @WebResourceUrl()
  imageUrl?: string | null;

  @IsOptional()
  @TrimmedText(12_000)
  @IsByteLength(1, 12_000)
  @Matches(/^(?:khupho-rich-html:v1\n[\s\S]+|[\s\S]{1,2000})$/u)
  content?: string | null;

  @IsOptional()
  @ScheduledTime()
  endAt?: string | null;

  @WhenProvided()
  @IsEnum(popup_notifications_status)
  status?: popup_notifications_status;
}

export class CreatePopupNotificationDto extends PopupNotificationOptions {
  @TrimmedText(255)
  title!: string;

  @ScheduledTime()
  startAt!: string;
}

export class UpdatePopupNotificationDto extends PopupNotificationOptions {
  @WhenProvided()
  @TrimmedText(255)
  title?: string;

  @WhenProvided()
  @ScheduledTime()
  startAt?: string;
}
