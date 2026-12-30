import { Body, Controller, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { stamp } from '../clock.ts';
import { log } from '../log.ts';
import { Me, type Person, StaffOnly } from '../rights/people.ts';
import { canApprove } from '../rights/rights.ts';
import { approve, findTrip, insertTrip, ownTrips, waitingTrips } from './trips.table.ts';

@Controller('company/trips')
@UseGuards(StaffOnly)
export class TripsController {
  @Get()
  own(@Me() me: Person) {
    return ownTrips(me);
  }

  /** Что ждёт решения этого человека. */
  @Get('waiting')
  waiting(@Me() me: Person) {
    return waitingTrips(me);
  }

  @Get(':id')
  async one(@Me() me: Person, @Param('id', ParseIntPipe) id: number) {
    const trip = await findTrip(id);
    if (!trip || (trip.travelerId !== me.id && !canApprove(me, trip).allowed)) throw new NotFoundException('Нет такой поездки');
    return trip;
  }

  @Post()
  order(@Me() me: Person, @Body() body: { city: string; checkIn: string; checkOut: string; total: number }) {
    return insertTrip(me, body, stamp());
  }

  /** Права спрашивают в тот миг, когда записывают. */
  @Post(':id/approve')
  @HttpCode(200)
  async approve(@Me() me: Person, @Param('id', ParseIntPipe) id: number) {
    const trip = await findTrip(id);
    if (!trip || trip.status !== 'waiting') throw new NotFoundException('Нет такой поездки');
    const decision = canApprove(me, trip);
    const about = `approve trip=${trip.id} dept=${trip.department} total=${trip.total} limit=${me.limit} by=${me.id}`;
    log('INFO', 'rights', `${about} ${decision.allowed ? `allow as=${decision.as}` : `deny: ${decision.why}`}`);
    if (!decision.allowed) throw new ForbiddenException(decision.why);
    await approve(trip.id, me.id, stamp());
    return { id: trip.id, status: 'approved' };
  }
}
