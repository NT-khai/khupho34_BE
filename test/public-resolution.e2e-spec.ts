import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Readable } from 'node:stream';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ResolutionModule } from '../src/resolution/resolution.module.js';
import { ResolutionStorage } from '../src/resolution/resolution-storage.js';

describe('Public resolutions (e2e)', () => {
  let app: INestApplication<App>;
  const resolutions = {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
  };
  const stream = vi.fn();
  const row = {
    id: 1n,
    title: 'Nghị quyết số 01/NQ-KP34',
    pdf_url: '/uploads/resolutions/aa988982-25b0-4b94-9a9b-780a3f042e56.pdf',
    likes_count: 5,
    issued_at: new Date('2026-01-10T00:00:00Z'),
    created_at: new Date('2026-01-10T00:00:00Z'),
    updated_at: new Date('2026-01-10T00:00:00Z'),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [ResolutionModule],
    })
      .overrideProvider(PrismaService)
      .useValue({
        client: {
          resolutions,
          $transaction: (work: (client: { resolutions: typeof resolutions }) => unknown) =>
            work({ resolutions }),
        },
      })
      .overrideProvider(ResolutionStorage)
      .useValue({ stream })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  beforeEach(() => vi.resetAllMocks());

  afterAll(async () => {
    await app?.close();
  });

  it('lists resolutions, streams inline PDF, and toggles likes', async () => {
    const http = request(app.getHttpServer());
    resolutions.findMany.mockResolvedValue([row]);
    resolutions.findFirst.mockResolvedValue({ id: row.id });
    resolutions.findUnique.mockResolvedValue({ id: row.id, likes_count: 5 });
    resolutions.update
      .mockResolvedValueOnce({ id: row.id, likes_count: 6 })
      .mockResolvedValueOnce({ id: row.id, likes_count: 5 });
    stream.mockReturnValue(Readable.from([Buffer.from('%PDF-1.4\n%%EOF')]));

    await http.get('/public/resolutions').expect(200, [
      {
        id: '1',
        title: row.title,
        pdfUrl: row.pdf_url,
        likesCount: 5,
        issuedAt: row.issued_at.toISOString(),
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
      },
    ]);

    const pdf = await http
      .get('/public/resolutions/files/aa988982-25b0-4b94-9a9b-780a3f042e56.pdf')
      .expect('Content-Type', 'application/pdf')
      .expect('Content-Disposition', 'inline; filename="nghi-quyet.pdf"')
      .expect(200);
    expect(pdf.headers['content-disposition']).toContain('inline');

    await http
      .post('/public/resolutions/1/like')
      .expect(201, { id: '1', likesCount: 6 });
    await http
      .delete('/public/resolutions/1/like')
      .expect(200, { id: '1', likesCount: 5 });
  });
});
