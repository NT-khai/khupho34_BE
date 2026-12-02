import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { getTokenSecret } from '../src/authentication/auth.config.js';
import { users_role } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SpeechModule } from '../src/speech/speech.module.js';
import { SpeechService } from '../src/speech/speech.service.js';

describe('Admin speech synthesis (e2e)', () => {
  let app: INestApplication<App>;
  let cookie: string;
  const caller = { id: 1n, full_name: 'Admin', role: users_role.SUPER_ADMIN };
  const users = { findUnique: vi.fn() };
  const convert = vi.fn();

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [SpeechModule] })
      .overrideProvider(PrismaService)
      .useValue({ client: { users } })
      .overrideProvider(SpeechService)
      .useValue({ convert })
      .compile();
    app = module.createNestApplication();
    await app.init();
    cookie =
      'access_token=' +
      app
        .get(JwtService)
        .sign(
          { ...caller, id: '1', token_type: 'access' },
          { secret: getTokenSecret('access'), expiresIn: 300 },
        );
  });

  beforeEach(() => {
    vi.resetAllMocks();
    users.findUnique.mockResolvedValue(caller);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('requires the current SUPER_ADMIN cookie before accepting text', async () => {
    const http = request(app.getHttpServer());
    await http.post('/speech').send({ text: 'Xin chào' }).expect(401);
    users.findUnique.mockResolvedValue({ ...caller, role: users_role.USER });
    await http
      .post('/speech')
      .set('Cookie', cookie)
      .send({ text: 'Xin chào' })
      .expect(403);
    expect(convert).not.toHaveBeenCalled();
  });

  it('returns finished MP3 and ZIP downloads for JSON input', async () => {
    const http = request(app.getHttpServer());
    const audio = Buffer.from([0xff, 0xf3, 0x84, 0xc4]);
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
    convert.mockResolvedValueOnce(audio).mockResolvedValueOnce(zip);

    const mp3Download = await http
      .post('/speech')
      .set('Cookie', cookie)
      .send({ text: ' Xin chào ' })
      .responseType('blob')
      .expect('Cache-Control', 'no-store')
      .expect('Content-Type', 'audio/mpeg')
      .expect('Content-Disposition', 'attachment; filename="giong-noi.mp3"')
      .expect(200);
    expect(mp3Download.body).toEqual(audio);
    expect(convert).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Xin chào' }),
      expect.any(AbortSignal),
    );

    const zipDownload = await http
      .post('/speech')
      .set('Cookie', cookie)
      .send({
        text: 'Xin chào',
        merge: false,
        rate: -5,
        voice: 'vi-VN-NamMinhNeural',
      })
      .responseType('blob')
      .expect('Content-Type', 'application/zip')
      .expect('Content-Disposition', 'attachment; filename="giong-noi.zip"')
      .expect(200);
    expect(zipDownload.body).toEqual(zip);
  });

  it('validates text, voice, and rate before calling the worker', async () => {
    const http = request(app.getHttpServer());
    for (const body of [
      { text: ' ' },
      { text: 'x'.repeat(20_001) },
      { text: 'Xin chào', voice: 'unknown' },
      { text: 'Xin chào', rate: 101 },
    ]) {
      await http.post('/speech').set('Cookie', cookie).send(body).expect(400);
    }
    await http
      .post('/speech')
      .set('Cookie', cookie)
      .type('form')
      .send({ text: 'Xin chào' })
      .expect(415);
    expect(convert).not.toHaveBeenCalled();
  });
});
