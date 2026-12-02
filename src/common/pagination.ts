export function computePagination(
  rawPage: string | undefined,
  total: number,
  pageSize: number,
) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const parsed = Number.parseInt(rawPage ?? '', 10);
  const requested = Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
  const page = Math.min(requested, totalPages);
  return {
    page,
    pageSize,
    total,
    totalPages,
    skip: (page - 1) * pageSize,
    take: pageSize,
  };
}
