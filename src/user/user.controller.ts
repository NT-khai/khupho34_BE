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
  UnsupportedMediaTypeException,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { SuperAdminGuard } from './super-admin.guard.js';
import { CreateUserDto, UpdateUserDto, UserIdPipe } from './user.dto.js';
import { UserService } from './user.service.js';

function requireJson(request: Request): void {
  if (!request.is('application/json')) {
    throw new UnsupportedMediaTypeException('Expected application/json.');
  }
}

@Controller('users')
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class UserController {
  constructor(private readonly users: UserService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Req() request: Request, @Body() input: CreateUserDto) {
    requireJson(request);
    return this.users.create(input);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list() {
    return this.users.list();
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', UserIdPipe) id: bigint) {
    return this.users.get(id);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  update(
    @Req() request: Request,
    @Param('id', UserIdPipe) id: bigint,
    @Body() input: UpdateUserDto,
  ) {
    requireJson(request);
    return this.users.update(id, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async remove(@Param('id', UserIdPipe) id: bigint): Promise<void> {
    await this.users.remove(id);
  }
}
