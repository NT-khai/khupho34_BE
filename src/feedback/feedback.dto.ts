import { IsEnum, IsOptional } from 'class-validator';
import {
  TrimmedText,
  WebResourceUrl,
  WhenProvided,
} from '../common/resource-fields.js';
import { feedbacks_status } from '../generated/prisma/enums.js';

class FeedbackOptionsDto {
  @IsOptional()
  @WebResourceUrl()
  imageUrl?: string | null;

  @WhenProvided()
  @IsEnum(feedbacks_status)
  status?: feedbacks_status;
}

export class CreateFeedbackDto extends FeedbackOptionsDto {
  @TrimmedText(255)
  title!: string;

  @TrimmedText(16_000)
  content!: string;

  @TrimmedText(150)
  senderName!: string;

  @TrimmedText(40)
  senderPhone!: string;

  @TrimmedText(255)
  location!: string;
}

export class UpdateFeedbackDto extends FeedbackOptionsDto {
  @WhenProvided()
  @TrimmedText(255)
  title?: string;

  @WhenProvided()
  @TrimmedText(16_000)
  content?: string;

  @WhenProvided()
  @TrimmedText(150)
  senderName?: string;

  @WhenProvided()
  @TrimmedText(40)
  senderPhone?: string;

  @WhenProvided()
  @TrimmedText(255)
  location?: string;
}
