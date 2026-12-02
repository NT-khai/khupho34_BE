import type { Prisma } from '../generated/prisma/client.js';

export const postImageOrder: Prisma.post_imagesOrderByWithRelationInput[] = [
  { sort_order: 'asc' },
  { id: 'asc' },
];
