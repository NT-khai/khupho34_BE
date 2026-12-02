import {
  BadRequestException,
  Injectable,
  ValidationPipe,
} from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import type { Request } from 'express';
import { Strategy } from 'passport-local';
import { AuthService } from '../auth.service.js';
import type { AuthUser } from '../auth-payload.js';
import { LoginDto } from '../auth.dto.js';

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
  private readonly validation = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  constructor(private readonly auth: AuthService) {
    super({
      usernameField: 'email',
      passwordField: 'password',
      passReqToCallback: true,
    });
  }

  async validate(
    request: Request<unknown, unknown, { email?: unknown; password?: unknown }>,
    email: unknown,
    password: unknown,
  ): Promise<AuthUser> {
    if (
      !request.is('application/json') ||
      request.body?.email !== email ||
      request.body?.password !== password
    ) {
      throw new BadRequestException('A valid email and password are required.');
    }

    const input: LoginDto = await this.validation.transform(request.body, {
      type: 'body',
      metatype: LoginDto,
    });
    return this.auth.validateUser(input.email, input.password);
  }
}
