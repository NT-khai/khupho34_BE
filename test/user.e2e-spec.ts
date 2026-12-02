import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { getTokenSecret } from '../src/authentication/auth.config.js';
import { verifyPassword } from '../src/authentication/password.js';
import { Prisma, users_role } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { UserModule } from '../src/user/user.module.js';
import { vi } from 'vitest';

describe('User management (e2e)', () => {
  let app: INestApplication<App>;
  let accessCookie: string;
  let callerRole: users_role;
  const id = '18446744073709551615';
  const timestamp = new Date('2026-01-01T00:00:00Z');
  const caller = { id: 1n, full_name: 'Admin' };
  const user = {
    id: BigInt(id),
    full_name: 'New User',
    email: 'new@example.com',
    role: users_role.USER,
    created_at: timestamp,
    updated_at: timestamp,
  };
  const view = {
    id,
    fullName: user.full_name,
    email: user.email,
    role: user.role,
    createdAt: timestamp.toISOString(),
    updatedAt: timestamp.toISOString(),
  };
  const input = {
    fullName: ' New User ',
    email: 'NEW@example.com',
    password: 'new-user-password',
  };
  const users = {
    create: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [UserModule] })
      .overrideProvider(PrismaService)
      .useValue({ client: { users } })
      .compile();
    app = module.createNestApplication();
    await app.init();

    const token = app
      .get(JwtService, { strict: false })
      .sign(
        {
          id: caller.id.toString(),
          full_name: caller.full_name,
          role: users_role.SUPER_ADMIN,
          token_type: 'access',
        },
        { secret: getTokenSecret('access'), expiresIn: 60 },
      );
    accessCookie = 'access_token=' + token;
  });

  beforeEach(() => {
    vi.resetAllMocks();
    callerRole = users_role.SUPER_ADMIN;
    users.findUnique.mockImplementation(
      ({ where }: { where: { id: bigint } }) => {
        if (where.id === caller.id) return { ...caller, role: callerRole };
        return where.id === user.id ? user : null;
      },
    );
  });

  afterAll(async () => {
    await app?.close();
  });

  it('requires a session and checks the current role on every route', async () => {
    const http = request(app.getHttpServer());
    const routes = () => [
      http.post('/users').send(input),
      http.get('/users'),
      http.get('/users/' + id),
      http.patch('/users/' + id).send({ fullName: 'Updated' }),
      http.delete('/users/' + id),
    ];
    await Promise.all(routes().map((route) => route.expect(401)));
    expect(users.findUnique).not.toHaveBeenCalled();

    callerRole = users_role.USER;
    await Promise.all(
      routes().map((route) => route.set('Cookie', accessCookie).expect(403)),
    );
    expect(users.findUnique).toHaveBeenCalledTimes(5);
    expect(users.findMany).not.toHaveBeenCalled();
    expect(users.create).not.toHaveBeenCalled();
    expect(users.update).not.toHaveBeenCalled();
    expect(users.delete).not.toHaveBeenCalled();
  });

  it('lets a super admin create, read, update, and delete a user', async () => {
    const http = request(app.getHttpServer());
    users.create.mockResolvedValue({ ...user, password_hash: 'internal' });
    users.findMany.mockResolvedValue([user]);
    users.update.mockResolvedValue({ ...user, full_name: 'Updated' });
    users.delete.mockResolvedValue({ id: user.id });

    await http
      .post('/users')
      .set('Cookie', accessCookie)
      .send(input)
      .expect(201, view);
    const { data } = users.create.mock.calls[0][0];
    expect(data).toEqual({
      full_name: user.full_name,
      email: user.email,
      role: users_role.USER,
      password_hash: expect.stringMatching(/^scrypt:v1:/),
    });
    await expect(
      verifyPassword(input.password, data.password_hash),
    ).resolves.toBe(true);
    await http.get('/users').set('Cookie', accessCookie).expect(200, [view]);
    await http
      .get('/users/' + id)
      .set('Cookie', accessCookie)
      .expect(200, view);
    await http
      .patch('/users/' + id)
      .set('Cookie', accessCookie)
      .send({ fullName: 'Updated' })
      .expect(200, { ...view, fullName: 'Updated' });
    expect(users.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: user.id },
        data: expect.objectContaining({
          full_name: 'Updated',
          updated_at: expect.any(Date),
        }),
      }),
    );
    await http
      .delete('/users/' + id)
      .set('Cookie', accessCookie)
      .expect(204, '');
    expect(users.delete).toHaveBeenCalledWith({
      where: { id: user.id },
      select: { id: true },
    });
  });

  it('handles invalid input, missing users, and database conflicts', async () => {
    const http = request(app.getHttpServer());
    await http
      .get('/users/18446744073709551616')
      .set('Cookie', accessCookie)
      .expect(400);
    await http.get('/users/2').set('Cookie', accessCookie).expect(404);
    await http
      .patch('/users/' + id)
      .set('Cookie', accessCookie)
      .send({ email: null })
      .expect(400);
    await http
      .patch('/users/' + id)
      .set('Cookie', accessCookie)
      .send({})
      .expect(400);
    await http
      .post('/users')
      .set('Cookie', accessCookie)
      .type('form')
      .send(input)
      .expect(415);
    expect(users.create).not.toHaveBeenCalled();
    expect(users.update).not.toHaveBeenCalled();

    users.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Duplicate email', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await http
      .post('/users')
      .set('Cookie', accessCookie)
      .send(input)
      .expect(409);
    users.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Missing user', {
        code: 'P2025',
        clientVersion: 'test',
      }),
    );
    await http.delete('/users/2').set('Cookie', accessCookie).expect(404);
  });
});
