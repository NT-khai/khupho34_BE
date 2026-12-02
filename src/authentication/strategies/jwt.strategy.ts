import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-jwt';
import { getAuthCookie } from '../auth-cookies.js';
import { validateTokenPayload, type AuthUser } from '../auth-payload.js';
import { getTokenSecret } from '../auth.config.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    const accessSecret = getTokenSecret('access');
    const refreshSecret = getTokenSecret('refresh');
    if (accessSecret === refreshSecret) {
      throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ.');
    }

    super({
      jwtFromRequest: (request) => getAuthCookie(request, 'access'),
      secretOrKey: accessSecret,
      algorithms: ['HS256'],
    });
  }

  validate(payload: unknown): AuthUser {
    return validateTokenPayload(payload, 'access');
  }
}
