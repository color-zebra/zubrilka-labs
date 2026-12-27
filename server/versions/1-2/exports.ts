import { Controller, Get, Header, StreamableFile } from '@nestjs/common';
import { gzipSync } from 'node:zlib';
import { pool } from './database.ts';

@Controller('exports')
export class ExportsController {
  /** Все брони для бухгалтерской программы, сжатый JSON: /exports/bookings.json.gz */
  @Get('bookings.json.gz')
  @Header('content-type', 'application/gzip')
  async bookings() {
    // Готовый текст собирает сама база.
    const { rows } = await pool.query(
      `SELECT json_agg(b)::text AS text
       FROM bookings AS b`,
    );
    return new StreamableFile(gzipSync(rows[0].text, { level: 9 }));
  }
}
