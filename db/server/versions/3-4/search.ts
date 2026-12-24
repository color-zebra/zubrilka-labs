import { Controller, Get, Query } from '@nestjs/common';
import { pool } from './database.ts';

@Controller('search')
export class SearchController {
  /** Поиск по словам: /search?q=камин озеро */
  @Get()
  async find(@Query('q') q = '') {
    return { items: [], suggestion: null };
  }
}
