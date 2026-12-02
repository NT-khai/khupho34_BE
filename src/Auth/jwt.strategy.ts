import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthService } from './auth.service.js';
import {
  getJwtSecret,
  jwtAlgorithm,
  jwtAudience,
  jwtIssuer,
} from './jwt.config.js';

const maxUserId = (1n << 64n) - 1n;

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(private readonly auth: AuthService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: getJwtSecret(),
      algorithms: [jwtAlgorithm],
      issuer: jwtIssuer,
      audience: jwtAudience,
    });
  }

  async validate(payload: { sub?: unknown; exp?: unknown }) {
    if (
      typeof payload.sub !== 'string' ||
      !/^[1-9]\d{0,19}$/.test(payload.sub) ||
      typeof payload.exp !== 'number'
    ) {
      throw new UnauthorizedException();
    }

    const id = BigInt(payload.sub);
    if (id > maxUserId) throw new UnauthorizedException();

    const user = await this.auth.findProfile(id);
    if (!user) throw new UnauthorizedException();
    return user;
  }
}
