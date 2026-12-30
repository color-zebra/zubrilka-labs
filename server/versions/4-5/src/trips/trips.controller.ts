import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { whoWorks } from '../company/index.ts';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { approve } from './approve.ts';
import { TripsTable } from './trips.table.ts';

@Controller('trips')
export class TripsController {
  /** Страница «Поездки». С ?city=Казань — поиск. */
  @Get()
  async list(@Req() request: Request, @Query('city') city?: string) {
    const viewer = await whoWorks(request);
    return transaction(async (tx) => {
      const trips = new TripsTable(tx);
      if (city) return { trips: await trips.inCity(viewer, city) };
      return { total: await trips.count(viewer), trips: await trips.list(viewer) };
    });
  }

  @Get(':id')
  async show(@Req() request: Request, @Param('id') id: string) {
    const viewer = await whoWorks(request);
    const trip = await transaction((tx) => new TripsTable(tx).find(viewer, Number(id)));
    if (!trip) throw new Refusal(404, 'Такой поездки нет');
    return trip;
  }

  /** Заказать поездку себе: { city, starts, ends, cost }. */
  @Post()
  async order(
    @Req() request: Request,
    @Body() body: { city: string; starts: string; ends: string; cost: number },
  ) {
    const person = await whoWorks(request);
    return { id: await transaction((tx) => new TripsTable(tx).insert(person, body)) };
  }

  @Post(':id/approve')
  @HttpCode(200)
  async approve(@Req() request: Request, @Param('id') id: string) {
    const decider = await whoWorks(request);
    await transaction((tx) => approve(tx, decider, Number(id)));
    return { approved: true };
  }
}
