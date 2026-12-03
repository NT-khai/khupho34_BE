import {
  Body,
  Controller,
  Get,
  Header,
  Put,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { SuperAdminGuard } from '../authentication/super-admin.guard.js';
import { requireJson } from '../common/request-validation.js';
import { UpdateAppearanceDto } from './appearance.dto.js';
import { AppearanceService } from './appearance.service.js';

@Controller('appearance')
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
export class AppearanceController {
  constructor(private readonly appearance: AppearanceService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  get() {
    return this.appearance.get();
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }))
  update(@Req() request: Request, @Body() input: UpdateAppearanceDto) {
    requireJson(request);
    return this.appearance.update(input);
  }
}

@Controller('public/appearance')
export class PublicAppearanceController {
  constructor(private readonly appearance: AppearanceService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  get() {
    return this.appearance.get();
  }
}
