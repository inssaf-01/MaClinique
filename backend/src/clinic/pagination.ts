import { BadRequestException } from '@nestjs/common';
export function pagination(query: { page?: string; limit?: string }) {
  const parse = (value: string | undefined, fallback: number, max: number) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || Number(value) > max) throw new BadRequestException('Pagination invalide.');
    return Number(value);
  };
  return { page: parse(query.page, 1, 1_000_000), limit: parse(query.limit, 50, 100) };
}
