import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { getTokenSecret } from '../src/authentication/auth.config.js';
import { AuthModule } from '../src/authentication/auth.module.js';
import { users_role } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { vi } from 'vitest';

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  const findUnique = vi.fn();
  const create = vi.fn();
  let currentName: string;
  const credentials = { email: 'admin@example.com', password: 'test-password' };
  const user = {
    id: '18446744073709551615',
    role: users_role.SUPER_ADMIN,
    full_name: 'Quản trị viên',
  };

  beforeAll(async () => {
    currentName = user.full_name;
    const password_hash = await hash(credentials.password, 4);
    findUnique.mockImplementation(
      ({ where }: { where: { email?: string; id?: bigint } }) => {
        if (where.email === credentials.email) {
          return { ...user, id: BigInt(user.id), password_hash };
        }
        if (where.id === BigInt(user.id)) {
          return { ...user, id: where.id, full_name: currentName };
        }
        return null;
      },
    );
    const module = await Test.createTestingModule({ imports: [AuthModule] })
      .overrideProvider(PrismaService)
      .useValue({ client: { users: { create, findUnique } } })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('logs in, reads the current user, and refreshes with current user data', async () => {
    const http = request(app.getHttpServer());
    const browser = request.agent(app.getHttpServer());
    const login = await browser
      .post('/auth/login')
      .send(credentials)
      .expect('Cache-Control', 'no-store')
      .expect(200, user);
    const cookies = login.headers['set-cookie'];
    expect(cookies).toEqual([
      expect.stringMatching(
        /^access_token=.+; Max-Age=900; Path=\/; .*; HttpOnly; SameSite=Strict$/,
      ),
      expect.stringMatching(
        /^refresh_token=.+; Max-Age=604800; Path=\/auth\/refresh; .*; HttpOnly; SameSite=Strict$/,
      ),
    ]);
    const [accessCookie, refreshCookie] = Array.from(cookies).map(
      (cookie) => cookie.split(';', 1)[0],
    );

    await browser.get('/auth/me').expect(200, user);

    currentName = 'Tên mới';
    await browser
      .post('/auth/refresh')
      .expect('Cache-Control', 'no-store')
      .expect('Set-Cookie', /^access_token=/)
      .expect(204, '');
    await browser
      .get('/auth/me')
      .expect(200, { ...user, full_name: 'Tên mới' });

    await http
      .get('/auth/me')
      .set('Cookie', refreshCookie.replace(/^refresh_token=/, 'access_token='))
      .expect(401);
    await http
      .get('/auth/me')
      .auth(accessCookie.slice('access_token='.length), { type: 'bearer' })
      .expect(401);
    await http
      .post('/auth/refresh')
      .set('Cookie', accessCookie.replace(/^access_token=/, 'refresh_token='))
      .expect(401);
    await http
      .post('/auth/refresh')
      .send({ refresh_token: refreshCookie.slice('refresh_token='.length) })
      .expect(401);
    await browser.post('/auth/logout').send({}).expect(204, '');
    await browser.get('/auth/me').expect(401);
    await browser.post('/auth/refresh').expect(401);
  });

  it('registers a user who can log in with the scrypt password hash', async () => {
    const input = {
      fullName: 'New User',
      email: 'new@example.com',
      password: 'new-user-password',
    };
    create.mockImplementationOnce(({ data }) => ({ ...data, id: 1n }));

    const http = request(app.getHttpServer());
    await http.post('/auth/register').send(input).expect(201, {
      id: '1',
      fullName: input.fullName,
      email: input.email,
      role: users_role.USER,
    });

    const { data } = create.mock.calls[0][0];
    expect(data.password_hash).toMatch(/^scrypt:v1:/);
    findUnique.mockResolvedValueOnce({ ...data, id: 1n });
    await http
      .post('/auth/login')
      .send({ email: input.email, password: input.password })
      .expect('Set-Cookie', /HttpOnly/)
      .expect(200, {
        id: '1',
        full_name: input.fullName,
        role: users_role.USER,
      });
  });

  it('sets Secure on both login cookies and the renewed cookie in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    try {
      const http = request(app.getHttpServer());
      const login = await http
        .post('/auth/login')
        .send(credentials)
        .expect(200);
      const cookies = login.headers['set-cookie'];
      expect(cookies).toEqual([
        expect.stringMatching(/^access_token=.+; Secure; SameSite=Strict$/),
        expect.stringMatching(/^refresh_token=.+; Secure; SameSite=Strict$/),
      ]);

      const refreshCookie = cookies[1].split(';', 1)[0];
      await http
        .post('/auth/refresh')
        .set('Cookie', refreshCookie)
        .expect('Set-Cookie', /^access_token=.+; Secure; SameSite=Strict$/)
        .expect(204);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('rejects invalid credentials and invalid signed payloads', async () => {
    const http = request(app.getHttpServer());
    await http
      .post('/auth/login')
      .send({ ...credentials, password: 'wrong' })
      .expect(401);
    await http.post('/auth/login').query(credentials).expect(400);
    await http.post('/auth/login').type('form').send(credentials).expect(400);
    await http
      .post('/auth/refresh')
      .set('Cookie', 'refresh_token=%')
      .expect(401);

    const jwt = app.get(JwtService);
    const signedWithInvalidClaims = jwt.sign(
      { ...user, id: 1, token_type: 'access' },
      { secret: getTokenSecret('access'), expiresIn: 60 },
    );
    const expired = jwt.sign(
      { ...user, token_type: 'access' },
      { secret: getTokenSecret('access'), expiresIn: -1 },
    );

    await http
      .get('/auth/me')
      .set('Cookie', `access_token=${signedWithInvalidClaims}`)
      .expect(401);
    await http
      .get('/auth/me')
      .set('Cookie', `access_token=${expired}`)
      .expect(401);
  });
});
