import { forEveryone, forInsiders } from './flat-view.ts';
import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { BookingsTable } from '../bookings/index.ts';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { cookie } from '../secrets.ts';
import { SessionsTable } from '../sessions/index.ts';
import { FlatsTable } from './flats.table.ts';

@Controller('flats')
export class FlatsController {
  /** Квартиры города: /flats?city=Сочи. */
  @Get()
  async list(@Query('city') city: string) {
    const flats = await transaction((tx) => new FlatsTable(tx).inCity(city));
    return flats.map(forEveryone);
  }

  /** Страница квартиры. viewer — кто её открыл; не вошёл — его нет. */
  @Get(':id')
  async show(@Req() request: Request, @Param('id') id: string) {
    return transaction(async (tx) => {
      const flat = await new FlatsTable(tx).find(Number(id));
      if (!flat) throw new Refusal(404, 'Такой квартиры нет');
      const viewer = await new SessionsTable(tx).whoIs(cookie(request, 'sid'));
      const inside = viewer && (viewer.id === flat.owner_id
        || await new BookingsTable(tx).paid(flat.id, viewer.id));
      return inside ? forInsiders(flat) : forEveryone(flat);
    });
  }
}
