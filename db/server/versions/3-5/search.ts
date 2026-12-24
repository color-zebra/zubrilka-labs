import { Controller, Get, Query } from '@nestjs/common';
import { pool } from './database.ts';

@Controller('search')
export class SearchController {
  /** Поиск по словам: /search?q=камин озеро */
  @Get()
  async find(@Query('q') q = '') {
    const { rows: items } = await pool.query(
      `SELECT id, title, price_per_night
       FROM apartments,
         websearch_to_tsquery('russian', $1) AS query
       WHERE search @@ query
         AND published_on IS NOT NULL
       ORDER BY ts_rank(search, query) DESC, id
       LIMIT 20`,
      [q],
    );
    if (items.length > 0) {
      return { items, suggestion: null };
    }
    const { rows: words } = await pool.query(
      `SELECT word FROM words
       WHERE word % $1
       ORDER BY similarity(word, $1) DESC, word
       LIMIT 1`,
      [q],
    );
    return { items, suggestion: words[0]?.word ?? null };
  }
}
