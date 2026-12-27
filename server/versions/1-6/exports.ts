import { Controller, Get, Header, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { pool } from './database.ts';

const zip = promisify(gzip);

/**
 * Строки выплат, порциями по тысяче. Сумма должна сойтись на один момент,
 * поэтому весь файл читает одна транзакция, а ей нужно своё соединение.
 */
async function* payoutLines() {
  const client = await pool.connect();
  // Соединение может оборваться и между запросами. Без этой строки сервер бы упал.
  client.on('error', () => {});
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    let last = 0;
    for (;;) {
      const { rows } = await client.query(
        `SELECT id, line
         FROM payout_lines
         WHERE id > $1
         ORDER BY id
         LIMIT 1000`,
        [last],
      );
      if (rows.length === 0) return;
      last = rows.at(-1).id;
      yield rows.map(({ line }) => `${line}\n`).join('');
    }
  } finally {
    // true — закрыть соединение совсем, а вместе с ним и транзакцию.
    client.release(true);
  }
}

/** Строки выписки, порциями по тысяче. Между порциями соединение с базой свободно. */
async function* statementLines() {
  let last = 0;
  for (;;) {
    const { rows } = await pool.query(
      `SELECT id, line
       FROM statement_lines
       WHERE id > $1
       ORDER BY id
       LIMIT 1000`,
      [last],
    );
    if (rows.length === 0) return;
    last = rows.at(-1).id;
    yield rows.map(({ line }) => `${line}\n`).join('');
  }
}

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
    return new StreamableFile(await zip(rows[0].text, { level: 9 }));
  }

  /** Выписка: строка на каждую бронь. /exports/statement.csv */
  @Get('statement.csv')
  async statement(@Res() res: Response) {
    res.type('text/csv');
    await pipeline(statementLines(), res);
  }

  /** Выплаты хозяевам: /exports/payouts.csv */
  @Get('payouts.csv')
  async payouts(@Res() res: Response) {
    res.type('text/csv');
    await pipeline(payoutLines(), res);
  }
}
