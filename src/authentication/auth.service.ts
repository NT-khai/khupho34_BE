import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, users_role } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { validateTokenPayload, type AuthUser } from './auth-payload.js';
import { authConfig, getTokenSecret, type TokenType } from './auth.config.js';
import type { RegisterDto } from './auth.dto.js';
import { hashPassword, verifyPassword } from './password.js';

const userFields = { id: true, role: true, full_name: true } as const;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register(input: RegisterDto) {
    const passwordHash = await hashPassword(input.password);
    try {
      const user = await this.prisma.client.users.create({
        data: {
          full_name: input.fullName,
          email: input.email,
          password_hash: passwordHash,
          role: users_role.USER,
        },
        select: { ...userFields, email: true },
      });
      return {
        id: user.id.toString(),
        fullName: user.full_name,
        email: user.email,
        role: user.role,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Địa chỉ email đã được sử dụng.');
      }
      throw error;
    }
  }

  async validateUser(email: string, password: string): Promise<AuthUser> {
    const user = await this.prisma.client.users.findUnique({
      where: { email },
      select: { ...userFields, password_hash: true },
    });
    const passwordMatches = await verifyPassword(password, user?.password_hash);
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
    const user = await this.findProfile(id);
    if (!user) {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    return {
      access_token: await this.signToken(user, 'access'),
    };
  }

  async findProfile(id: string): Promise<AuthUser | null> {
    const user = await this.prisma.client.users.findUnique({
      where: { id: BigInt(id) },
      select: userFields,
    });
    return user ? this.toAuthUser(user) : null;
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
