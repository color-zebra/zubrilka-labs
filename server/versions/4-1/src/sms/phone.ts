import { BadRequestException } from '@nestjs/common';

/** Один и тот же номер пишут по-разному: +7 900 000-00-01, 8 (900) 000 00 01. Приводит к виду +79000000001. */
export function toPhone(input: string): string {
  const digits = String(input ?? '').replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    throw new BadRequestException('Это не похоже на номер телефона');
  }
  return `+${digits.length === 11 && digits.startsWith('8') ? `7${digits.slice(1)}` : digits}`;
}
