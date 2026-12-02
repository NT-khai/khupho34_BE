import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { requireJson } from '../common/request-validation.js';
import {
  clearAuthCookies,
  getAuthCookie,
  setAuthCookie,
} from './auth-cookies.js';
import type { AuthUser } from './auth-payload.js';
import { RegisterDto } from './auth.dto.js';
import { AuthService } from './auth.service.js';

type AuthenticatedRequest = Request & { user: AuthUser };

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @UseGuards(ThrottlerGuard)
  register(
    @Body(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    )
    input: RegisterDto,
  ) {
    return this.auth.register(input);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @UseGuards(ThrottlerGuard, AuthGuard('local'))
  async login(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthUser> {
    const { access_token, refresh_token } = await this.auth.login(request.user);
    setAuthCookie(response, 'access', access_token);
    setAuthCookie(response, 'refresh', refresh_token);
    return request.user;
  }

  @Post('refresh')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const refreshToken = getAuthCookie(request, 'refresh');
    if (!refreshToken) {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    const { access_token } = await this.auth.refresh(refreshToken);
    setAuthCookie(response, 'access', access_token);
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  @UseGuards(AuthGuard('jwt'))
  me(@Req() request: AuthenticatedRequest): AuthUser {
    return request.user;
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): void {
    requireJson(request);
    clearAuthCookies(response);
  }
}
