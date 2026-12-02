import { BadRequestException, Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import type { Request } from 'express';
import { Strategy } from 'passport-local';
import { AuthService } from '../auth.service.js';
import type { AuthUser } from '../auth-payload.js';

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly auth: AuthService) {
    super({
      usernameField: 'email',
      passwordField: 'password',
      passReqToCallback: true,
    });
  }

  validate(
    request: Request<unknown, unknown, { email?: unknown; password?: unknown }>,
    email: unknown,
    password: unknown,
  ): Promise<AuthUser> {
    if (
      !request.is('application/json') ||
      request.body?.email !== email ||
      request.body?.password !== password ||
      typeof email !== 'string' ||
      email.trim().length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof password !== 'string' ||
      password.length === 0 ||
      Buffer.byteLength(password) > 72
    ) {
      throw new BadRequestException('A valid email and password are required.');
    }

    return this.auth.validateUser(email.trim(), password);
  }
}
