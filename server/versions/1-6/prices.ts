import { Body, Controller, Get, NotFoundException, Param, ParseIntPipe, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { EventEmitter } from 'node:events';
import { pool } from './database.ts';

interface Change {
  flatId: number;
  price: number;
}

/** Хозяин поменял цену — событие change. На него подписаны открытые страницы. */
const changes = new EventEmitter();
// Гостей на сайте много, и Node ругался, что подписчиков больше десяти.
changes.setMaxListeners(0);

/** Открытые страницы с живой ценой: их ответы сами не заканчиваются. */
export const liveGuests = new Set<Response>();

/** Расчёт на даты гостя: цена каждой ночи и сумма. */
class Quote {
  readonly total: number;

  constructor(readonly flatId: number, readonly nights: { date: string; price: number }[]) {
    this.total = nights.reduce((sum, { price }) => sum + price, 0);
  }
}

const quotes = new Map<string, Quote>();

/** Считает цену ночей с from до to; выходные дороже на десятую часть. */
async function countQuote(flatId: number, from: string, to: string) {
  const { rows } = await pool.query(
    `SELECT to_char(day, 'YYYY-MM-DD') AS date,
            round(price_per_night * CASE WHEN extract(isodow FROM day) > 5 THEN 1.1 ELSE 1 END)::integer AS price
     FROM flats, generate_series($2::date, $3::date - 1, '1 day') AS day
     WHERE id = $1
     ORDER BY day`,
    [flatId, from, to],
  );
  return new Quote(flatId, rows);
}

@Controller('flats')
export class PricesController {
  /** Новая цена: { price } */
  @Put(':id/price')
  async change(@Param('id', ParseIntPipe) id: number, @Body() body: { price: number }) {
    const { rowCount } = await pool.query(
      'UPDATE flats SET price_per_night = $2 WHERE id = $1',
      [id, body.price],
    );
    if (rowCount === 0) throw new NotFoundException('Квартиры нет');
    changes.emit('change', { flatId: id, price: body.price } satisfies Change);
    return { id, price: body.price };
  }

  /** Живая цена: соединение открыто, пока открыта страница. /flats/20/live */
  @Get(':id/live')
  live(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(': соединение открыто\n\n');
    const send = ({ flatId, price }: Change) => {
      if (flatId === id) res.write(`data: ${price}\n\n`);
    };
    changes.on('change', send);
    liveGuests.add(res);
    // Раз в 15 секунд напоминаем о себе, чтобы прокси не закрыл соединение.
    const timer = setInterval(() => res.write(': я здесь\n\n'), 15_000);
    res.on('close', () => {
      changes.off('change', send);
      liveGuests.delete(res);
      clearInterval(timer);
    });
  }

  /** Сколько стоят эти даты: /flats/20/quote?from=2031-08-01&to=2031-08-05 */
  @Get(':id/quote')
  async quote(
    @Param('id', ParseIntPipe) id: number,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    const key = `${id} ${from} ${to}`;
    const saved = quotes.get(key);
    if (saved) return saved;
    const quote = await countQuote(id, from, to);
    quotes.set(key, quote);
    if (quotes.size > 500) {
      const [oldest] = quotes.keys();
      quotes.delete(oldest);
    }
    return quote;
  }
}
