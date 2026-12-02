import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, users_role } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LoginDto, RegisterDto } from './auth.dto.js';
import { jwtLifetimeSeconds } from './jwt.config.js';
import { hashPassword, verifyPassword } from './password.js';

const profileSelect = {
  id: true,
  full_name: true,
  email: true,
  role: true,
} as const;

function toProfile(
  user: Prisma.usersGetPayload<{ select: typeof profileSelect }>,
) {
  return {
    id: user.id.toString(),
    fullName: user.full_name,
    email: user.email,
    role: user.role,
  };
}

export type AuthUser = ReturnType<typeof toProfile>;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register(input: RegisterDto): Promise<AuthUser> {
    const passwordHash = await hashPassword(input.password);

    try {
      const user = await this.prisma.client.users.create({
        data: {
          full_name: input.fullName,
          email: input.email,
          password_hash: passwordHash,
          role: users_role.USER,
        },
        select: profileSelect,
      });
      return toProfile(user);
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

  async login(input: LoginDto) {
    const user = await this.prisma.client.users.findUnique({
      where: { email: input.email },
      select: { ...profileSelect, password_hash: true },
    });
    const validPassword = await verifyPassword(
      input.password,
      user?.password_hash,
    );
    if (!user || !validPassword) {
      throw new UnauthorizedException('Email hoặc mật khẩu không đúng.');
    }

    const profile = toProfile(user);
    return {
      accessToken: await this.jwt.signAsync({ sub: profile.id }),
      tokenType: 'Bearer',
      expiresIn: jwtLifetimeSeconds,
      user: profile,
    };
  }

  async findProfile(id: bigint): Promise<AuthUser | null> {
    const user = await this.prisma.client.users.findUnique({
      where: { id },
      select: profileSelect,
    });
    return user ? toProfile(user) : null;
  }
}
