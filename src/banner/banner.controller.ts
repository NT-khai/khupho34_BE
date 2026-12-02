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
import { CreateBannerDto, UpdateBannerDto } from './banner.dto.js';
import { BannerService } from './banner.service.js';

const resourceId = new UnsignedBigIntIdPipe('banner');

@Controller('banners')
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class BannerController {
  constructor(private readonly banners: BannerService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Req() request: Request, @Body() input: CreateBannerDto) {
    requireJson(request);
    return this.banners.create(input);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list() {
    return this.banners.list();
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', resourceId) id: bigint) {
    return this.banners.get(id);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  update(
    @Req() request: Request,
    @Param('id', resourceId) id: bigint,
    @Body() input: UpdateBannerDto,
  ) {
    requireJson(request);
    return this.banners.update(id, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async remove(@Param('id', resourceId) id: bigint): Promise<void> {
    await this.banners.remove(id);
  }
}
