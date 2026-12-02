import { IsISO8601, Matches } from 'class-validator';
import {
  TrimmedText,
  WebResourceUrl,
  WhenProvided,
} from '../common/resource-fields.js';

class ResolutionOptionsDto {
  @WhenProvided()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(
    /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/,
  )
  issuedAt?: string;
}

export class CreateResolutionDto extends ResolutionOptionsDto {
  @TrimmedText(255)
  title!: string;

  @WebResourceUrl()
  pdfUrl!: string;
}

export class UpdateResolutionDto extends ResolutionOptionsDto {
  @WhenProvided()
  @TrimmedText(255)
  title?: string;

  @WhenProvided()
  @WebResourceUrl()
  pdfUrl?: string;
}
