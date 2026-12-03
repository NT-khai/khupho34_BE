import { Readable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { getTokenSecret } from '../src/authentication/auth.config.js';
import { PopupNotificationModule } from '../src/popup-notification/popup-notification.module.js';
import { PostImageStorage } from '../src/post-images/post-image.storage.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Popup notifications (e2e)', () => {
  let app: INestApplication<App>;
  let cookie: string;
  const users = { findUnique: vi.fn() };
  const popups = { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() };
  const storage = { save: vi.fn(), stream: vi.fn(), remove: vi.fn() };
  const admin = { id: 1n, full_name: 'Admin', role: 'SUPER_ADMIN' };
  const startAt = '2026-12-02T08:00:00+07:00';
  const start = new Date(startAt);
  const popup = {
    id: 12n,
    title: 'Community notice',
    content: null,
    image_url: null,
    status: 'active',
    start_at: start,
    end_at: null,
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [PopupNotificationModule],
    })
      .overrideProvider(PrismaService)
      .useValue({ client: { users, popup_notifications: popups } })
      .overrideProvider(PostImageStorage)
      .useValue(storage)
      .compile();
    app = module.createNestApplication();
    await app.init();
    cookie =
      'access_token=' +
      app
        .get(JwtService)
        .sign(
          { ...admin, id: '1', token_type: 'access' },
          { secret: getTokenSecret('access'), expiresIn: 300 },
        );
  });

  beforeEach(() => {
    vi.resetAllMocks();
    users.findUnique.mockResolvedValue(admin);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('accepts an optional PNG and serves it only while an associated popup is eligible', async () => {
    const http = request(app.getHttpServer());
    const filename = 'aa988982-25b0-4b94-9a9b-780a3f042e56.png';
    const imageUrl = '/uploads/post-images/' + filename;
    const png = await sharp({
      create: { width: 1, height: 1, channels: 3, background: 'red' },
    })
      .png()
      .toBuffer();
    storage.save.mockResolvedValue(filename);
    popups.create.mockResolvedValue({ ...popup, image_url: imageUrl });
    const created = await http
      .post('/popup-notifications/editor')
      .set('Cookie', cookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .field('payload', JSON.stringify({ title: popup.title, startAt }))
      .attach('file', png, 'notice.png')
      .expect(201);
    expect(created.body.imageUrl).toBe(imageUrl);
    expect(storage.save).toHaveBeenCalledWith(png, '.png');

    const path = '/public/popup-notifications/images/' + filename;
    popups.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 12n });
    await http.get(path).expect(404);
    expect(storage.stream).not.toHaveBeenCalled();
    storage.stream.mockImplementation(() => Readable.from([png]));
    const image = await http
      .get(path)
      .responseType('blob')
      .expect('Content-Type', 'image/png')
      .expect(200);
    expect(image.body).toEqual(png);
    expect(popups.findFirst).toHaveBeenCalledWith({
      where: {
        status: 'active',
        start_at: { lte: expect.any(Date) },
        OR: [{ end_at: null }, { end_at: { gt: expect.any(Date) } }],
        image_url: imageUrl,
      },
      select: { id: true },
    });
  });

  it('queries the newest enabled popup within its time window and disables caching', async () => {
    popups.findFirst.mockResolvedValueOnce(popup).mockResolvedValueOnce(null);
    const http = request(app.getHttpServer());
    await http
      .get('/public/popup-notifications/active')
      .expect('Cache-Control', 'no-store')
      .expect(200, {
        popup: { id: '12', title: popup.title, content: null, imageUrl: null },
      });
    const query = popups.findFirst.mock.calls[0][0];
    const now = query.where.start_at.lte;
    expect(now).toBeInstanceOf(Date);
    expect(query).toEqual({
      where: {
        status: 'active',
        start_at: { lte: now },
        OR: [{ end_at: null }, { end_at: { gt: now } }],
      },
      orderBy: { id: 'desc' },
      select: { id: true, title: true, content: true, image_url: true },
    });
    await http
      .get('/public/popup-notifications/active')
      .expect(200, { popup: null });
  });

  it('requires an admin to create an open-ended popup and rejects an inverted schedule', async () => {
    const http = request(app.getHttpServer());
    const payload = { title: popup.title, startAt };
    const path = '/popup-notifications/editor';
    await http.post(path).field('payload', JSON.stringify(payload)).expect(401);
    popups.create.mockResolvedValue(popup);
    await http
      .post(path)
      .set('Cookie', cookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .field('payload', JSON.stringify(payload))
      .expect(201, {
        id: '12',
        title: popup.title,
        content: null,
        imageUrl: null,
        status: 'active',
        startAt: start.toISOString(),
        endAt: null,
      });
    expect(popups.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        title: popup.title,
        start_at: start,
        end_at: null,
      }),
    });
    await http
      .post(path)
      .set('Cookie', cookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .field('payload', JSON.stringify({ ...payload, endAt: startAt }))
      .expect(400);
    expect(popups.create).toHaveBeenCalledTimes(1);
  });

  it('round-trips formatted content with markup beyond the plain-text limit', async () => {
    const http = request(app.getHttpServer());
    const content =
      'khupho-rich-html:v1\n<p>' +
      '<span style="color:#b91c1c"><strong>Notice</strong></span> '.repeat(65) +
      '</p>';
    const create = (value: string) =>
      http
        .post('/popup-notifications/editor')
        .set('Cookie', cookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .field('payload', JSON.stringify({ title: popup.title, startAt, content: value }));

    popups.create.mockResolvedValue({ ...popup, content });
    popups.findFirst.mockResolvedValue({ ...popup, content });
    const created = await create(content).expect(201);
    expect(created.body.content).toBe(content);
    expect(popups.create).toHaveBeenCalledWith({ data: expect.objectContaining({ content }) });
    const active = await http.get('/public/popup-notifications/active').expect(200);
    expect(active.body.popup.content).toBe(content);
    await create('a'.repeat(2001)).expect(400);
    await create('khupho-rich-html:v1\n<p>' + 'ế'.repeat(4000) + '</p>').expect(400);
    expect(popups.create).toHaveBeenCalledTimes(1);
  });

  it('can clear an end date and validates schedule changes as a pair', async () => {
    const http = request(app.getHttpServer());
    const path = '/popup-notifications/12/editor';
    popups.update.mockResolvedValue(popup);
    await http
      .patch(path)
      .set('Cookie', cookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .field(
        'payload',
        JSON.stringify({ startAt: start.toISOString(), endAt: null }),
      )
      .expect(200);
    expect(popups.update).toHaveBeenCalledWith({
      where: { id: 12n },
      data: expect.objectContaining({ start_at: start, end_at: null }),
    });
    await http
      .patch(path)
      .set('Cookie', cookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .field('payload', JSON.stringify({ startAt }))
      .expect(400);
    expect(popups.update).toHaveBeenCalledTimes(1);
  });
});
