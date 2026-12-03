import { Injectable } from '@nestjs/common';
import { site_appearance_effect } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UpdateAppearanceDto } from './appearance.dto.js';

const siteId = 1;
const appearanceFields = { effect: true, mourning: true } as const;

@Injectable()
export class AppearanceService {
  constructor(private readonly prisma: PrismaService) {}

  async get() {
    const settings = await this.prisma.client.site_appearance.findUnique({
      where: { id: siteId },
      select: appearanceFields,
    });
    return settings ?? { effect: site_appearance_effect.off, mourning: false };
  }

  update({ effect, mourning }: UpdateAppearanceDto) {
    return this.prisma.client.site_appearance.upsert({
      where: { id: siteId },
      create: { id: siteId, effect, mourning },
      update: { effect, mourning },
      select: appearanceFields,
    });
  }
}
