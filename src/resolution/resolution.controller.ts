import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { SuperAdminGuard } from '../authentication/super-admin.guard.js';
import {
  requireJson,
  UnsignedBigIntIdPipe,
} from '../common/request-validation.js';
import { CreateResolutionDto, UpdateResolutionDto } from './resolution.dto.js';
import { ResolutionService } from './resolution.service.js';

const resourceId = new UnsignedBigIntIdPipe('resolution');

@Controller('resolutions')
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class ResolutionController {
  constructor(private readonly resolutions: ResolutionService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Req() request: Request, @Body() input: CreateResolutionDto) {
    requireJson(request);
    return this.resolutions.create(input);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list() {
    return this.resolutions.list();
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', resourceId) id: bigint) {
    return this.resolutions.get(id);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  update(
    @Req() request: Request,
    @Param('id', resourceId) id: bigint,
    @Body() input: UpdateResolutionDto,
  ) {
    requireJson(request);
    return this.resolutions.update(id, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async remove(@Param('id', resourceId) id: bigint): Promise<void> {
    await this.resolutions.remove(id);
  }
}
