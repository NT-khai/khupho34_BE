import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { AppearanceModule } from '../src/appearance/appearance.module.js';
import { getTokenSecret } from '../src/authentication/auth.config.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Site appearance (e2e)', () => {
  let app: INestApplication<App>;
  let cookie: string;
  const admin = { id: 1n, full_name: 'Admin', role: 'SUPER_ADMIN' };
  const users = { findUnique: vi.fn() };
  const settings = { findUnique: vi.fn(), upsert: vi.fn() };

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppearanceModule] })
      .overrideProvider(PrismaService)
      .useValue({ client: { users, site_appearance: settings } })
      .compile();
    app = module.createNestApplication();
    await app.init();
    const token = app.get(JwtService).sign(
      { ...admin, id: '1', token_type: 'access' },
      { secret: getTokenSecret('access'), expiresIn: 300 },
    );
    cookie = 'access_token=' + token;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('stores a manual effect and a separate mourning setting for public visitors', async () => {
    let selected: { effect: string; mourning: boolean } | null = null;
    users.findUnique.mockResolvedValue(admin);
    settings.findUnique.mockImplementation(() => selected);
    settings.upsert.mockImplementation(({ update }) => (selected = update));
    const http = request(app.getHttpServer());
    const winter = { effect: 'winter', mourning: true };
    await http.get('/public/appearance').expect('Cache-Control', 'no-store')
      .expect(200, { effect: 'off', mourning: false });
    await http.put('/appearance').send(winter).expect(401);
    users.findUnique.mockResolvedValueOnce({ ...admin, role: 'USER' });
    await http.put('/appearance').set('Cookie', cookie).send(winter).expect(403);
    await http.put('/appearance').set('Cookie', cookie).send({ ...winter, effect: 'auto' }).expect(400);
    await http.put('/appearance').set('Cookie', cookie).send(winter).expect(200, winter);
    expect(settings.upsert).toHaveBeenCalledWith({
      where: { id: 1 },
      create: { id: 1, ...winter },
      update: winter,
      select: { effect: true, mourning: true },
    });
    await http.get('/appearance').set('Cookie', cookie).expect(200, winter);
    await http.get('/public/appearance').expect(200, winter);
    const resumed = { ...winter, mourning: false };
    await http.put('/appearance').set('Cookie', cookie).send(resumed).expect(200, resumed);
    await http.get('/public/appearance').expect(200, resumed);
  });
});
