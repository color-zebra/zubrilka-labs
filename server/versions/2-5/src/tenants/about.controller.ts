import { Controller, Get } from '@nestjs/common';
import { current } from '../context.ts';
import { transaction } from '../db/index.ts';
import { FlatsTable } from '../flats/index.ts';

@Controller('about')
export class AboutController {
  /** Вывеска сайта: название, телефон и сколько здесь квартир. */
  @Get()
  async about() {
    const flats = await transaction((tx) =>
      new FlatsTable(tx, current().tenant.id).count());
    const { name, phone } = current().tenant;
    return { name, phone, flats };
  }
}
