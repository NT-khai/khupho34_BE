import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service.js';
import { validateTokenPayload, type AuthUser } from './auth-payload.js';
import { authConfig, getTokenSecret, type TokenType } from './auth.config.js';

const userFields = { id: true, role: true, full_name: true } as const;
// Run a bcrypt comparison even when the account does not exist.
const dummyPasswordHash =
  '$2b$12$9oq61stS0qExL53JFAEmAuO/rFCObvmqsYkY1NV9bMLeaYhKqL8AG';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async validateUser(email: string, password: string): Promise<AuthUser> {
    const user = await this.prisma.client.users.findUnique({
      where: { email },
      select: { ...userFields, password_hash: true },
    });
    const passwordMatches = await compare(
      password,
      user?.password_hash ?? dummyPasswordHash,
    ).catch(() => false);
    if (!user || !passwordMatches) {
      throw new UnauthorizedException('Email or password is incorrect.');
    }

    return this.toAuthUser(user);
  }

  async login(user: AuthUser) {
    const [access_token, refresh_token] = await Promise.all([
      this.signToken(user, 'access'),
      this.signToken(user, 'refresh'),
    ]);
    return { access_token, refresh_token };
  }

  async refresh(refreshToken: string) {
    let payload: unknown;
    try {
      payload = await this.jwt.verifyAsync(refreshToken, {
        secret: getTokenSecret('refresh'),
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    const { id } = validateTokenPayload(payload, 'refresh');
    const user = await this.prisma.client.users.findUnique({
      where: { id: BigInt(id) },
      select: userFields,
    });
    if (!user) {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    return {
      access_token: await this.signToken(this.toAuthUser(user), 'access'),
    };
  }

  private signToken(user: AuthUser, type: TokenType): Promise<string> {
    return this.jwt.signAsync(
      { ...user, token_type: type },
      {
        secret: getTokenSecret(type),
        algorithm: 'HS256',
        expiresIn: authConfig[type].expiresIn,
      },
    );
  }

  private toAuthUser(user: Omit<AuthUser, 'id'> & { id: bigint }): AuthUser {
    const { id, role, full_name } = user;
    return { id: id.toString(), role, full_name };
  }
}
