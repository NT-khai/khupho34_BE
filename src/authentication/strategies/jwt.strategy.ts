import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-jwt';
import { getAuthCookie } from '../auth-cookies.js';
import { validateTokenPayload, type AuthUser } from '../auth-payload.js';
import { getTokenSecret } from '../auth.config.js';
import { AuthService } from '../auth.service.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly auth: AuthService) {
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

  async validate(payload: unknown): Promise<AuthUser> {
    const { id } = validateTokenPayload(payload, 'access');
    const user = await this.auth.findProfile(id);
    if (!user) throw new UnauthorizedException();
    return user;
  }
}
